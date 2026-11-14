const $ = (id) => document.getElementById(id);
const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const time = (value) =>
  new Date(value).toLocaleTimeString("en-GB", { hour12: false });
const colors = ["#3878ed", "#cb813c", "#8a63cf", "#298a83"];
let state = {
  devices: {},
  events: [],
  broker: "connecting",
  received: 0,
  invalid: 0,
};
let connected = false;
let paused = false;
let frozen = [];
const filter = $("filter");

function chart(events, color) {
  const values = events.slice(-40).map((e) => e.data.value);
  if (!values.length) return '<div class="chart"></div>';
  const low = Math.min(...values),
    high = Math.max(...values);
  const range = Math.max(high - low, Math.abs(high) * 0.002, 0.01);
  const points = values
    .map(
      (v, i) =>
        `${(i * 600) / Math.max(values.length - 1, 1)},${125 - ((v - low) / range) * 95}`,
    )
    .join(" ");
  return `<svg class="chart" viewBox="0 0 600 160" preserveAspectRatio="none" role="img" aria-label="Recent sensor readings"><path d="M0 35H600 M0 80H600 M0 125H600" stroke="#e7edf4" stroke-dasharray="3 5" fill="none"/><polyline points="${points}" stroke="${color}" stroke-width="2.5" vector-effect="non-scaling-stroke" fill="none"/></svg>`;
}

function render() {
  $("clock").textContent = time(Date.now());
  $("mission").textContent = `Mission / ${state.missionId || "connecting"}`;
  const brokerOnline = connected && state.broker === "connected";
  $("connection").textContent = !connected
    ? "Monitor connection lost or starting. Reconnecting automatically…"
    : brokerOnline
      ? "MQTT connected. Observing device status and telemetry."
      : `MQTT ${state.broker}. Start the broker or check MQTT_URL. The monitor retries automatically.`;
  document
    .querySelector(".connection-banner")
    .classList.toggle("healthy", brokerOnline);
  const entries = Object.entries(state.devices).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  $("online").innerHTML =
    `${brokerOnline ? entries.filter(([, d]) => d.status === "online").length : 0} <small>/ ${entries.length}</small>`;
  $("received").textContent = state.received.toLocaleString("en-US");
  $("invalid").textContent = state.invalid;
  const recent = state.events.filter(
    (e) => Date.now() - e.receivedAt < 60000,
  ).length;
  $("rate").textContent = recent === 120 ? "≥120" : recent;
  const selected = filter.value;
  const ids = entries.map(([id]) => id);
  if (JSON.stringify(ids) !== filter.dataset.ids) {
    filter.innerHTML =
      '<option value="all">All machines</option>' +
      ids
        .map((id) => `<option value="${escape(id)}">${escape(id)}</option>`)
        .join("");
    filter.value = ids.includes(selected) ? selected : "all";
    filter.dataset.ids = JSON.stringify(ids);
  }
  $("device-cards").innerHTML = entries.length
    ? entries
        .map(([id, d], index) => {
          const color = colors[index % colors.length];
          const events = state.events.filter((e) => e.data.source === id);
          const latest = d.latest;
          const status = !brokerOnline
            ? "Unknown"
            : d.status === "offline"
              ? "Offline"
              : d.status === "online"
                ? "Online"
                : "Unknown";
          const age = d.lastReceived
            ? Math.max(0, Math.floor((Date.now() - d.lastReceived) / 1000))
            : null;
          return `<article class="machine" style="--sensor:${color}"><div class="machine-top"><span class="sensor-symbol">▤</span><span class="machine-status ${status === "Online" ? "reporting" : ""}"><i></i>${status}</span></div><h3>${escape(id)}</h3><div class="device-id">${escape(latest?.metric || "Waiting for telemetry")}</div><div class="reading">${latest ? escape(latest.value.toFixed(2)) : "—"}<span>${escape(latest?.unit || "")}</span></div>${chart(events, color)}<div class="chart-labels"><span>${events.length ? time(events.slice(-40)[0].receivedAt) : "No samples yet"}</span><span>${age === null ? "No reading" : `${age}s since reading`}</span></div><footer><span>${latest ? `Sequence #${escape(latest.sequence)}` : "Status only"}</span><button type="button" data-inspect="${escape(id)}">Inspect stream ↗</button></footer></article>`;
        })
        .join("")
    : '<div class="empty">No machines discovered. Start the MQTT broker and simulated devices.</div>';
  const events = (paused ? frozen : state.events)
    .filter((e) => filter.value === "all" || e.data.source === filter.value)
    .slice(-30)
    .reverse();
  $("events").innerHTML = events.length
    ? events
        .map(
          (e) =>
            `<tr><td>${time(e.receivedAt)}</td><td>${escape(e.data.source)}</td><td><div>${escape(e.data.metric)}</div><small>${escape(e.topic)}</small></td><td class="table-value">${escape(e.data.value.toFixed(3))} <span>${escape(e.data.unit)}</span></td><td>#${escape(e.data.sequence)}</td></tr>`,
        )
        .join("")
    : '<tr><td colspan="5" class="empty">No telemetry for this selection. Start the corresponding simulated device.</td></tr>';
  $("pause").textContent = paused ? "▶ Resume table" : "Ⅱ Pause table";
  $("table-status").textContent = paused
    ? "Table paused. Monitoring continues."
    : "Listening for incoming telemetry";
}

const source = new EventSource("/api/events");
source.onmessage = (event) => {
  try {
    state = JSON.parse(event.data);
    connected = true;
    render();
  } catch {
    /* Wait for the next snapshot. */
  }
};
source.onerror = () => {
  connected = false;
  render();
};
$("pause").onclick = () => {
  if (!paused) frozen = [...state.events];
  paused = !paused;
  render();
};
filter.onchange = () => {
  paused = false;
  render();
};
// Delegate clicks so replacing cards during live updates keeps handlers intact.
$("device-cards").onclick = (event) => {
  const button = event.target.closest("[data-inspect]");
  if (!button) return;
  filter.value = button.dataset.inspect;
  paused = false;
  render();
  $("stream").scrollIntoView();
};
$("export").onclick = () => {
  const events = (paused ? frozen : state.events).filter(
    (e) => filter.value === "all" || e.data.source === filter.value,
  );
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(events, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "simulation-telemetry.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
setInterval(render, 1000);
render();
