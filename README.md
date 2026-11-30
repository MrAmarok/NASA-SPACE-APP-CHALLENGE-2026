<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="frontend/public/branding/orvitals-logo-dark.png">
    <img src="frontend/public/branding/orvitals-logo.png" alt="OrVitals" width="440">
  </picture>
</p>

<p align="center">
  <strong>Crew health. With the whole mission in mind.</strong><br>
  A personal health console for astronauts on long missions.
</p>

<p align="center">
  NASA Space Apps Challenge 2026 · Paris, France · Team <a href="https://www.spaceappschallenge.org/2026/find-a-team/sumfleet/">Sumfleet</a>
</p>

<p align="center">
  <a href="#the-challenge">Challenge</a> ·
  <a href="#how-orvitals-answers-it">Our answer</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#documentation">Documentation</a> ·
  <a href="#team">Team</a> ·
  <a href="#license">License</a>
</p>

<p align="center">
  <img src="pitch/public/demo/poster.webp" alt="The OrVitals dashboard on mission day 120: tasks to do today, heart rate, sleep trend, cabin status and radiation dose" width="900">
</p>

## About

OrVitals is our submission to the 2026 NASA Space Apps Challenge, for the challenge
[Create Health Monitoring Software for Astronauts on Space Missions](https://www.spaceappschallenge.org/2026/challenges/health-monitoring-software/).

It brings three sources of information into one console that each crew member arranges for themselves:

- **The body.** Wearables stream heart rate, oxygen saturation, breathing rate and radiation dose every minute.
- **The day.** Check-ins and reminders cover blood pressure, temperature, sleep, fatigue and mood, hydration and exercise.
- **The habitat.** Cabin sensors report CO₂, O₂, pressure, temperature and humidity for each module.

Every value follows the same loop: measure it, compare it with the astronaut's own usual range, flag it in plain
words, then act or bring in the medical team. OrVitals explains and suggests next steps. It never gives a diagnosis.

> [!IMPORTANT]
> OrVitals is a hackathon prototype. All sensor readings and model training data are synthetic. It is not a
> medical device and has not been validated against real mission data.

## The challenge

> Long-duration missions expose astronauts to space radiation, isolation and confinement, altered gravity, and a
> hostile closed environment, which can bring immune changes, bone loss, cardiovascular events, and behavioral health
> problems. On long missions, astronauts carry much of the responsibility for spotting these changes in themselves.
> Your challenge is to build a health monitoring software that gathers health indicators and enables astronauts to
> evaluate and act on the status of their health.
>
> — [NASA Space Apps Challenge 2026](https://www.spaceappschallenge.org/2026/challenges/health-monitoring-software/) · Intermediate · Human Exploration, Software, Space Exploration

The objective is a visual tool that helps astronauts assess their own health during a mission and guides them
toward treatments and improvements. NASA's Human Research Program groups the dangers of human spaceflight into five
hazards: space radiation, isolation and confinement, distance from Earth, gravity fields, and hostile closed
environments. The farther the mission, the longer help takes to arrive, so the crew has to notice changes on its own.

## How OrVitals answers it

| The challenge asks | OrVitals |
| --- | --- |
| Gather health indicators | Wearables every minute, keyboard entries, questionnaires, imported lab documents |
| Assess health at a glance | Status in color and plain words against a personal range, charts over 24 hours to 30 days |
| Prompt measurements in the routine | A "To do today" list, reminders and overdue questionnaires |
| Explain, without assuming expertise | A short explanation on every alert, and a risks page built on NASA's five hazards |
| Know when the ground must step in | Thresholds validated by the onboard doctor, follow-ups, PDF and CSV exports |
| Work far from Earth | Offline first: sign-in and entries keep working, then sync when the link returns |

## What is in the prototype

- **A customizable dashboard.** Each crew member drags, resizes and adds widgets, and the layout is saved for them.
- **Seven health screens.** Vitals, Sleep & Mind, Activity & Recovery, Environment, Mission risks, Medical history
  and questionnaires.
- **A live simulated crew.** The ARTEMIS-5 demo scenario has five crew members with four wearables each (watch,
  vest, oximeter, dosimeter), three habitat modules, and four months of history.
- **Honest sensor status.** A missing reading is shown as missing, never as a fresh value.
- **Offline sync.** Entries wait in an outbox and are sent when the connection returns.
- **Exports.** A PDF report for flight surgeons, and all of a crew member's data as one CSV.
- **Local forecasts.** Sleep forecasts are fitted on each crew member's own history. A separate ML package forecasts
  cabin telemetry and detects anomalies with ONNX models on CPU. It is not yet connected to live ingestion.

## Architecture

Nothing depends on the cloud. The whole stack runs on the station network.

```mermaid
flowchart LR
    devices["Simulated devices<br>wearables and cabin sensors"] -->|MQTT| broker["Mosquitto"]
    broker --> bridge["MQTT bridge<br>validates and routes"]
    bridge -->|HTTP and ingestion key| api["Mission API<br>Bun and Elysia"]
    api --> nats["NATS JetStream"]
    nats --> worker["Telemetry worker"]
    worker --> tsdb[("TimescaleDB")]
    worker --> redis[("Redis<br>latest values")]
    worker --> s3[("S3 storage<br>raw archive")]
    worker -->|WebSocket events| app["Crew app<br>Next.js"]
    api <--> app
```

| Part | Stack |
| --- | --- |
| Crew app | Next.js, React, Tailwind CSS |
| Mission API | Bun, Elysia, Drizzle, PostgreSQL with TimescaleDB, Redis, NATS JetStream, S3-compatible storage |
| Simulation | MQTT devices, an HTTP ingestion bridge, and a browser monitor |
| Machine learning | Python, Ridge regression and a temporal convolutional network, Isolation Forest, ONNX |
| Pitch and video | Slidev decks, and a 29-second video rendered from the running app |

## Quick start

You need only Docker with the Compose plugin.

```bash
docker compose -f compose.demo.yml up -d --build --wait
```

Open [localhost:8080](http://localhost:8080), pick a crew member (AX-01 to AX-05) and sign in with PIN `123456`.
The first build takes a few minutes. The simulation monitor is at [localhost:8081](http://localhost:8081), and the
API documentation at [localhost:8080/docs](http://localhost:8080/docs).

To develop instead, install [Bun](https://bun.sh) and run these from the repository root:

| Command | Starts |
| --- | --- |
| `bun run simulation:start` | Infrastructure, database, demo scenario, API, MQTT bridge and the station devices |
| `bun frontend` | The crew app on [localhost:3000](http://localhost:3000) |
| `bun backend --seed` | The API on port 3001 in watch mode, with a fresh demo scenario |
| `bun slidev` | The live presentation deck |
| `bun video` | The 29-second product video |

The full instructions are in the [local run guide](docs/local-setup.md).

## Documentation

Everything else lives in [`docs/`](docs/) and in the README of each part.

| Read this | To find |
| --- | --- |
| [Run OrVitals locally](docs/local-setup.md) | Development setup, frontend settings, offline mode, troubleshooting |
| [Run the demo stack](docs/demo-deployment.md) | The all-in-Docker demo, reseeding before a presentation, settings and limits |
| [Mission Monitoring API](docs/api.md) | Authentication, dashboards, telemetry, health observations, alerts, exports |
| [External services](docs/infrastructure.md) | What each service in `docker-compose.yml` does and where it listens |
| [Dashboard data and measurements](docs/Dashboard_Measurements.md) | Which health indicators are tracked and why |
| [Data needs and API routes](docs/Data_API_Interface.md) | The data behind each screen and the routes that serve it |
| [Technical recommendations](docs/Tech_Stack.md) | The architecture choices and their reasons |
| [Local ONNX research](docs/local-onnx-research.md) | The research note behind local forecasting |
| [Ideation](docs/IDEATION.md) | The first ideas for the project |

| Part | README |
| --- | --- |
| Mission API | [backend/README.md](backend/README.md) |
| Simulation and MQTT monitor | [simulation/README.md](simulation/README.md) |
| Machine learning | [ml/README.md](ml/README.md) |
| Pitch decks | [pitch/README.md](pitch/README.md) |
| Product video | [video/README.md](video/README.md) |

## Repository layout

| Directory | Contents |
| --- | --- |
| [`frontend/`](frontend/) | The crew app |
| [`backend/`](backend/) | The mission API, database schemas and migrations, demo seed |
| [`simulation/`](simulation/) | Simulated devices, the MQTT bridge and the browser monitor |
| [`ml/`](ml/) | Forecasting and anomaly detection, exported ONNX models, evaluation reports |
| [`pitch/`](pitch/) | The pitch and live presentation decks |
| [`video/`](video/) | The product video renderer |
| [`deploy/`](deploy/) | Reverse proxy configuration for the demo stack |
| [`docs/`](docs/) | Project documentation |

## Team

Team [Sumfleet](https://www.spaceappschallenge.org/2026/find-a-team/sumfleet/) took part in the Paris local event.

| Member | Space Apps profile |
| --- | --- |
| Marc Mendia ([MrAmarok](https://github.com/MrAmarok)) | `dvaking` |
| Tom Mendy ([Tom-Mendy](https://github.com/Tom-Mendy)) | `nainjoueur` |
| Ethan Thierry ([Ethan](https://github.com/IchiiDev))  | `ichiidev` |

## What comes next

- Connect forecasts and anomaly detection to live alerts.
- Validate indicators and thresholds with flight surgeons.
- Support real devices: certified wearables and badge sign-in.
- Add a clickable body map and gamified health routines.

## License

Copyright © 2026 Marc Mendia, Tom Mendy and Ethan Thierry.

OrVitals is free software, released under the [GNU Affero General Public License v3.0](LICENSE). You may use, study,
share and modify it. If you distribute a modified version, or run one as a network service, you must publish its
source code under the same license.
