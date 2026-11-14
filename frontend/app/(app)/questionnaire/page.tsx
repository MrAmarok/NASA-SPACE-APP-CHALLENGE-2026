import { PageContainer } from "@/components/layout/page-header";
import { Breadcrumb } from "@/components/questionnaire/breadcrumb";
import { QuestionnaireFlow } from "@/components/questionnaire/questionnaire-flow";
import { getMyAlerts, getMyRequests, getQuestionnaireDefinition, getSyncStatus } from "@/lib/api";
import { cn } from "@/lib/cn";
import { clockNow, formatTime, untilTime } from "@/lib/format";

/** V2 · 10 — Questionnaire fatigue & humeur. */
export default async function QuestionnairePage() {
  const [definition, requests, alerts, sync] = await Promise.all([
    getQuestionnaireDefinition(),
    getMyRequests(),
    getMyAlerts(),
    getSyncStatus(),
  ]);

  const request =
    requests.find(
      (r) => r.metric === "questionnaire.daily_wellbeing" && (r.status === "pending" || r.status === "overdue"),
    ) ?? null;
  const late = request != null && Date.parse(request.dueAt) <= Date.parse(clockNow());

  const subtitle = (
    <span className={cn(late && "text-caution")}>
      {request ? `Prévu à ${formatTime(request.dueAt)} · ${untilTime(request.dueAt)} · environ 1 minute` : "Environ 1 minute"}
    </span>
  );

  // Why we ask today: the active sleep / mind alert if there is one, otherwise the reminder rule.
  const sleepAlert = alerts.find((a) => a.category === "sleep_mind");
  const why = sleepAlert
    ? `${sleepAlert.summary} : ces réponses aident l’équipe médicale à suivre votre état.`
    : (request?.reason ?? null);

  return (
    <PageContainer>
      <QuestionnaireFlow
        questions={definition.questions}
        request={request && { id: request.id, dueAt: request.dueAt }}
        online={sync.online}
        why={why}
        subtitle={subtitle}
        breadcrumb={
          <Breadcrumb parent={{ href: "/sommeil", label: "Sommeil & Mental" }} current="Questionnaire quotidien" />
        }
      />
    </PageContainer>
  );
}
