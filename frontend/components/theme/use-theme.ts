"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";
import { DEFAULT_THEME, isTheme, THEME_STORAGE_KEY, type Theme } from "@/lib/theme";

function readStoredTheme(): Theme | null {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isTheme(value) ? value : null;
  } catch {
    return null;
  }
}

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

const getSnapshot = (): Theme => (document.documentElement.dataset.theme === "light" ? "light" : "dark");
const getServerSnapshot = (): Theme => DEFAULT_THEME;

/** Applies the theme to <html> right away and remembers it on this device. */
export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage blocked (private mode…): the theme still applies for this page view.
  }
}

/**
 * Current theme, kept in sync with <html data-theme>. The head script already applied the
 * stored theme; the layout effect re-applies it after React's development remount, which
 * resets the attributes of <html> (no-op in production).
 */
export function useTheme(): Theme {
  useLayoutEffect(() => {
    const stored = readStoredTheme();
    if (stored && document.documentElement.dataset.theme !== stored) document.documentElement.dataset.theme = stored;
  }, []);
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
