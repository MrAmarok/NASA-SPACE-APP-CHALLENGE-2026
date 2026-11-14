import { ArrowRight } from "lucide-react";
import { listTime } from "@/components/category/format";
import { ListCardHeader, ListRow } from "@/components/category/list";
import { StatusLine } from "@/components/category/metric-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ExerciseSession } from "@/lib/types";
import { ExertionEntry } from "./exertion-entry";

/**
 * "Dernières séances": an effort that was not declared stays an absence ("non renseigné"), never a 0;
 * « Renseigner » declares it (POST /me/exercise/sessions/:id/exertion via the outbox).
 */
export function SessionList({ sessions, limit = 3 }: { sessions: ExerciseSession[]; limit?: number }) {
  return (
    <Card className="flex flex-col">
      <ListCardHeader
        title="Dernières séances"
        action={
          // TODO: no sessions history screen yet (GET /me/exercise/sessions with pagination).
          <Button variant="ghost" size="sm" trailingIcon={<ArrowRight aria-hidden />}>
            Voir toutes les séances
          </Button>
        }
      />
      <ul>
        {sessions.slice(0, limit).map((s) => (
          <ListRow
            key={s.id}
            time={listTime(s.startedAt, "Auj.")}
            item={s.perceivedExertion != null ? `${s.type} · effort ${s.perceivedExertion}/10` : s.type}
            value={`${s.durationMin} min`}
            status={
              s.perceivedExertion != null ? (
                <StatusLine tone="nominal" label="Terminée" />
              ) : (
                <StatusLine tone="missing" label="Effort non renseigné" />
              )
            }
            action={
              s.perceivedExertion == null ? (
                <ExertionEntry sessionId={s.id} sessionLabel={`${s.type} · ${s.durationMin} min`} />
              ) : undefined
            }
          />
        ))}
      </ul>
    </Card>
  );
}
