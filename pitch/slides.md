---
theme: default
title: OrVitals | Crew health in context
info: A seven-slide NASA Space Apps project demonstration.
lang: en
colorSchema: dark
canvasWidth: 1280
aspectRatio: 16/9
transition: fade
defaults:
  layout: mission
fonts:
  provider: none
  sans: Arial
drawings:
  enabled: false
duration: 3min
download: false
---

<div class="hero">
<Reveal><p class="mission-label">NASA Space Apps Challenge · Project demonstration</p></Reveal>
<Reveal :delay="0.15"><h1 class="wordmark">OrVitals<span class="accent">.</span></h1></Reveal>
<Reveal :delay="0.35"><p class="hero-line">Crew health.<br>With the whole mission in mind.</p></Reveal>
<Reveal :delay="0.6"><p class="deck">A personal mission dashboard connecting astronaut observations, wearable sensors, and habitat telemetry.</p></Reveal>
</div>
<OrbitalMark />

<!--
OrVitals brings crew health and the surrounding habitat into one personal mission dashboard. This hackathon prototype uses synthetic mission data. Let's follow how a crew member checks their day and how measurements reach the system.
-->

---
title: The question behind the measurements
---

<Reveal><h1>How am I doing,<br>in this environment?</h1></Reveal>
<div class="context-grid">
<Reveal :delay="0.2" class="signal"><span class="symbol">♡</span><strong>The body</strong><p>Heart rate, oxygen saturation,<br>respiration, radiation exposure.</p></Reveal>
<Reveal :delay="0.4" class="signal"><span class="symbol">◷</span><strong>Daily checkpoints</strong><p>Sleep, exercise, hydration,<br>fatigue and personal observations.</p></Reveal>
<Reveal :delay="0.6" class="signal"><span class="symbol">⊕</span><strong>Habitat telemetry</strong><p>Air quality, cabin conditions,<br>and sensor availability.</p></Reveal>
</div>
<Reveal :delay="0.85"><p class="takeaway">The program keeps an history, the crew can focus on the context.</p></Reveal>

<!--
A heart-rate measurement alone does not explain how someone feels. OrVitals puts measurements beside daily observations and cabin conditions so the crew can review them together. It supports awareness, not automated medical diagnosis.
-->

---
title: A dashboard around the crew member
---

<div class="split">
<div>
<Reveal><h1>Your mission.<br>Your dashboard.</h1></Reveal>
<Reveal :delay="0.2"><p class="deck">Choose the widgets that matter.<br>Keep personal trends and daily actions together.</p></Reveal>
<Reveal :delay="0.45"><p class="detail">Implemented screens cover vitals, sleep, activity, questionnaires, medical history, and the habitat.</p></Reveal>
</div>
<Reveal :delay="0.35" :x="55" :y="0"><CrewDemo /></Reveal>
</div>

<!--
The application has a personal dashboard with saved widget layouts and dedicated health and environment pages. This compact illustration lets you switch between the crew view and habitat view. Its values are illustrative, not a live backend connection.
-->

---
title: Demonstration of a missing sensor
---

<Reveal><h1>Silence is information, too.</h1></Reveal>
<div class="split demo-slide">
<div>
<Reveal :delay="0.2"><p class="deck">A missing packet must stay visible.<br>A disconnected sensor must never look like a fresh reading.</p></Reveal>
<Reveal :delay="0.4"><p class="detail">Try the illustrated scenario. Disconnect the sensor, then restore it.</p></Reveal>
<Reveal :delay="0.6"><p class="detail">In the running project, stop the station fleet to see devices go offline in the MQTT monitor.</p></Reveal>
</div>
<Reveal :delay="0.25" :x="45" :y="0"><SensorDemo /></Reveal>
</div>

<!--
Use the disconnect button to demonstrate the difference between a last known value and a current measurement. The actual simulation monitor tracks availability through MQTT retained status and last-will messages. This slide is a deterministic illustration of that scenario.
-->

---
title: From a sensor to a shared mission record
---

<Reveal><h1>Follow one measurement.</h1></Reveal>
<div class="pipeline">
<Reveal :delay="0.15"><div class="node"><span>01</span><strong>Simulated devices</strong><p>Wearables and<br>habitat sensors</p></div></Reveal>
<Reveal :delay="0.35"><span class="connector">→</span></Reveal>
<Reveal :delay="0.45"><div class="node"><span>02</span><strong>MQTT bridge</strong><p>Validate and route<br>health or cabin data</p></div></Reveal>
<Reveal :delay="0.65"><span class="connector">→</span></Reveal>
<Reveal :delay="0.75"><div class="node"><span>03</span><strong>Mission API</strong><p>Store observations<br>and telemetry</p></div></Reveal>
<Reveal :delay="0.95"><span class="connector">→</span></Reveal>
<Reveal :delay="1.05"><div class="node"><span>04</span><strong>Crew dashboard</strong><p>Read history and<br>personal context</p></div></Reveal>
</div>
<Reveal :delay="1.25"><p class="takeaway">Artemis V demo scenario · Five crew members · Synthetic sensor data</p></Reveal>
<p class="footnote">Telemetry uses NATS JetStream, time-series storage, caching, raw archives, and WebSocket events. Health observations follow a separate API route.</p>

<!--
The simulation creates wearable readings for five crew members and cabin readings for the habitat. The bridge routes health observations and telemetry to their respective endpoints. The telemetry worker persists readings and broadcasts events. The frontend reads mission and personal data through its server-side API layer.
-->

---
title: A local look ahead
---

<div class="split forecast-slide">
<div>
<Reveal><h1>60 readings in.<br>10 steps ahead.</h1></Reveal>
<Reveal :delay="0.25"><p class="deck">Local forecasts and anomaly detection for oxygen pressure, cabin temperature, and battery charge.</p></Reveal>
<Reveal :delay="0.45"><p class="detail">Exported ONNX models run on CPU without a remote prediction API.</p></Reveal>
<Reveal :delay="0.65"><p class="status-note">Standalone ML package.<br>Live ingestion integration is still ahead.</p></Reveal>
</div>
<Reveal :delay="0.3" :x="40" :y="0"><ForecastPlot /></Reveal>
</div>
<p class="footnote">Source: ml/artifacts/oxygen_pressure/fixture.json. Synthetic signal, arbitrary fixture scale. No real mission validation or medical prediction claim.</p>

<!--
The chart uses the checked-in oxygen-pressure parity fixture: sixty historical values and ten model predictions. The package compares Ridge regression with a temporal convolutional network and combines forecast errors with Isolation Forest scores. It remains separate from live ingestion. These synthetic experiments do not establish operational safety.
-->

---
title: Build crew awareness before the next decision
---

<Reveal><h1>The crew at the center.<br>The mission in context.</h1></Reveal>
<div class="closing-grid">
<Reveal :delay="0.25"><p class="closing-label">Built in this prototype</p><p class="deck">Personal dashboard and health workflows.<br>Simulated telemetry and ingestion.<br>Independent local forecasting.</p></Reveal>
<Reveal :delay="0.5"><p class="closing-label">The next mission</p><p class="deck">Connect forecasts to live streams.<br>Validate against real sensor data.<br>Evaluate alert policies with domain experts.</p></Reveal>
</div>
<Reveal :delay="0.75"><div class="end-lockup">OrVitals<span class="accent">.</span><span>A NASA Space Apps hackathon prototype</span></div></Reveal>

<!--
OrVitals puts crew observations and mission measurements in one place. We have a software prototype and a synthetic demonstration pipeline. Our next step is to connect local forecasts to live streams, then validate the data and alert policies with domain experts. Thank you.
-->
