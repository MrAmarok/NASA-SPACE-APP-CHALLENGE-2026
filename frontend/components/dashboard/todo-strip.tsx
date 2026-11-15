import {
  Clock,
  FaceSlightlySmiling,
  Gauge,
  GlassWater,
  TrendingDown,
  TriangleExclamationPoint,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { Alert, Category, DataRequest } from "@/lib/types";
import { plural } from "./format";
import { openRequests, progressLabel, requestLabel, requestTiming } from "./requests";
import { SectionHeader } from "./section-header";

/*
 * "To do today" — fixed block above the grid (never part of gridstack):
 * active alerts first, then today's requests, each with exactly one action.
 */

const CATEGORY_HREF: Record<Category, string> = {
  vitals: "/vitals",
  sleep_mind: "/sleep",
  activity: "/activity",
  environment: "/environment",
  device: "/settings",
};

type TileProps = {
  icon: LucideIcon;
  title: string;
  line: string;
  /** Caution tint for alert tiles; caution text for late requests. */
  alert?: boolean;
  late?: boolean;
  action: ReactNode;
};

function Tile({ icon: Icon, title, line, alert, late, action }: TileProps) {
  return (
    <div
      className={cn(
        "flex min-h-[154px] min-w-0 flex-col items-start gap-2 rounded-lg border p-5",
        alert ? "border-caution/35 bg-caution/8" : "border-line-subtle bg-surface",
      )}
    >
      <Icon className={cn("size-5 shrink-0", alert ? "text-caution" : "text-fg-2")} strokeWidth={1.75} aria-hidden />
      <p className="text-body-strong text-fg">{title}</p>
      <p className={cn("text-caption", late ? "text-caution" : "text-fg-2")}>{line}</p>
      {action}
    </div>
  );
}

function alertTile(a: Alert): TileProps & { key: string } {
  const href = CATEGORY_HREF[a.category];
  // Plain-language wording of the V2 screens for the sleep trend; the alert's own summary otherwise.
  const sleepTrend = a.evidence?.metric === "sleep_duration" && a.evidence.delta < 0;
  return {
    key: a.id,
    icon: a.evidence && a.evidence.delta < 0 ? TrendingDown : TriangleExclamationPoint,
    title: sleepTrend ? "Your sleep is dropping" : a.title,
    line: sleepTrend ? `${a.evidence!.window} below your usual duration` : a.summary,
    alert: true,
    action: (
      <Link href={href} className="text-caption-strong text-accent hover:underline">
        See the trend →
      </Link>
    ),
  };
}

function requestTile(r: DataRequest, now?: string): TileProps & { key: string } {
  const t = requestTiming(r, now);
  const base = { key: r.id, title: requestLabel(r), late: t.late };
  switch (r.metric) {
    case "questionnaire.daily_wellbeing":
      return {
        ...base,
        icon: FaceSlightlySmiling,
        line: t.late ? t.text : `Fill in ${t.text.toLowerCase()}`,
        action: (
          <ButtonLink href="/questionnaire" size="sm">
            Answer
          </ButtonLink>
        ),
      };
    case "blood_pressure":
      return {
        ...base,
        icon: Gauge,
        line: t.late ? t.text : `Measure ${t.text.toLowerCase()}`,
        action: (
          <ButtonLink href="/vitals" size="sm" variant="secondary">
            Enter
          </ButtonLink>
        ),
      };
    case "hydration":
      return {
        ...base,
        icon: GlassWater,
        line: r.progress ? `${progressLabel(r.progress)} today` : t.text,
        late: t.late && !r.progress,
        action: (
          <ButtonLink href="/activity" size="sm" variant="secondary">
            Add
          </ButtonLink>
        ),
      };
    default:
      return {
        ...base,
        icon: Clock,
        line: t.text,
        action: (
          <ButtonLink href="/vitals" size="sm" variant="secondary">
            Enter
          </ButtonLink>
        ),
      };
  }
}

/** Presentational: `LiveTodoStrip` feeds it the live alerts / requests and its `now`. */
export function TodoStrip({ alerts, requests, now }: { alerts: Alert[]; requests: DataRequest[]; now?: string }) {
  const open = openRequests(requests);
  const tiles = [...alerts.map(alertTile), ...open.map((r) => requestTile(r, now))];
  return (
    <section id="todo" aria-labelledby="todo-title" className="flex scroll-mt-8 flex-col gap-4">
      <SectionHeader
        id="todo-title"
        title="To do today"
        meta={`${plural(alerts.length, "alert", "alerts")} · ${plural(open.length, "reading", "readings")}`}
      />
      {tiles.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {tiles.map(({ key, ...tile }) => (
            <Tile key={key} {...tile} />
          ))}
        </div>
      ) : (
        <p className="text-body-sm text-fg-3">Nothing to do for now.</p>
      )}
    </section>
  );
}
