import { DashboardView } from "@/components/dashboard/dashboard-view";
import { formatDayLong, plural } from "@/components/dashboard/format";
import { openRequests } from "@/components/dashboard/requests";
import { TodoStrip } from "@/components/dashboard/todo-strip";
import { renderWidgets } from "@/components/dashboard/widgets";
import {
  getActivity,
  getDashboard,
  getEnvironment,
  getHeartRateSeries,
  getHydration,
  getLatestVitals,
  getMe,
  getMission,
  getMyAlerts,
  getMyRequests,
  getQuestionnaires,
  getRadiation,
  getSleep,
  getSleepForecast,
} from "@/lib/api";
import { missionElapsed, NOW } from "@/lib/format";
// TODO(api): no route exposes the short history of SpO₂ / respiration yet
// (e.g. GET /me/metrics/:metric/series?limit=12); demo values are read from the mock layer.
import { sparklines } from "@/lib/mock/health";

/** V2 · 03 — personal dashboard (reading mode; "Personnaliser" switches to V2 · 03b in place). */
export default async function DashboardPage() {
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
  ] = await Promise.all([
    getMe(),
    getMission(),
    getDashboard(),
    getMyAlerts(),
    getMyRequests(),
    getLatestVitals(),
    getHeartRateSeries(),
    getSleep(),
    getSleepForecast(),
    getQuestionnaires(),
    getActivity(),
    getHydration(),
    getEnvironment(),
    getRadiation(),
  ]);

  const attention = alerts.length + openRequests(requests).length;
  const { days } = missionElapsed(mission.startedAt);
  const subtitle = `${formatDayLong(NOW)} · Jour ${days} de mission · ${
    attention ? `${plural(attention, "élément demande", "éléments demandent")} votre attention` : "rien ne demande votre attention"
  }`;

  const widgets = renderWidgets({
    vitals,
    heartRate7d,
    history: {
      heart_rate: heartRate7d.points.slice(-12).flatMap((p) => (p.value == null ? [] : [p.value])),
      spo2: sparklines.spo2,
      respiratory_rate: sparklines.respiratory_rate,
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

  return (
    <DashboardView
      astronautId={me.id}
      firstname={me.firstname}
      subtitle={subtitle}
      attention={attention}
      todo={<TodoStrip alerts={alerts} requests={requests} />}
      widgets={widgets}
      layout={dashboard.layout}
      catalog={dashboard.catalog}
    />
  );
}
