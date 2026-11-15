"use client";

import { ArrowRight, ScanLine } from "lucide-react";
import {
  useActionState,
  useId,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { loginWithPin, type LoginState } from "@/lib/server/auth-actions";

const LENGTH = 6;
const EMPTY = Array<string>(LENGTH).fill("");
const IDLE: LoginState = { status: "idle" };

/**
 * 6-digit PIN (one box per digit): auto-advance, backspace to the previous box,
 * arrow keys, paste / one-time-code autofill, numeric keyboard. Digits are masked.
 * "Continue" is enabled once the 6 digits are entered.
 *
 * Submits to the `loginWithPin` Server Action (POST /auth/crew-login, httpOnly session
 * cookie, redirect to /dashboard). The form posts the Server Action itself, so it also
 * works before hydration. A wrong code remounts the boxes (empty) and shows the error state.
 */
export function PinForm({ astronautId }: { astronautId: string }) {
  const [state, formAction, pending] = useActionState(loginWithPin, IDLE);
  const error = state.status === "error" ? state : null;
  return (
    <form action={formAction} className="flex w-full flex-col gap-8">
      <input type="hidden" name="astronautId" value={astronautId} />
      {/* Keyed by attempt: each failed attempt starts again from empty boxes. */}
      <PinFields
        key={error?.attempt ?? 0}
        error={error?.message ?? null}
        pending={pending}
      />
    </form>
  );
}

function PinFields({
  error: serverError,
  pending: submitting,
}: {
  error: string | null;
  pending: boolean;
}) {
  const labelId = useId();
  const messageId = useId();
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const [digits, setDigits] = useState<string[]>(EMPTY);
  // Mirror of `digits` for handlers that run before React re-renders (focus moves synchronously).
  const latest = useRef<string[]>(EMPTY);
  const [focused, setFocused] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // The server error stays visible until the astronaut types again.
  const [edited, setEdited] = useState(false);

  const update = (next: string[]) => {
    latest.current = next;
    setDigits(next);
  };

  const complete = digits.every((d) => d !== "");
  const error = edited ? null : serverError;

  const clearBox = (i: number) =>
    update(latest.current.map((d, j) => (j === i ? "" : d)));

  const focusBox = (i: number) => {
    const target = inputs.current[Math.max(0, Math.min(LENGTH - 1, i))];
    target?.focus();
    target?.select();
  };

  /** Writes `chars` starting at box `from`, then focuses the next empty box. */
  const fill = (from: number, chars: string) => {
    const next = [...latest.current];
    let i = from;
    for (const c of chars) {
      if (i >= LENGTH) break;
      next[i++] = c;
    }
    update(next);
    setMessage(null);
    setEdited(true);
    const firstEmpty = next.findIndex((d) => d === "");
    focusBox(firstEmpty === -1 ? LENGTH - 1 : firstEmpty);
  };

  const onChange = (i: number, raw: string) => {
    const typed = raw.replace(/\D/g, "");
    if (typed === "") {
      clearBox(i);
      return;
    }
    // Typing over an existing digit yields "old+new": keep only what was just typed.
    // Autofill (one-time-code) may drop the whole code into one box: spread it.
    const previous = latest.current[i];
    const chars =
      typed.length === 2 && previous !== "" && typed.startsWith(previous)
        ? typed.slice(1)
        : typed;
    fill(i, chars);
  };

  const onKeyDown = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && latest.current[i] === "" && i > 0) {
      e.preventDefault();
      clearBox(i - 1);
      focusBox(i - 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      focusBox(i - 1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      focusBox(i + 1);
    }
  };

  const onPaste = (i: number, e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "");
    if (pasted) fill(pasted.length >= LENGTH ? 0 : i, pasted.slice(0, LENGTH));
  };

  const onFocus = (i: number) => {
    setFocused(i);
    // Always type into the first empty box.
    const firstEmpty = latest.current.findIndex((d) => d === "");
    if (firstEmpty !== -1 && firstEmpty < i) focusBox(firstEmpty);
    else inputs.current[i]?.select();
  };

  const status = error ?? message;

  return (
    <>
      <input type="hidden" name="pin" value={digits.join("")} />
      <div className="flex w-full flex-col items-center gap-3">
        <p id={labelId} className="text-caption-strong text-fg-2">
          Your 6-digit PIN (demo code 1 2 3 4 5 6)
        </p>
        <div
          role="group"
          aria-labelledby={labelId}
          className="flex w-full gap-2"
        >
          {digits.map((digit, i) => {
            const active = focused === i;
            return (
              <div
                key={i}
                className={cn(
                  "relative flex h-14 min-w-0 flex-1 items-center justify-center rounded-md bg-surface-2 transition-colors",
                  active
                    ? cn(
                        "border-[1.5px]",
                        error ? "border-critical" : "border-accent",
                      )
                    : error
                      ? "border border-critical/70"
                      : digit
                        ? "border border-line"
                        : "border border-line-subtle",
                )}
              >
                <input
                  ref={(el) => {
                    inputs.current[i] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete={i === 0 ? "one-time-code" : "off"}
                  autoFocus={i === 0}
                  aria-label={`Digit ${i + 1} of ${LENGTH}`}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={status ? messageId : undefined}
                  value={digit}
                  disabled={submitting}
                  onChange={(e) => onChange(i, e.target.value)}
                  onKeyDown={(e) => onKeyDown(i, e)}
                  onPaste={(e) => onPaste(i, e)}
                  onFocus={() => onFocus(i)}
                  onBlur={() => setFocused((f) => (f === i ? null : f))}
                  className="absolute inset-0 size-full rounded-md bg-transparent text-center text-transparent caret-transparent outline-none selection:bg-transparent"
                />
                {digit ? (
                  <span
                    aria-hidden
                    className="pointer-events-none text-body text-fg"
                  >
                    ●
                  </span>
                ) : active ? (
                  <span
                    aria-hidden
                    className="pointer-events-none h-[22px] w-0.5 bg-accent motion-safe:animate-pulse"
                  />
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex w-full flex-col items-center gap-4">
        <Button
          type="submit"
          disabled={!complete || submitting}
          trailingIcon={<ArrowRight aria-hidden />}
          className="w-full"
        >
          Continue
        </Button>
        <button
          type="button"
          onClick={() => {
            // TODO(auth): POST /auth/badge { badgeUid } once a badge reader is wired.
            setMessage("Badge reader not available yet: use your PIN.");
          }}
          className="inline-flex items-center gap-1.5 text-body-strong text-accent hover:underline"
        >
          <ScanLine className="size-4" aria-hidden />
          Use my badge instead
        </button>
        <p
          id={messageId}
          role={error ? "alert" : "status"}
          className={cn(
            "text-center text-caption",
            error ? "text-critical" : "text-fg-2",
            !status && "sr-only",
          )}
        >
          {status}
        </p>
      </div>
    </>
  );
}
