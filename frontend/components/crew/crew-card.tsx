import { ArrowRight, Clock, ListChecks } from "lucide-react";
import Link from "next/link";
import { Avatar } from "@/components/layout/brand";
import { StatusDot } from "@/components/ui/status";
import { cn } from "@/lib/cn";
import type { CrewMemberSummary, Severity } from "@/lib/types";

const statusPill: Record<Severity, string> = {
  nominal: "bg-nominal/12 text-nominal",
  caution: "bg-caution/12 text-caution",
  critical: "bg-critical/12 text-critical",
};

/**
 * Figma "CrewCard V2": round avatar, name, role, plain-language status, pending count and a
 * full-width "That's me" action. The whole card is clickable (the link's ::after covers it).
 * `lastUsed` (profile cookie, kept after logout) only adds a discreet badge: accent border /
 * filled button are the hover look, so they would read as a card stuck in "selected".
 */
export function CrewCard({ member, lastUsed = false }: { member: CrewMemberSummary; lastUsed?: boolean }) {
  const { astronaut } = member;
  const fullName = `${astronaut.firstname} ${astronaut.lastname}`;
  return (
    <article
      className={cn(
        "group relative flex w-[300px] shrink-0 snap-start flex-col gap-5 rounded-lg border bg-surface p-6",
        "border-line-subtle transition-[translate,border-color,box-shadow] duration-300 ease-out hover:-translate-y-1 hover:border-line hover:[box-shadow:var(--shadow-hover)] motion-reduce:hover:translate-y-0",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <Avatar
          initials={astronaut.initials}
          size="lg"
          round
          className="transition-colors duration-300 group-hover:border-accent/60"
        />
        <div className="flex flex-col items-end gap-2">
          <span className="text-label-sm text-fg-3">{astronaut.id}</span>
          {lastUsed && (
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-1 text-label-sm text-fg-2">
              <Clock className="size-3" aria-hidden />
              Last used
            </span>
          )}
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-1">
        <h2 className="truncate text-h2 text-fg">{fullName}</h2>
        <p className="truncate text-body-sm text-fg-2">{astronaut.role}</p>
      </div>

      <div className="flex flex-col items-start gap-2.5">
        <StatusDot
          tone={member.status}
          className={cn("max-w-full rounded-full py-1 pl-2.5 pr-3", statusPill[member.status])}
          labelClassName="truncate text-caption-strong"
        >
          {member.statusLabel}
        </StatusDot>
        <p className="flex items-center gap-1.5 text-caption text-fg-2">
          <ListChecks className="size-3.5 shrink-0 text-fg-3" aria-hidden />
          {member.pendingLabel}
        </p>
      </div>

      <Link
        href={`/sign-in/${astronaut.id}`}
        aria-label={`That’s me: ${fullName}`}
        className={cn(
          "mt-auto inline-flex h-10 w-full items-center justify-center gap-2 rounded-md text-body-strong transition-colors duration-300",
          "after:absolute after:inset-0 after:rounded-lg [&_svg]:size-[18px] [&_svg]:shrink-0",
          "border border-line bg-surface-2 text-fg group-hover:border-accent group-hover:bg-accent group-hover:text-on-accent",
        )}
      >
        That’s me
        <ArrowRight
          aria-hidden
          className="transition-transform duration-300 group-hover:translate-x-0.5 motion-reduce:transform-none"
        />
      </Link>
    </article>
  );
}
