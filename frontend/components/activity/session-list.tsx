import { ArrowRight } from "lucide-react";
import { listTime } from "@/components/category/format";
import { ListCardHeader, ListRow } from "@/components/category/list";
import { StatusLine } from "@/components/category/metric-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ExerciseSession } from "@/lib/types";
import { ExertionEntry } from "./exertion-entry";

/**
 * "Recent sessions": an exertion that was not reported stays an absence ("not rated"), never a 0;
 * "Rate" reports it (POST /me/exercise/sessions/:id/exertion via the outbox).
 */
export function SessionList({ sessions, limit = 3 }: { sessions: ExerciseSession[]; limit?: number }) {
  return (
    <Card className="flex flex-col">
      <ListCardHeader
        title="Recent sessions"
        action={
          // TODO: no sessions history screen yet (GET /me/exercise/sessions with pagination).
          <Button variant="ghost" size="sm" trailingIcon={<ArrowRight aria-hidden />}>
            View all sessions
          </Button>
        }
      />
      <ul>
        {sessions.slice(0, limit).map((s) => (
          <ListRow
            key={s.id}
            time={listTime(s.startedAt, "Today")}
            item={s.perceivedExertion != null ? `${s.type} · exertion ${s.perceivedExertion}/10` : s.type}
            value={`${s.durationMin} min`}
            status={
              s.perceivedExertion != null ? (
                <StatusLine tone="nominal" label="Completed" />
              ) : (
                <StatusLine tone="missing" label="Exertion not rated" />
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
