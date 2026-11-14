import { ArrowRight } from "lucide-react";
import { Avatar } from "@/components/layout/brand";
import { ButtonLink } from "@/components/ui/button";
import { StatusDot } from "@/components/ui/status";
import { cn } from "@/lib/cn";
import type { CrewMemberSummary } from "@/lib/types";

/**
 * Figma "CrewCard V2": round avatar, name, role, plain-language status line with
 * coloured dot, pending count and a full-width "C'est moi" action.
 * The whole card is clickable (the link's ::after covers it).
 */
export function CrewCard({ member, highlighted = false }: { member: CrewMemberSummary; highlighted?: boolean }) {
  const { astronaut } = member;
  const fullName = `${astronaut.firstname} ${astronaut.lastname}`;
  return (
    <article
      className={cn(
        "relative flex w-[300px] shrink-0 snap-start flex-col gap-5 rounded-lg bg-surface p-6 transition-colors",
        highlighted ? "border-[1.5px] border-accent" : "border border-line-subtle hover:border-line",
      )}
    >
      <Avatar initials={astronaut.initials} size="lg" round />

      <div className="flex flex-col gap-1">
        <h2 className="truncate text-h2 text-fg">{fullName}</h2>
        <p className="truncate text-body-sm text-fg-2">{astronaut.role}</p>
      </div>

      <div className="flex flex-col gap-1.5">
        <StatusDot tone={member.status} labelClassName="text-body-strong text-fg">
          {member.statusLabel}
        </StatusDot>
        <p className="text-caption text-fg-2">{member.pendingLabel}</p>
      </div>

      <ButtonLink
        href={`/identification/${astronaut.id}`}
        variant={highlighted ? "primary" : "secondary"}
        trailingIcon={<ArrowRight aria-hidden />}
        aria-label={`C’est moi : ${fullName}`}
        className="w-full after:absolute after:inset-0 after:rounded-lg"
      >
        C’est moi
      </ButtonLink>
    </article>
  );
}
