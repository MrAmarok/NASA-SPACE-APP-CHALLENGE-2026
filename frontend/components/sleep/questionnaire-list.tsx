import { ArrowRight } from "lucide-react";
import { listTime, upperFirst } from "@/components/category/format";
import { ListCardHeader, ListRow } from "@/components/category/list";
import { StatusLine, type StatusInfo } from "@/components/category/metric-card";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { untilTime } from "@/lib/format";
import type { QuestionnaireResponse } from "@/lib/types";

const QUESTIONNAIRE_HREF = "/questionnaire";

/** "Fatigue 4 · Humeur 2 · Stress 3" — an unanswered item stays visible as "—". */
function answersSummary(r: QuestionnaireResponse): string {
  const a = r.answers;
  const v = (n: number | undefined) => (n == null ? "—" : String(n));
  return `Fatigue ${v(a.fatigue)} · Humeur ${v(a.mood)} · Stress ${v(a.stress)}`;
}

function statusOf(r: QuestionnaireResponse): StatusInfo {
  switch (r.status) {
    case "overdue":
      return { tone: "caution", label: upperFirst(untilTime(r.dueAt)) };
    case "pending_sync":
      return { tone: "neutral", label: "Hors ligne · synchro en attente" };
    case "skipped":
      return { tone: "missing", label: "Non rempli" };
    case "completed":
      return { tone: "nominal", label: "Envoyé" };
  }
}

/** "Mes questionnaires": the last daily well-being questionnaires and their sync state. */
export function QuestionnaireList({ history, limit = 3 }: { history: QuestionnaireResponse[]; limit?: number }) {
  return (
    <Card className="flex flex-col">
      <ListCardHeader
        title="Mes questionnaires"
        action={
          <ButtonLink href={QUESTIONNAIRE_HREF} variant="ghost" size="sm" trailingIcon={<ArrowRight aria-hidden />}>
            Voir tout
          </ButtonLink>
        }
      />
      <ul>
        {history.slice(0, limit).map((r) => {
          const status = <StatusLine {...statusOf(r)} />;
          if (r.status === "overdue") {
            return (
              <ListRow
                key={r.id}
                time={listTime(r.dueAt, "Auj.")}
                item="Questionnaire fatigue & humeur"
                itemStrong
                status={status}
                action={
                  <ButtonLink href={QUESTIONNAIRE_HREF} size="sm" trailingIcon={<ArrowRight aria-hidden />}>
                    Répondre
                  </ButtonLink>
                }
              />
            );
          }
          return (
            <ListRow
              key={r.id}
              time={listTime(r.answeredAt ?? r.dueAt, "Auj.")}
              item={r.status === "skipped" ? <span className="text-fg-3">Questionnaire non rempli</span> : answersSummary(r)}
              value=""
              status={status}
            />
          );
        })}
      </ul>
    </Card>
  );
}
