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
const number = (value) =>
  Number(value).toLocaleString("en-US", { maximumFractionDigits: 4 });

const kinds = {
  watch: { label: "Watch", symbol: "♥", color: "#3878ed" },
  vest: { label: "Vest", symbol: "≈", color: "#298a83" },
  oximeter: { label: "Oximeter", symbol: "◐", color: "#8a63cf" },
  dosimeter: { label: "Dosimeter", symbol: "☢", color: "#cb813c" },
  env_sensor: { label: "Habitat sensor", symbol: "▤", color: "#4e77b3" },
};
const fallbackKind = { label: "Device", symbol: "▤", color: "#7289ac" };
const metricLabels = {
  heart_rate: "Heart rate",
  respiratory_rate: "Respiratory rate",
  spo2: "SpO₂",
  radiation_dose_rate: "Dose rate",
  radiation_dose_cumulative: "Mission dose",
  co2: "CO₂",
  o2_partial_pressure: "O₂ partial pressure",
  cabin_pressure: "Cabin pressure",
  cabin_temperature: "Temperature",
  humidity: "Humidity",
  ambient_radiation_rate: "Ambient radiation",
};
const primaryOrder = [
  "heart_rate",
  "respiratory_rate",
  "spo2",
  "radiation_dose_rate",
  "co2",
];

let state = {
  devices: {},
  events: [],
  crew: {},
  modules: {},
  broker: "connecting",
  received: 0,
  invalid: 0,
};
let connected = false;
let paused = false;
let frozen = [];
const filter = $("filter");

const groupKey = (d) =>
  d.astronautId
    ? `crew:${d.astronautId}`
    : d.module
      ? `module:${d.module}`
      : "other";

function groupTitle(key) {
  const [type, id] = key.split(":");
  if (type === "crew")
    return state.crew[id] ? `${id} · ${state.crew[id]}` : id;
  if (type === "module") return state.modules[id] || id;
  return "Other devices";
}

/** Crew members first (by code), then habitat modules in station order. */
function groups() {
  const moduleOrder = Object.keys(state.modules);
  const byKey = new Map();
  for (const [id, d] of Object.entries(state.devices)) {
    const key = groupKey(d);
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push([id, d]);
  }
  const rank = (key) => {
    const [type, id] = key.split(":");
    if (type === "crew") return [0, id];
    if (type === "module") {
      const index = moduleOrder.indexOf(id);
      return [1, String(index < 0 ? 99 : index).padStart(2, "0")];
    }
    return [2, ""];
  };
  const kindOrder = Object.keys(kinds);
  return [...byKey.entries()]
    .sort(([a], [b]) => {
      const [ra, ia] = rank(a);
      const [rb, ib] = rank(b);
      return ra - rb || ia.localeCompare(ib);
    })
    .map(([key, devices]) => [
      key,
      devices.sort(
        ([a, da], [b, db]) =>
          kindOrder.indexOf(da.kind) - kindOrder.indexOf(db.kind) ||
          a.localeCompare(b),
      ),
    ]);
}

const matches = (e) => {
  if (filter.value === "all") return true;
  if (filter.value.startsWith("group:")) {
    const device = state.devices[e.data.source];
    return !!device && groupKey(device) === filter.value.slice(6);
  }
  return e.data.source === filter.value;
};

function chart(points, color) {
  const values = (points || []).slice(-40).map((p) => p.value);
  if (!values.length) return '<div class="chart"></div>';
  const low = Math.min(...values),
    high = Math.max(...values);
  const range = Math.max(high - low, Math.abs(high) * 0.002, 0.01);
  const line = values
    .map(
      (v, i) =>
        `${(i * 600) / Math.max(values.length - 1, 1)},${125 - ((v - low) / range) * 95}`,
    )
    .join(" ");
  return `<svg class="chart" viewBox="0 0 600 160" preserveAspectRatio="none" role="img" aria-label="Recent sensor readings"><path d="M0 35H600 M0 80H600 M0 125H600" stroke="#e7edf4" stroke-dasharray="3 5" fill="none"/><polyline points="${line}" stroke="${color}" stroke-width="2.5" vector-effect="non-scaling-stroke" fill="none"/></svg>`;
}

function card(id, d, brokerOnline) {
  const kind = kinds[d.kind] || fallbackKind;
  const metrics = Object.keys(d.metrics || {});
  const primary =
    primaryOrder.find((metric) => metrics.includes(metric)) || metrics[0];
  const main = primary ? d.metrics[primary] : null;
  const others = metrics.filter((metric) => metric !== primary);
  const points = primary ? d.history?.[primary] : [];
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
  const owner = d.astronautId || d.module || "";
  return `<article class="machine" style="--sensor:${kind.color}"><div class="machine-top"><span class="sensor-symbol">${kind.symbol}</span><span class="machine-status ${status === "Online" ? "reporting" : ""}"><i></i>${status}</span></div><h3>${escape(id)}${d.signal ? ` <span class="chip">${escape(d.signal)} signal</span>` : ""}</h3><div class="device-id">${escape(d.label || kind.label)}${owner ? ` · ${escape(owner)}` : ""}</div><div class="metric-name">${escape(primary ? metricLabels[primary] || primary : "Waiting for telemetry")}</div><div class="reading">${main ? escape(number(main.value)) : "—"}<span>${escape(main?.unit || "")}</span></div>${chart(points, kind.color)}<div class="chart-labels"><span>${points?.length ? time(points[0].at) : "No samples yet"}</span><span>${age === null ? "No reading" : `${age}s since reading`}</span></div>${
    others.length
      ? `<dl class="metric-list">${others
          .map(
            (metric) =>
              `<div><dt>${escape(metricLabels[metric] || metric)}</dt><dd>${escape(number(d.metrics[metric].value))} <span>${escape(d.metrics[metric].unit)}</span></dd></div>`,
          )
          .join("")}</dl>`
      : ""
  }<footer><span>${d.latest ? `Sequence #${escape(d.latest.sequence)}` : "Status only"}</span><button type="button" data-inspect="${escape(id)}">Inspect stream ↗</button></footer></article>`;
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
  const entries = Object.entries(state.devices);
  const online = (list) =>
    brokerOnline ? list.filter(([, d]) => d.status === "online").length : 0;
  $("online").innerHTML =
    `${online(entries)} <small>/ ${entries.length}</small>`;
  $("received").textContent = state.received.toLocaleString("en-US");
  $("invalid").textContent = state.invalid;
  const recent = state.events.filter(
    (e) => Date.now() - e.receivedAt < 60000,
  ).length;
  // A full buffer within one minute means the real rate is higher.
  $("rate").textContent =
    state.eventLimit && recent >= state.eventLimit ? `≥${recent}` : recent;
  const grouped = groups();
  const selected = filter.value;
  const signature = JSON.stringify(
    grouped.map(([key, devices]) => [key, devices.map(([id]) => id)]),
  );
  if (signature !== filter.dataset.ids) {
    const values = ["all"];
    filter.innerHTML =
      '<option value="all">All machines</option>' +
      grouped
        .map(([key, devices]) => {
          values.push(`group:${key}`, ...devices.map(([id]) => id));
          return `<optgroup label="${escape(groupTitle(key))}"><option value="group:${escape(key)}">All ${escape(groupTitle(key))}</option>${devices
            .map(
              ([id]) => `<option value="${escape(id)}">${escape(id)}</option>`,
            )
            .join("")}</optgroup>`;
        })
        .join("");
    filter.value = values.includes(selected) ? selected : "all";
    filter.dataset.ids = signature;
  }
  $("device-cards").innerHTML = grouped.length
    ? grouped
        .map(
          ([key, devices]) =>
            `<section class="device-group"><div class="group-title"><h3>${escape(groupTitle(key))}</h3><span>${online(devices)} / ${devices.length} online</span></div><div class="machines">${devices
              .map(([id, d]) => card(id, d, brokerOnline))
              .join("")}</div></section>`,
        )
        .join("")
    : '<div class="machines"><div class="empty">No machines discovered. Start the MQTT broker and the simulated fleet (bun run fleet).</div></div>';
  const events = (paused ? frozen : state.events)
    .filter(matches)
    .slice(-30)
    .reverse();
  $("events").innerHTML = events.length
    ? events
        .map((e) => {
          const owner =
            e.data.properties?.astronautId || e.data.properties?.module || "";
          return `<tr><td>${time(e.receivedAt)}</td><td><div>${escape(e.data.source)}</div>${owner ? `<small>${escape(owner)}</small>` : ""}</td><td><div>${escape(e.data.metric)}</div><small>${escape(e.topic)}</small></td><td class="table-value">${escape(number(e.data.value))} <span>${escape(e.data.unit)}</span></td><td>#${escape(e.data.sequence)}</td></tr>`;
        })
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
  const events = (paused ? frozen : state.events).filter(matches);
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
