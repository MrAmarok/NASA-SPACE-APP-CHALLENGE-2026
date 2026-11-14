"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { periodHref } from "./period";

export function usePeriodNavigation(defaultValue: string, allowed: readonly string[]) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const requested = params.get("period");
  const current = requested && allowed.includes(requested) ? requested : defaultValue;
  return { current, select: (period: string) => router.push(periodHref(pathname, params.toString(), period), { scroll: false }) };
}
