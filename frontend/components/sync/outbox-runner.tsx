"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { configureOutboxHooks, startOutbox } from "@/lib/outbox";
import { pruneSyncCredentials, resumeSession } from "@/lib/server/auth-actions";

/**
 * Runs the offline outbox on every page — signed-in screens AND the crew / identification
 * screens — so queued writes reach the mission server as soon as it answers again, whoever is
 * signed in (lib/outbox.ts startOutbox). Wires the session Server Actions it needs:
 * - resume an offline login once the server is back (then re-render with live data);
 * - release the sync credentials of astronauts whose queue is empty.
 */
export function OutboxRunner() {
  const router = useRouter();
  useEffect(() => {
    configureOutboxHooks({
      resume: async () => {
        const result = await resumeSession();
        if (result.status === "resumed") router.refresh();
        return result;
      },
      release: (keepOwners) => pruneSyncCredentials(keepOwners),
    });
    startOutbox();
  }, [router]);
  return null;
}
