# NASA Space Apps Challenge 2026 — Dashboard data and measurements

> **Project:** Health Monitoring Software for Astronauts on Space Missions  
> **Scope:** customizable health dashboard, offline operation, simulated sensor integration, reminders and experimental forecasts.  
> **Reference:** [NASA Space Apps Challenge 2026](https://www.spaceappschallenge.org/2026/challenges/health-monitoring-software/)

## 1. Dashboard goals

The dashboard must let an astronaut:

1. **See their current state** without being overwhelmed by information.
2. **Understand the trends** of their measurements compared with their personal reference values.
3. **Spot missing information** and answer collection reminders.
4. **Notice changes that deserve a check**, without any automated medical diagnosis.
5. **Keep working offline**, then sync new data as soon as a mission server is reachable.

The system explicitly distinguishes **measured**, **self-reported**, **simulated**, **calculated** and **predicted** data.

## 2. Main categories

| Category | Purpose | Examples |
|---|---|---|
| **Cardiovascular and respiratory** | Monitor the essential physiological signs | Heart rate, breathing rate, SpO₂, blood pressure |
| **Sleep and psychological health** | Follow fatigue and well-being over time | Sleep duration and quality, mood, fatigue, stress |
| **Activity and recovery** | Follow training and some habits | Exercise duration, hydration, recovery, body mass |
| **Space environment** | Put cabin risks in context | CO₂, ambient oxygen, pressure, temperature, radiation |
| **Operational follow-up** | Help act on the data | Reminders, unanswered requests, trends, alerts, synchronization |

## 3. Measurement catalog

### 3.1. Cardiovascular and respiratory health

| Measurement | Unit | Planned source | Target frequency for the demo | Priority |
|---|---|---|---|---|
| Heart rate | bpm | Simulated watch / vest | Every 5–60 s in the demo | **P0** |
| Breathing rate | breaths/min | Simulated vest | Every 30–60 s | **P0** |
| Oxygen saturation (SpO₂) | % | Simulated oximeter | Periodic | **P0** |
| Blood pressure | mmHg (systolic/diastolic) | Manual entry or simulated blood pressure monitor | On reminder | **P0** |
| Body temperature | °C | Thermometer / entry | As needed or per protocol | P1 |
| Heart rate variability (HRV) | ms (with the method stated) | Compatible sensor | When available | P2 |
| Electrocardiogram (ECG) | Signal and timestamp | Specialized sensor | One-off exam | P2 |

**Caution:** a wearable's skin temperature is not equivalent to core body temperature. A simulated SpO₂ or heart rate must not be presented as a real measurement.

### 3.2. Sleep and psychological health

| Measurement | Unit / scale | Planned source | Collection frequency | Priority |
|---|---|---|---|---|
| Sleep duration | h and min | Simulated watch / entry | At each wake-up | **P0** |
| Subjective sleep quality | 1 to 5 | Questionnaire | At each wake-up | **P0** |
| Perceived fatigue | 1 to 5 | Questionnaire | Daily or twice a day | **P0** |
| Mood | 1 to 5 | Questionnaire | Daily | **P0** |
| Perceived stress | 1 to 5 | Questionnaire | Daily | P1 |
| Bedtime and wake-up time | Timestamps | Watch / entry | Daily | P1 |
| Alertness / cognition test | Score and reaction time | Mini-test | Per protocol | P2 |

**Caution:** the 1-to-5 scales must be explained to the user and stay consistent. These subjective measurements alone cannot support a psychiatric diagnosis.

### 3.3. Physical activity, nutrition and recovery

| Measurement | Unit | Planned source | Frequency | Priority |
|---|---|---|---|---|
| Exercise duration | min/day | Simulated watch / entry | Daily | **P0** |
| Exercise goal reached | % of the individual program | Calculation | Daily | P1 |
| Hydration | L/day | Manual entry | Several times a day | **P0** |
| Perceived exertion | 1-to-10 scale | Questionnaire | After exercise | P1 |
| Recovery heart rate | bpm, or change over a defined duration | Simulated watch | After exercise | P1 |
| Energy intake | kcal/day | Entry | Daily | P2 |
| Body mass | kg | Suitable instrument | Periodic | P2 |
| Muscle strength | N, kgf or test score, per protocol | Specialized test | Periodic | P2 |

**Caution:** bone density cannot be measured continuously from a watch. It comes from specialized exams and belongs in the medical history, not in live telemetry.

### 3.4. Space environment

| Measurement | Unit | Planned source | Demo frequency | Priority |
|---|---|---|---|---|
| Ambient CO₂ | partial pressure in mmHg or concentration in ppm | Simulated cabin sensor | Every 30–60 s | **P0** |
| Cumulative radiation dose | mGy or a suitable dosimetry unit | Simulated dosimeter | At each reading | **P0** |
| Radiation dose rate | µGy/h, for example | Simulated dosimeter | Periodic | P1 |
| Atmospheric oxygen | partial pressure in kPa | Cabin sensor | Periodic | P1 |
| Atmospheric pressure | kPa | Cabin sensor | Periodic | P1 |
| Cabin temperature | °C | Cabin sensor | Periodic | P1 |
| Relative humidity | % | Cabin sensor | Periodic | P1 |

**Caution:** do not confuse **ambient radiation** with the **dose received by a person**. Likewise, Gy/Sv units and their submultiples are not interchangeable without suitable physical assumptions. Alert thresholds need sources and validation, not arbitrary numbers.

### 3.5. Additional on-demand medical measurements

| Measurement | Unit / format | Collection mode | Recommended display |
|---|---|---|---|
| Blood glucose | mg/dL or mmol/L | One-off measurement / entry | Medical history |
| Symptoms (pain, nausea, dizziness, etc.) | Structured questionnaire | Entry | Check-up / alerts to check |
| Temperature during symptoms | °C | Thermometer / entry | Check-up |
| Cognitive tests | Score, reaction time | Mini-test | History and trends |
| Lab tests | Results and units specific to each test | Import / entry | Medical history |
| Ultrasound | Image and report | Import | Medical record |
| Bone health | Exam results | Import | Longitudinal history |

These measurements must not be treated as continuous telemetry.

## 4. Recommended selection: 12 measurements for the MVP

The **12 priority measurements** for a consistent demo are:

| # | Measurement | Source type | Screen |
|---|---|---|---|
| 1 | Heart rate | Simulated watch | Vitals |
| 2 | Breathing rate | Simulated vest | Vitals |
| 3 | SpO₂ | Simulated oximeter | Vitals |
| 4 | Blood pressure | Manual entry | Vitals |
| 5 | Sleep duration | Simulated watch / entry | Sleep & Mind |
| 6 | Sleep quality | Questionnaire | Sleep & Mind |
| 7 | Perceived fatigue | Questionnaire | Sleep & Mind |
| 8 | Mood | Questionnaire | Sleep & Mind |
| 9 | Physical activity duration | Simulated watch / entry | Activity & Recovery |
| 10 | Hydration | Manual entry | Activity & Recovery |
| 11 | Ambient CO₂ | Simulated sensor | Environment |
| 12 | Cumulative radiation dose | Simulated dosimeter | Environment |

> The demo frequencies are **engineering choices for the prototype**, not NASA medical protocols.

## 5. Main page layout

Do not show all 12 measurements as large blocks at the same time. The dashboard must be **customizable per user**.

### 5.1. Eight recommended widgets

1. **Heart Rate** — recent value, mini chart and change over the chosen period.
2. **Sleep** — last night's duration, trend and subjective quality.
3. **SpO₂** — latest measurement, source and freshness.
4. **Exercise Compliance** — exercise time and progress toward the individual goal.
5. **Fatigue / Mood** — latest questionnaire and recent change.
6. **Radiation & Environment** — cumulative dose, CO₂ and access to environment details.
7. **Pending Measurements** — pending entry requests, with a way to answer them.
8. **Trends & Forecasts** — observed trends and experimental forecasts, clearly labeled.

Add a visible **status bar**: offline/online mode, last successful sync, number of items queued and state of the simulated sensors.

### 5.2. Dedicated screens

- Overview (`/dashboard`): personal summary.
- Vitals (`/vitals`): cardiovascular and respiratory measurements.
- Sleep & Mind (`/sleep`): sleep, fatigue, mood, stress.
- Activity & Recovery (`/activity`): physical activity, hydration, recovery.
- Environment (`/environment`): CO₂, radiation, temperature, pressure, humidity.
- Medical history (`/history`): one-off exams, results, observations.
- Settings (`/settings`): widgets, periods, reminders, sources, privacy.

### 5.3. Customization

Each astronaut can:

- Show, hide, move and resize widgets.
- Choose periods (`24 h`, `7 d`, `30 d`, custom period).
- Set entry reminders and their times.
- Set personal points of attention, distinguishing **preferences** from **medically validated thresholds**.
- Browse the history of requests and see which ones are still unanswered.
- Save their layout locally, then sync it.

## 6. Required information in each widget

A measurement widget must show, depending on the available data:

| Item | Why |
|---|---|
| **Value + unit** | Avoid any ambiguity |
| **Timestamp** | Tell a current measurement from an old one |
| **Source** | Show whether it comes from a sensor, an entry or a simulation |
| **Kind of data** | Measured, self-reported, simulated, calculated or predicted |
| **Trend** | Show the change, not just a snapshot |
| **Personal reference** | Put the change in context, when a reference is available |
| **Quality / validity** | Spot missing, inconsistent or outdated data |
| **Possible action** | Take a new measurement, fill in a questionnaire or open a procedure |

**Forecasts** must never replace observations in the same view without a visual distinction. Add the horizon, the method and, when possible, an uncertainty estimate.

## 7. Reminders and data requests

Plan three main entities:

- `reminder_rules`: requested measurement type, user, cadence, time and conditions.
- `data_requests`: request instances, due date, status and answer date.
- `measurements`: values actually collected and their provenance.

Possible states of a request: `pending`, `completed`, `skipped`, `overdue`.

**Important:** an unanswered request must never be read as a normal measurement. Missing information must be shown explicitly.

## 8. Proposed data model

```ts
type DataOrigin =
  | "manual"
  | "simulated_device"
  | "real_device"
  | "historical_dataset"
  | "derived"
  | "predicted";

type Measurement = {
  id: string;
  astronautId: string;
  metric: string;
  value: number;
  unit: string;
  measuredAt: string; // UTC ISO 8601
  receivedAt: string; // UTC ISO 8601
  origin: DataOrigin;
  deviceId?: string;
  isSynthetic: boolean;
  quality: "valid" | "suspect" | "missing";
  context?: Record<string, string | number | boolean>;
};

type DashboardWidget = {
  id: string;
  type: string;
  x: number;
  y: number;
  w: number;
  h: number;
  visible: boolean;
  period: "24h" | "7d" | "30d" | "custom";
};
```

For some measurements, a single `value` is not enough (e.g. systolic/diastolic blood pressure, ECG or imaging). Plan composite observations or a table of structured details for them.

## 9. Design and safety rules

1. **Do not invent medical thresholds** and present them as NASA standards.
2. **Do not create an arbitrary overall health score** from 0 to 100.
3. **Keep facts apart from forecasts** and show their origin.
4. **Keep the history and the timestamps**, especially with delayed synchronization.
5. **Do not infer bone density or a diagnosis** from indirect indicators.
6. **Keep validated safety alerts apart from experimental trends** produced by a model.
7. **Respect the privacy** of sensitive data, especially the mood and fatigue questionnaires.
8. **Test offline mode**: close and reopen the app, enter information, then sync without duplicates.

## 10. Suggested demo scenario

A single scenario can show the value of the whole application:

1. The simulated watch sends a series of shorter and shorter nights of sleep.
2. The dashboard shows the trend and its provenance.
3. A reminder asks the astronaut to rate their fatigue and mood.
4. The astronaut fills in the questionnaire while the mission server is unreachable.
5. The answers are saved locally and stay visible.
6. The forecasting engine shows an **experimental** future trend, with uncertainty.
7. On reconnection, the measurements and answers are synced without loss.
8. The system suggests checking the information and, when a validated protocol requires it, contacting the medical team; it does not make a diagnosis.

This covers **dashboard, reminders, simulated data, trends, AI, offline-first and synchronization** in one consistent demo.

## 11. Useful references

- [NASA Space Apps 2026 — Health Monitoring Software](https://www.spaceappschallenge.org/2026/challenges/health-monitoring-software/)
- [NASA — Human Research Program: Hazards](https://www.nasa.gov/hrp/hazards/)
- [NASA — Human Research Program: Risks](https://www.nasa.gov/hrp/risks/)
- [NASA — Ongoing HRP Research in Space](https://www.nasa.gov/hrp/ongoing-hrp-research/)
- [NASA — Human Research Roadmap Evidence Reports](https://humanresearchroadmap.nasa.gov/evidence/)
- [Canadian Space Agency — Bio-Monitor](https://www.asc-csa.gc.ca/eng/sciences/bio-monitor.asp)
- [Canadian Space Agency — CARDIOBREATH](https://www.asc-csa.gc.ca/eng/sciences/cardiobreath.asp)
- [NASA — Open Science Data Repository](https://osdr.nasa.gov/)

---

**Proposed decision for the MVP:** start with the 12 priority measurements, the 8 main widgets, the manual questionnaires, the sensor simulation and an explicit display of the sync state. Add the specialized exams afterwards.
