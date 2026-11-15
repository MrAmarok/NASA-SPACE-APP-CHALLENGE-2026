import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatusDot } from "@/components/ui/status";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/format";
import type { ModuleStatus } from "@/lib/types";
import { latestOf, moduleAbsenceLine, moduleValuesLine, sortModules } from "./format";

/** Habitat modules; the ones with missing data come first, shown as an absence (never as zero). */
export function ModulesCard({ modules }: { modules: ModuleStatus[] }) {
  const sorted = sortModules(modules);
  const lastAt = latestOf(modules.map((m) => m.lastReadingAt));

  return (
    <Card className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pb-3">
        <h2 className="text-h2 text-fg">Modules</h2>
        <p className="text-caption text-fg-3">
          {modules.length} module{modules.length === 1 ? "" : "s"} tracked{lastAt ? ` · last reading ${formatTime(lastAt)}` : ""}
        </p>
      </div>

      <ul className="flex flex-col gap-1">
        {sorted.map((m) => (
          <ModuleRow key={m.module} module={m} />
        ))}
      </ul>

      <div className="pt-3">
        {/* TODO(route): environment readings detail page (GET /missions/:missionId/environment/series). */}
        <Button variant="ghost" size="sm" trailingIcon={<ArrowRight aria-hidden />}>
          View reading details
        </Button>
      </div>
    </Card>
  );
}

function ModuleRow({ module: m }: { module: ModuleStatus }) {
  const ok = m.status === "nominal";
  const state = ok
    ? "Normal"
    : m.lastReadingAt
      ? `No data since ${formatTime(m.lastReadingAt)}`
      : "No data received";

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line-subtle py-3.5">
      <StatusDot tone={ok ? "nominal" : "caution"} className="[&>span:first-child]:size-2.5" />
      <span className={cn("w-40 shrink-0 text-body-strong", ok ? "text-fg-2" : "text-fg")}>{m.label}</span>
      <span className={cn("min-w-0 flex-1", ok ? "text-mono-sm text-fg-3" : "text-body-sm text-fg-2")}>
        {ok ? moduleValuesLine(m.values) : m.status === "offline" ? "No reading received" : moduleAbsenceLine(m.values)}
      </span>
      <span className={cn("shrink-0 whitespace-nowrap text-body-sm", ok ? "text-nominal" : "text-caution")}>{state}</span>
    </li>
  );
}
