import { selectedPeriod, periodDays, sampleValues, type PeriodSearchParams } from "@/lib/period";
import { EmptyWidget } from "@/app/_ui/empty";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { formatDayLong, plural } from "@/components/dashboard/format";
import { openRequests } from "@/components/dashboard/requests";
import { LiveTodoStrip } from "@/components/dashboard/live-todo-strip";
import { renderWidgets } from "@/components/dashboard/widgets";
import {
  getActivity,
  getDashboard,
  getEnvironment,
  getHeartRateSeries,
  getHydration,
  getLatestVitals,
  getMe,
  getVitalPeriodSeries,
  getMission,
  getMyAlerts,
  getMyRequests,
  getQuestionnaires,
  getRadiation,
  getSleep,
  getSleepForecast,
} from "@/lib/api";
import { clockNow, missionElapsed } from "@/lib/format";

/** V2 · 03 — personal dashboard (reading mode; "Customize" switches to V2 · 03b in place). */
export default async function DashboardPage({ searchParams }: { searchParams: PeriodSearchParams }) {
  const period = selectedPeriod((await searchParams).period, ["24h", "7d", "30d"] as const, "7d");
  const [
    me,
    mission,
    dashboard,
    alerts,
    requests,
    vitals,
    heartRate7d,
    sleep,
    forecast,
    questionnaires,
    activity,
    hydration,
    environment,
    radiation,
    spo2History,
    respirationHistory,
  ] = await Promise.all([
    getMe(),
    getMission(),
    getDashboard(),
    getMyAlerts(),
    getMyRequests(),
    getLatestVitals(),
    getHeartRateSeries(period),
    // At least one full week for the sleep bars, even on the 24 h view.
    getSleep(Math.max(7, periodDays(period))),
    getSleepForecast(),
    getQuestionnaires(),
    getActivity(periodDays(period)),
    getHydration(),
    getEnvironment(),
    getRadiation(),
    getVitalPeriodSeries("spo2", period),
    getVitalPeriodSeries("respiratory_rate", period),
  ]);

  const attention = alerts.length + openRequests(requests).length;
  const { days } = missionElapsed(mission.startedAt);
  const subtitle = `${formatDayLong(clockNow())} · Mission day ${days} · ${
    attention ? `${plural(attention, "item needs", "items need")} your attention` : "nothing needs your attention"
  }`;

  const widgets = renderWidgets({
    period,
    series: { heart_rate: heartRate7d.points, spo2: spo2History.points, respiratory_rate: respirationHistory.points },
    vitals,
    heartRate7d,
    history: {
      heart_rate: sampleValues(heartRate7d.points.flatMap((p) => (p.value == null ? [] : [p.value]))),
      spo2: sampleValues(spo2History.points.flatMap((p) => p.value == null ? [] : [p.value])),
      respiratory_rate: sampleValues(respirationHistory.points.flatMap((p) => p.value == null ? [] : [p.value])),
    },
    sleep,
    forecast,
    questionnaires,
    activity,
    hydration,
    environment,
    radiation,
    requests,
  });

  // Explicit absences when the mission server has nothing yet for a widget.
  if (heartRate7d.points.length === 0) {
    widgets["hr-trend-7d"] = (
      <EmptyWidget id="hr-trend-7d" title="Heart rate trend">
        No reading in the selected period
      </EmptyWidget>
    );
  }
  if (sleep.nights.length === 0) {
    widgets.sleep = (
      <EmptyWidget id="sleep" title="Sleep">
        No night received
      </EmptyWidget>
    );
  }
  if (forecast.points.length === 0) {
    widgets["forecast-sleep"] = (
      <EmptyWidget id="forecast-sleep" title="Sleep forecast">
        Not enough nights yet for a forecast
      </EmptyWidget>
    );
  }
  if (!questionnaires.latestKnown) {
    widgets.mood = (
      <EmptyWidget id="mood" title="Fatigue & mood">
        No questionnaire answered
      </EmptyWidget>
    );
  }
  if (!activity.days.some((d) => d.minutes != null)) {
    widgets.activity = (
      <EmptyWidget id="activity" title="Exercise">
        No session received
      </EmptyWidget>
    );
  }
  if (!radiation.available) {
    widgets.radiation = (
      <EmptyWidget id="radiation" title="Radiation">
        No data from the personal dosimeter
      </EmptyWidget>
    );
  }

  return (
    <DashboardView
      period={period}
      astronautId={me.id}
      firstname={me.firstname}
      subtitle={subtitle}
      report={{
        title: "Dashboard",
        period,
        data: {
          Profile: me,
          Mission: mission,
          Vitals: vitals,
          "Heart rate history": heartRate7d,
          "SpO₂ history": spo2History,
          "Breathing rate history": respirationHistory,
          Sleep: { ...sleep, nights: sleep.nights.slice(-periodDays(period)) },
          "Experimental forecast": forecast,
          Questionnaires: questionnaires.history,
          Activity: activity,
          "Today’s hydration": hydration,
          Environment: environment,
          Radiation: radiation.available ? radiation : null,
        },
      }}
      todo={<LiveTodoStrip alerts={alerts} requests={requests} astronautId={me.id} serverNow={clockNow()} />}
      widgets={widgets}
      layout={dashboard.layout}
      catalog={dashboard.catalog}
      dashboardId={dashboard.dashboardId}
      version={dashboard.version}
    />
  );
}
