"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { configureOutboxHooks, startOutbox } from "@/lib/outbox";
import { pruneSyncCredentials, resumeSession } from "@/lib/server/auth-actions";
import { EXPIRED_PARAM, EXPIRED_VALUE } from "@/lib/server/cookies";

/**
 * Runs the offline outbox on every page — signed-in screens AND the crew / identification
 * screens — so queued writes reach the mission server as soon as it answers again, whoever is
 * signed in (lib/outbox.ts startOutbox). Wires the session Server Actions it needs:
 * - resume an offline login once the server is back (then re-render with live data), or
 *   send back to sign-in when the server refuses its PIN;
 * - release the sync credentials of astronauts whose queue is empty.
 */
export function OutboxRunner() {
  const router = useRouter();
  useEffect(() => {
    configureOutboxHooks({
      resume: async () => {
        const result = await resumeSession();
        if (result.status === "resumed") router.refresh();
        // Offline sign-in the server refused (wrong PIN) or cannot check: sign in again.
        else if (result.status === "invalid" || result.status === "expired") router.replace(`/?${EXPIRED_PARAM}=${EXPIRED_VALUE}`);
        return result;
      },
      release: (keepOwners) => pruneSyncCredentials(keepOwners),
    });
    startOutbox();
  }, [router]);
  return null;
}
