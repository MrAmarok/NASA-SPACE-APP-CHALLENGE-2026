/**
 * Last-resort full refresh of the route, run only when it cannot disturb the user.
 *
 * Live values reach the screens through lib/live-store.ts; a refresh is kept only for what
 * the socket does not carry (e.g. a questionnaire synced later by the outbox shows in the
 * mood widget, a long outage of the socket). It waits until the user is idle: tab visible,
 * no dialog open, no field focused, no dashboard edit (`data-live-busy`), no input for 4 s.
 */
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";

const QUIET_MS = 4_000;
const RETRY_MS = 2_000;

/** Elements that mark an ongoing task (a modal, the dashboard in edit mode…). */
export const BUSY_SELECTOR = 'dialog[open], [aria-modal="true"], [data-live-busy]';

const FIELD_SELECTOR =
  'input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]), textarea, select';

let lastInteraction = 0;
let tracking = false;

function trackInteractions() {
  if (tracking || typeof window === "undefined") return;
  tracking = true;
  const mark = () => {
    lastInteraction = Date.now();
  };
  for (const type of ["pointerdown", "keydown", "wheel", "touchstart", "input"]) {
    window.addEventListener(type, mark, { capture: true, passive: true });
  }
}

/** True while a full re-render could disturb what the user is doing. */
export function userIsBusy(now = Date.now(), doc: Document = document): boolean {
  if (doc.visibilityState === "hidden") return true;
  if (doc.querySelector(BUSY_SELECTOR)) return true;
  const el = doc.activeElement;
  if (el instanceof HTMLElement && (el.isContentEditable || el.matches(FIELD_SELECTOR))) return true;
  return now - lastInteraction < QUIET_MS;
}

/**
 * Returns `schedule()`: one `router.refresh()` once the user is idle. Calls made while one is
 * waiting coalesce into it; unmounting cancels it.
 */
export function useIdleRefresh(): () => void {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    trackInteractions();
    return () => {
      clearTimeout(timer.current);
      timer.current = undefined;
    };
  }, []);

  return useCallback(() => {
    if (timer.current) return;
    const attempt = () => {
      if (userIsBusy()) {
        timer.current = setTimeout(attempt, RETRY_MS);
        return;
      }
      timer.current = undefined;
      router.refresh();
    };
    timer.current = setTimeout(attempt, RETRY_MS);
  }, [router]);
}
