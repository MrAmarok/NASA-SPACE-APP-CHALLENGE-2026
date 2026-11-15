import { Clock, FaceSlightlySmiling, GlassWater, Scale, Thermometer, TriangleExclamationPoint, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { lowerFirst } from "@/components/category/format";
import { progressLabel } from "@/components/dashboard/requests";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { MeasurementEntry } from "@/components/vitals/measurement-entry";
import { VITALS, vitalLabel } from "@/components/vitals/vitals-meta";
import { isQuestionnaireRequest, type CategoryTodo } from "@/lib/attention";
import { cn } from "@/lib/cn";
import { formatTime, untilTime } from "@/lib/format";
import type { Alert, DataRequest, MetricKey } from "@/lib/types";

/*
 * "To do today" of a category screen (Figma to-do card): the category's active alerts, then
 * its requests still to do, each with its one action. The sidebar badge of the category
 * counts exactly these items (lib/attention.ts).
 */

/** Requests answered with the measurement entry dialog (POST /me/measurements, /me/hydration). */
const ENTRY_METRICS = new Set<string>([...Object.keys(VITALS), "body_temperature", "body_mass", "hydration"]);

function requestIcon(metric: DataRequest["metric"]): LucideIcon {
  if (metric in VITALS) return VITALS[metric as MetricKey]!.icon;
  if (metric === "body_temperature") return Thermometer;
  if (metric === "body_mass") return Scale;
  if (metric === "hydration") return GlassWater;
  if (isQuestionnaireRequest({ metric })) return FaceSlightlySmiling;
  return Clock;
}

function requestTitle(r: DataRequest): string {
  if (r.metric in VITALS) return `Measure your ${lowerFirst(vitalLabel(r.metric as MetricKey))}`;
  if (r.metric === "body_temperature") return "Take your temperature";
  if (r.metric === "body_mass") return "Weigh yourself";
  if (r.metric === "hydration") return "Log what you drank";
  return r.title;
}

function Item({
  icon: Icon,
  tone,
  title,
  line,
  action,
}: {
  icon: LucideIcon;
  tone: "caution" | "critical";
  title: string;
  line: ReactNode;
  action?: ReactNode;
}) {
  return (
    <li className="flex flex-col gap-4 @md:flex-row @md:items-center @md:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <Icon className={cn("size-5 shrink-0", tone === "critical" ? "text-critical" : "text-caution")} aria-hidden />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-body-strong text-fg">{title}</p>
          <p className="text-caption text-fg-2">{line}</p>
        </div>
      </div>
      {action}
    </li>
  );
}

function AlertItem({ alert }: { alert: Alert }) {
  return (
    <Item
      icon={TriangleExclamationPoint}
      tone={alert.severity === "critical" ? "critical" : "caution"}
      title={alert.title}
      line={alert.summary}
    />
  );
}

function RequestItem({ request: r, now }: { request: DataRequest; now?: string }) {
  const late = r.status === "overdue";
  const due = (
    <span className={cn(late && "text-caution")}>
      Due at {formatTime(r.dueAt)} · {untilTime(r.dueAt, now)}
    </span>
  );
  let action: ReactNode = null;
  if (isQuestionnaireRequest(r)) {
    action = (
      <ButtonLink href="/questionnaire" className="w-full @md:w-auto">
        Answer
      </ButtonLink>
    );
  } else if (ENTRY_METRICS.has(r.metric)) {
    // Manual entry → POST /me/measurements (or /me/hydration) { requestId } via the offline outbox.
    action = <MeasurementEntry metric={r.metric as MetricKey} requestId={r.id} label="Enter now" className="w-full @md:w-auto" />;
  }
  return (
    <Item
      icon={requestIcon(r.metric)}
      tone="caution"
      title={requestTitle(r)}
      line={
        r.progress ? (
          <>
            {progressLabel(r.progress)} today · {due}
          </>
        ) : (
          due
        )
      }
      action={action}
    />
  );
}

/** Presentational: `LiveTodoCard` feeds it the live items of one category and its `now`. */
export function TodoCard({
  todo,
  now,
  empty,
  footer,
  className,
}: {
  todo: CategoryTodo;
  /** Words the delays ("in 54 min"); client callers pass it (see `useNow`). */
  now?: string;
  /** Text shown when nothing is asked. */
  empty: string;
  footer?: ReactNode;
  className?: string;
}) {
  const count = todo.alerts.length + todo.requests.length;
  return (
    <Card className={cn("@container flex flex-col gap-4", count > 0 && "border-caution/35", className)}>
      <h2 className="text-h2 text-fg">To do today</h2>
      {count === 0 ? (
        <p className="text-body-sm text-fg-2">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-5">
          {todo.alerts.map((a) => (
            <AlertItem key={a.id} alert={a} />
          ))}
          {todo.requests.map((r) => (
            <RequestItem key={r.id} request={r} now={now} />
          ))}
        </ul>
      )}
      {footer && <p className="text-caption text-fg-3">{footer}</p>}
    </Card>
  );
}
