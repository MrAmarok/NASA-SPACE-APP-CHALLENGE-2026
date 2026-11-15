/**
 * Colour theme: `data-theme` on <html>. Dark is the default (no attribute, or "dark");
 * "light" switches the tokens in app/globals.css. The choice is a device preference kept
 * in localStorage, so it never reaches the server and pages stay statically prerendered.
 */
export type Theme = "dark" | "light";

export const DEFAULT_THEME: Theme = "dark";
export const THEME_STORAGE_KEY = "astra.theme";

export const isTheme = (value: unknown): value is Theme => value === "dark" || value === "light";

/**
 * Runs in <head> while the HTML is parsed, before the first paint, so a stored light theme
 * never flashes dark (Next guide "Preventing flash before hydration" › Themes).
 */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;
