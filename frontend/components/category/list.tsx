import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Title row of a list card: Heading/18 + optional link/button on the right. */
export function ListCardHeader({ title, action }: { title: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 pb-3">
      <h2 className="text-h2 text-fg">{title}</h2>
      {action}
    </div>
  );
}

/**
 * V2 simple list row (Figma "ListRow V2"): time · item · value · status, hairline on top.
 * The value column is rendered whenever `value` is provided (even empty) so rows stay aligned.
 * With an `action`, the status shrinks to its content and the action sits at the end.
 */
export function ListRow({
  time,
  item,
  itemStrong = false,
  value,
  status,
  action,
}: {
  time: ReactNode;
  item: ReactNode;
  itemStrong?: boolean;
  value?: ReactNode;
  status: ReactNode;
  action?: ReactNode;
}) {
  return (
    <li className={cn("flex items-center gap-4 border-t border-line-subtle", action ? "py-3" : "py-3.5")}>
      <span className="w-[120px] shrink-0 text-mono text-fg-3">{time}</span>
      <span className={cn("min-w-0 flex-1 text-fg", itemStrong ? "text-body-strong" : "text-body")}>{item}</span>
      {value !== undefined && <span className="w-[110px] shrink-0 text-mono text-fg">{value}</span>}
      <span className={cn("flex shrink-0", action ? "justify-end" : "w-[230px] max-w-[40%]")}>{status}</span>
      {action}
    </li>
  );
}
