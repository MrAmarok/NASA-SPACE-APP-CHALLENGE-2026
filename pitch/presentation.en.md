---
theme: default
title: OrVitals | Presentation and live demo
info: Five-minute presentation and live demo of OrVitals for the 2026 NASA Space Apps Challenge, "Create Health Monitoring Software for Astronauts on Space Missions".
lang: en
colorSchema: dark
canvasWidth: 1280
aspectRatio: 16/9
transition: fade
defaults:
  layout: station
fonts:
  provider: none
  sans: Geist Variable
  mono: Geist Mono Variable
drawings:
  enabled: false
duration: 5min
download: false
missionFooter: false
---

<div class="ov-cover">
<Reveal><p class="ov-kicker">NASA Space Apps Challenge 2026 · Health monitoring software for astronauts</p></Reveal>
<Reveal :delay="0.12"><img class="ov-cover-logo" src="/branding/orvitals-logo-dark.png" alt="OrVitals"></Reveal>
<Reveal :delay="0.28"><p class="ov-cover-line"><strong>Crew health.</strong> With the whole mission in mind.</p></Reveal>
<Reveal :delay="0.42"><p class="ov-lead">A personal health console for long missions: wearables, daily check-ins and habitat sensors, read against each astronaut's own baseline.</p></Reveal>
</div>
<OvPulse :top="452" />

<!--
[0:00 – 0:15 · 15 s]

Hi, we are team OrVitals. We took the NASA Space Apps challenge "Create Health Monitoring Software for Astronauts on Space Missions". In five minutes: the problem, our answer, and a live demo of the software.
-->

---
chapter: 01 · The challenge
---

<Reveal><h1>The farther the mission,<br><span class="ov-dim">the more the crew must watch itself.</span></h1></Reveal>
<Reveal :delay="0.15"><p class="ov-lead">Artemis has flown a crew around the Moon, and Mars is next. Far from Earth, astronauts carry much of the job of spotting health changes in themselves.</p></Reveal>
<Reveal :delay="0.3">
<div class="ov-track">
<div class="ov-stop earth"><i></i><strong>Earth</strong><span>Flight surgeons on call</span></div>
<div class="ov-stop"><i></i><strong>Space station</strong><span>400 km</span><dl><dt>Signal</dt><dd>&lt; 1 s</dd><dt>Way home</dt><dd>hours</dd></dl></div>
<div class="ov-stop moon"><i></i><strong>Moon · Artemis</strong><span>384,400 km</span><dl><dt>Signal</dt><dd>1.3 s</dd><dt>Way home</dt><dd>~3 days</dd></dl></div>
<div class="ov-stop mars"><i></i><strong>Mars</strong><span>up to 400 million km</span><dl><dt>Signal</dt><dd>3 – 22 min</dd><dt>Way home</dt><dd>months</dd></dl></div>
</div>
</Reveal>
<Reveal :delay="0.55"><blockquote class="ov-quote">“Build a health monitoring software that gathers health indicators and enables astronauts to evaluate and act on the status of their health.”<cite>2026 NASA Space Apps Challenge · Health Monitoring Software</cite></blockquote></Reveal>

<!--
[0:15 – 0:45 · 30 s]

Missions are getting longer. On the space station, a doctor is a call away and the way home takes hours. Around the Moon, it is already days. On the way to Mars, a message takes up to 22 minutes each way and going home takes months.

So the crew has to notice health changes by itself. That is exactly the challenge: gather health indicators, and help astronauts evaluate and act on their own health.
-->

---
chapter: 01 · The challenge
---

<Reveal><h1>Five hazards.<br><span class="ov-dim">Health risks that build up quietly.</span></h1></Reveal>
<Reveal :delay="0.1"><p class="ov-lead">NASA's Human Research Program groups the dangers of human spaceflight into five hazards.</p></Reveal>
<div class="ov-hazards">
<Reveal :delay="0.2"><div class="ov-hazard"><span class="ov-letter">R</span><strong>Space radiation</strong><p>Cancer risk, tissue and nervous system damage.</p></div></Reveal>
<Reveal :delay="0.28"><div class="ov-hazard"><span class="ov-letter">I</span><strong>Isolation &amp; confinement</strong><p>Sleep loss, fatigue, mood and team strain.</p></div></Reveal>
<Reveal :delay="0.36"><div class="ov-hazard"><span class="ov-letter">D</span><strong>Distance from Earth</strong><p>Delayed help, limited care and supplies.</p></div></Reveal>
<Reveal :delay="0.44"><div class="ov-hazard"><span class="ov-letter">G</span><strong>Gravity fields</strong><p>Bone and muscle loss, fluid shifts, heart changes.</p></div></Reveal>
<Reveal :delay="0.52"><div class="ov-hazard"><span class="ov-letter">E</span><strong>Hostile closed environments</strong><p>CO₂, noise, microbes and a weaker immune system.</p></div></Reveal>
</div>
<Reveal :delay="0.7">
<div class="ov-outcomes"><span class="ov-label">What they lead to</span><span class="ov-chip">Immune changes</span><span class="ov-chip">Bone density loss</span><span class="ov-chip">Cardiovascular events</span><span class="ov-chip">Inadequate nutrition</span><span class="ov-chip">Behavioral health</span></div>
</Reveal>

<!--
[0:45 – 1:10 · 25 s]

NASA's Human Research Program sums up the dangers in five hazards: radiation, isolation, distance, gravity and the closed environment of the spacecraft.

None of them is visible day to day. They show up slowly, through sleep, heart rate, mood, bone and immunity. Our software is built around these five hazards.
-->

---
chapter: 02 · Our answer
---

<Reveal><h1>OrVitals: one console for<br><span class="accent">the body, the day and the habitat.</span></h1></Reveal>
<div class="ov-sources">
<Reveal :delay="0.15"><div class="ov-source"><div class="ov-source-head"><ph-heartbeat /><div><strong>The body</strong><span>Wearables, every minute</span></div></div><div class="ov-chips"><span class="ov-chip">Heart rate</span><span class="ov-chip">SpO₂</span><span class="ov-chip">Breathing rate</span><span class="ov-chip">Radiation dose</span></div></div></Reveal>
<Reveal :delay="0.25"><div class="ov-source"><div class="ov-source-head"><ph-clipboard-text /><div><strong>The day</strong><span>Check-ins and reminders</span></div></div><div class="ov-chips"><span class="ov-chip">Blood pressure</span><span class="ov-chip">Temperature</span><span class="ov-chip">Sleep</span><span class="ov-chip">Fatigue &amp; mood</span><span class="ov-chip">Hydration</span><span class="ov-chip">Exercise</span></div></div></Reveal>
<Reveal :delay="0.35"><div class="ov-source"><div class="ov-source-head"><ph-wind /><div><strong>The habitat</strong><span>Cabin sensors, per module</span></div></div><div class="ov-chips"><span class="ov-chip">CO₂</span><span class="ov-chip">O₂</span><span class="ov-chip">Pressure</span><span class="ov-chip">Temperature</span><span class="ov-chip">Humidity</span></div></div></Reveal>
</div>
<Reveal :delay="0.5">
<div class="ov-loop"><span class="ov-step"><b>01</b>Measure</span><i class="ov-arrow"></i><span class="ov-step"><b>02</b>Compare with your usual range</span><i class="ov-arrow"></i><span class="ov-step"><b>03</b>Flag in plain words</span><i class="ov-arrow"></i><span class="ov-step"><b>04</b>Act, or call the medical team</span></div>
</Reveal>
<Reveal :delay="0.6"><p class="ov-principle">Your values against your own baseline. Explanations and next steps, never a diagnosis.</p></Reveal>

<!--
[1:10 – 1:40 · 30 s]

OrVitals is a personal health console. It brings together three sources: the body, with wearables that stream every minute; the day, with quick check-ins and reminders; and the habitat, with the cabin sensors of each module.

Every value goes through the same loop: measure, compare with the astronaut's own usual range, flag it in plain words, then act, or bring in the medical team. Let's see it live.
-->

---
chapter: 03 · Live demo
---

<div class="ov-demo-grid">
<div>
<Reveal><h1>Mission day 120<br><span class="ov-dim">aboard Artemis-5.</span></h1></Reveal>
<Reveal :delay="0.12"><p class="ov-lead">Elena Vasquez, commander. Her nights have been getting shorter for five days.</p></Reveal>
<Reveal :delay="0.22"><p class="ov-small">Five crew members, four months of synthetic history, simulated wearables and habitat sensors streaming live.</p></Reveal>
<OvDemo />
</div>
<Reveal :delay="0.2" :x="40" :y="0">
<ol class="ov-route">
<li><b>01</b><div><strong>Sign in</strong><span>PIN, works offline</span></div></li>
<li><b>02</b><div><strong>To do today</strong><span>what needs her first</span></div></li>
<li><b>03</b><div><strong>Vitals</strong><span>live, against her usual range</span></div></li>
<li><b>04</b><div><strong>Sleep &amp; mind</strong><span>the trend and its forecast</span></div></li>
<li><b>05</b><div><strong>Environment</strong><span>cabin air, a dosimeter gone quiet</span></div></li>
<li><b>06</b><div><strong>Mission risks</strong><span>NASA hazards, linked to her data</span></div></li>
<li><b>07</b><div><strong>Medical history</strong><span>doctor notes, PDF report</span></div></li>
</ol>
</Reveal>
</div>

<!--
[1:40 – 3:50 · 2 min 10]  Switch to the browser (Alt+Tab). The app is open on the crew screen.

- Crew screen [~10 s]: five profiles with a status each, mission alerts at the bottom. Click "That's me" on Elena, PIN 123456, Continue. "The PIN also works offline."
- Dashboard [~20 s]: "To do today" first: her sleep is dropping, the fatigue questionnaire is overdue, blood pressure is due at 15:00. "The layout is hers: Customize lets her drag, resize and add widgets." (optional, open and Cancel)
- Vitals [~20 s]: heart rate, SpO₂, blood pressure, breathing. Green means within her own usual range. Click a sparkline to enlarge it, mention the 24 h / 7 days / 30 days tabs.
- Sleep & Mind [~25 s]: the banner, five shorter nights, "this is not a diagnosis, talk to the medical team if it continues". The chart: one point per night, weekly averages, the violet experimental forecast.
- Environment [~20 s]: cabin air normal, CO₂ over 24 h, her radiation dose next to the ambient level. The dosimeter has a weak signal: a missing reading is shown as missing, never as a fresh value.
- Mission risks [~15 s]: the five NASA hazards, each one linked to what she measures today.
- Medical history [~15 s]: the onboard doctor's sleep follow-up note, Export as PDF for the flight surgeons.

Back to the slides (Alt+Tab). If anything fails: "Backup video" button on this slide, or press G then 9.
Before the talk: `bun run demo:up` then `bun run demo:reseed` at the repo root, app open at localhost:8080 on the crew screen.
-->

---
chapter: 04 · Challenge fit
---

<Reveal><h1>What the challenge asks.<br><span class="ov-dim">What OrVitals does.</span></h1></Reveal>
<Reveal :delay="0.15">
<table class="ov-fit">
<thead><tr><th>The challenge asks</th><th>OrVitals</th></tr></thead>
<tbody>
<tr><td>Gather health indicators</td><td>Wearables every minute, keyboard entries, questionnaires, imported lab documents</td></tr>
<tr><td>Assess health at a glance</td><td>Status in color and plain words against a personal range, charts over 24 h to 30 days</td></tr>
<tr><td>Prompt measurements in the routine</td><td>“To do today”, reminders and overdue questionnaires</td></tr>
<tr><td>Explain, don't assume expertise</td><td>A short explanation on every alert, risks page built on NASA's five hazards</td></tr>
<tr><td>Know when ground must step in</td><td>Thresholds validated by the onboard doctor, follow-ups, PDF and CSV exports</td></tr>
<tr><td>Work far from Earth</td><td>Offline first: sign-in and entries keep working, then sync when the link returns</td></tr>
</tbody>
</table>
</Reveal>

<!--
[3:50 – 4:20 · 30 s]

Back to the challenge. It asked to gather indicators: we take wearables, manual entries, questionnaires and documents. To assess at a glance: color and plain words against each person's own range, with charts over time. To prompt measurements: the "To do today" list and reminders. To explain: every alert says what it means and what to do. To know when ground must step in: the onboard doctor validates thresholds and the data leaves as PDF or CSV. And because help is far, everything keeps working offline.
-->

---
chapter: 05 · Under the hood
---

<Reveal><h1>Designed to run on board,<br><span class="ov-dim">not in the cloud.</span></h1></Reveal>
<div class="ov-pipe">
<Reveal :delay="0.15"><div class="ov-node"><b>01</b><strong>Sensors</strong><p>Watch, vest, oximeter, dosimeter and cabin sensors, simulated over MQTT</p></div></Reveal>
<Reveal :delay="0.22"><span class="ov-arrow"><ph-arrow-right /></span></Reveal>
<Reveal :delay="0.29"><div class="ov-node"><b>02</b><strong>Bridge</strong><p>Validates each packet and routes health and cabin data</p></div></Reveal>
<Reveal :delay="0.36"><span class="ov-arrow"><ph-arrow-right /></span></Reveal>
<Reveal :delay="0.43"><div class="ov-node"><b>03</b><strong>Mission API</strong><p>Bun and Elysia, NATS JetStream, TimescaleDB, Redis</p></div></Reveal>
<Reveal :delay="0.5"><span class="ov-arrow"><ph-arrow-right /></span></Reveal>
<Reveal :delay="0.57"><div class="ov-node"><b>04</b><strong>Crew app</strong><p>Next.js, live over WebSocket, offline outbox</p></div></Reveal>
</div>
<div class="ov-callouts">
<Reveal :delay="0.7"><div class="ov-callout"><ph-wifi-slash /><div><strong>Offline first</strong><p>Entries wait in an outbox and sync when the link returns, signed in or not.</p></div></div></Reveal>
<Reveal :delay="0.8"><div class="ov-callout"><ph-cpu /><div><strong>Local forecasts</strong><p>Sleep forecasts fitted on each crew member's history. ONNX telemetry models run on CPU, still standalone.</p></div></div></Reveal>
</div>

<!--
[4:20 – 4:40 · 20 s]  Skip this slide if you are late.

Under the hood: simulated devices publish over MQTT, a bridge validates and routes the packets, the mission API stores them in a time-series database and pushes them live to the app. Nothing needs the cloud: it runs on the station network, keeps working offline, and the forecasts run locally.
-->

---
chapter: 06 · Next
---

<Reveal><h1>From hackathon prototype<br><span class="ov-dim">to mission tool.</span></h1></Reveal>
<div class="ov-close-grid">
<Reveal :delay="0.15"><div><p class="ov-label">Built for this challenge</p><ul class="ov-list"><li>A customizable dashboard and seven health screens</li><li>A live fleet: 5 crew, 4 wearables each, 3 habitat modules</li><li>Offline sync, PDF and CSV exports</li><li>Thresholds and follow-ups by the onboard doctor</li></ul></div></Reveal>
<Reveal :delay="0.3"><div><p class="ov-label">Next</p><ul class="ov-list next"><li>Wire forecasts and anomaly detection into live alerts</li><li>Validate indicators and thresholds with flight surgeons</li><li>Real devices: certified wearables, badge sign-in</li><li>A clickable body map and gamified health routines</li></ul></div></Reveal>
</div>
<Reveal :delay="0.45" class="ov-push">
<div class="ov-lockup"><img src="/branding/orvitals-logo-dark.png" alt="OrVitals"><strong>Thank you. Questions?</strong><span>Synthetic data · Not a medical device<br>No diagnosis, only awareness</span></div>
</Reveal>

<!--
[4:40 – 5:00 · 20 s]

What we built in this hackathon: the dashboard and seven health screens, a live simulated crew, offline sync and exports, and a doctor role. Next: plug the forecasts into live alerts, validate the thresholds with flight surgeons, and connect real devices.

OrVitals: crew health, with the whole mission in mind. Thank you.
-->

---
chapter: Backup · Demo video
---

<div class="ov-video"><video src="/demo/orvitals-demo.mp4" poster="/demo/poster.webp" controls muted playsinline></video></div>

<!--
Only if the live demo fails. Click play: 29 seconds, captions on screen, no sound needed. Narrate over it with the demo route of slide 5.
-->
