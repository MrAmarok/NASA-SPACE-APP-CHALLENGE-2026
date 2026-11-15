# OrVitals video

`render.mjs` renders a 29-second product video (1920×1080, 30 fps, H.264 MP4 with a silent
audio track) for the NASA Space Apps 30-second video option.

It captures the real app instead of mock-ups: Playwright signs in to the running app as one crew
member, takes 2× screenshots of each screen and records where the camera and the cursor should aim.
It then animates those screenshots in a browser-window frame with captions, a cursor, camera
moves and crossfades, renders each frame in headless Chrome and pipes it to ffmpeg.

| Time      | Screen                     | Message                                   |
| --------- | -------------------------- | ----------------------------------------- |
| 0–2.5 s   | Title                      | OrVitals, crew health in mission context  |
| 2.5–6 s   | Crew selection, PIN        | Profile pick, PIN sign-in, works offline  |
| 6–8.8 s   | Dashboard                  | What needs attention today                |
| 8.8–11.4 s | Customize mode            | Drag, resize and add widgets              |
| 11.4–14.4 s | Vitals                   | Wearable readings against the usual range |
| 14.4–17.6 s | Sleep & Mind             | Trend alert and experimental forecast     |
| 17.6–20.4 s | Environment              | Cabin air and radiation dose              |
| 20.4–23 s | Mission risks              | NASA's five hazards of spaceflight        |
| 23–25.7 s | Medical history            | Exams, notes, PDF and CSV exports         |
| 25.7–29 s | Closing                    | Feature summary                           |

## Run

Requirements: Node 22, Google Chrome, ffmpeg, and the app running with the seeded ARTEMIS-5
scenario. The demo stack is the simplest (`bun run demo:up` from the repository root, then
`bun run demo:reseed` just before rendering so the history ends today).

```bash
bun video                    # from the repository root
bun video --skip-capture     # options are passed to render.mjs
```

`bun video` installs the dependencies, runs `node render.mjs` here and copies the result to
`pitch/public/demo/` for the presentation's backup video. The video is written to
`out/orvitals-demo.mp4`. A full render takes about 2–3 minutes.

| Option            | Default                 | Purpose                                         |
| ----------------- | ----------------------- | ----------------------------------------------- |
| `--base <url>`    | `http://localhost:8080` | App to capture (`ORVITALS_URL`)                 |
| `--crew <code>`   | `AX-01`                 | Crew member to sign in as                       |
| `--pin <pin>`     | `123456`                | Their PIN (`DEMO_PIN`)                          |
| `--out <file>`    | `out/orvitals-demo.mp4` | Output file                                     |
| `--skip-capture`  |                         | Re-render from the last capture in `.cache/`    |
| `--still <s,…>`   |                         | Write single frames as PNG (for example `3.8,12`) instead of a video |
| `--chrome <path>` | installed Chrome        | Browser executable (`CHROME_PATH`)              |

Capture opens customize mode and cancels it, so the saved dashboard layout does not change.
The encoder is libx264 when ffmpeg has it, otherwise OpenH264 (Fedora's `ffmpeg-free`).

Timing, captions and camera moves live in `stageMain()` and `CAPTIONS` in `render.mjs`. Screen
positions come from the capture, with built-in defaults when an element is not found, so small
layout changes do not break the render. The camera framing assumes the 1440×900 layout.
