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

/** V2 · 03 — personal dashboard (reading mode; "Personnaliser" switches to V2 · 03b in place). */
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
  const subtitle = `${formatDayLong(clockNow())} · Jour ${days} de mission · ${
    attention ? `${plural(attention, "élément demande", "éléments demandent")} votre attention` : "rien ne demande votre attention"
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
      <EmptyWidget id="hr-trend-7d" title="Tendance cardiaque">
        Aucune mesure sur la période sélectionnée
      </EmptyWidget>
    );
  }
  if (sleep.nights.length === 0) {
    widgets.sleep = (
      <EmptyWidget id="sleep" title="Sommeil">
        Aucune nuit reçue
      </EmptyWidget>
    );
  }
  if (forecast.points.length === 0) {
    widgets["forecast-sleep"] = (
      <EmptyWidget id="forecast-sleep" title="Prévision du sommeil">
        Pas encore assez de nuits pour une prévision
      </EmptyWidget>
    );
  }
  if (!questionnaires.latestKnown) {
    widgets.mood = (
      <EmptyWidget id="mood" title="Fatigue et humeur">
        Aucun questionnaire rempli
      </EmptyWidget>
    );
  }
  if (!activity.days.some((d) => d.minutes != null)) {
    widgets.activity = (
      <EmptyWidget id="activity" title="Exercice">
        Aucune séance reçue
      </EmptyWidget>
    );
  }
  if (!radiation.available) {
    widgets.radiation = (
      <EmptyWidget id="radiation" title="Radiation">
        Aucune donnée du dosimètre personnel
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
        title: "Tableau de bord",
        period,
        data: {
          Profil: me,
          Mission: mission,
          Vitals: vitals,
          "Historique cardiaque": heartRate7d,
          "Historique SpO2": spo2History,
          "Historique respiratoire": respirationHistory,
          Sommeil: { ...sleep, nights: sleep.nights.slice(-periodDays(period)) },
          "Prévision expérimentale": forecast,
          Questionnaires: questionnaires.history,
          Activité: activity,
          "Hydratation du jour": hydration,
          Environnement: environment,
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
