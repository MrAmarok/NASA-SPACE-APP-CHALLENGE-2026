"""GPU-trained temporal convolutional forecasting with an autoregressive skip."""

import copy
import time

import numpy as np
import torch
from torch import nn

from data import WINDOW, HORIZON


class TemporalForecaster(nn.Module):
    def __init__(self, amplitude):
        super().__init__()
        self.amplitude = amplitude
        self.convolutions = nn.Sequential(
            nn.Conv1d(1, 16, 5, padding=2), nn.GELU(),
            nn.Conv1d(16, 16, 5, dilation=2, padding=4), nn.GELU(),
            nn.Conv1d(16, 16, 5, dilation=4, padding=8), nn.GELU(),
            nn.Flatten(), nn.Linear(16 * WINDOW, HORIZON),
        )
        self.autoregression = nn.Linear(WINDOW, HORIZON)

    def forward(self, history):
        level = history[:, -1:]
        centered = (history - level) / self.amplitude
        delta = self.autoregression(centered) + self.convolutions(centered.unsqueeze(1))
        return level + self.amplitude * delta


def fit_neural(x, y, xv, yv, amplitude, device, epochs):
    torch.manual_seed(42)
    model = TemporalForecaster(amplitude).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=.001, weight_decay=.001)
    xt, yt, vt, vy = [torch.as_tensor(a, device=device) for a in (x, y, xv, yv)]
    best = float("inf")
    best_state = None
    history = []
    stale = 0
    start = time.perf_counter()
    for epoch in range(epochs):
        model.train()
        order = torch.randperm(len(xt), device=device)
        for indices in order.split(512):
            optimizer.zero_grad(set_to_none=True)
            loss = torch.mean(((model(xt[indices]) - yt[indices]) / amplitude) ** 2)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1)
            optimizer.step()
        model.eval()
        with torch.inference_mode():
            mae = torch.mean(torch.abs(model(vt) - vy)).item()
        history.append({"epoch": epoch + 1, "validation_mae": mae})
        if mae < best:
            best = mae
            best_state = copy.deepcopy(model.state_dict())
            stale = 0
        else:
            stale += 1
        if (epoch + 1) % 10 == 0:
            print(f"  epoch={epoch + 1} validation_mae={mae:.6f}", flush=True)
        if stale >= 12:
            break
    model.load_state_dict(best_state)
    model.eval()
    if device.type == "cuda":
        torch.cuda.synchronize()
    return model, {"device": str(device), "gpu": torch.cuda.get_device_name() if device.type == "cuda" else None,
                   "seconds": time.perf_counter() - start, "epochs": history,
                   "parameters": sum(p.numel() for p in model.parameters())}


def predict_neural(model, values):
    device = next(model.parameters()).device
    with torch.inference_mode():
        return np.concatenate([model(torch.as_tensor(chunk, device=device)).cpu().numpy()
                               for chunk in np.array_split(values, max(1, len(values) // 1024))])
