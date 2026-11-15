#!/usr/bin/env node
/**
 * OrVitals product video: 29 s, 1920×1080, 30 fps, H.264 MP4.
 *
 * 1. Capture: signs in to the running app with Playwright and saves real screenshots of each
 *    screen (1440×900 at 2×), plus the boxes of the elements the camera and the cursor aim at.
 * 2. Render: builds an animated stage (browser-window mockup, captions, cursor, camera moves over
 *    the screenshots), steps it frame by frame in headless Chrome and pipes the frames to ffmpeg.
 *
 *   node render.mjs                         capture + render to out/orvitals-demo.mp4
 *   node render.mjs --skip-capture          render again from the last capture (.cache/)
 *   node render.mjs --still 3.8,12,27       write single frames (seconds) as PNG, no video
 *   node render.mjs --base http://localhost:3000 --crew AX-01 --pin 123456
 *
 * Needs the app running (the demo stack `bun run demo:up` serves it on :8080), Google Chrome
 * and ffmpeg on the PATH.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import { once } from "node:events";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { chromium } from "playwright-core";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const CACHE = path.join(HERE, ".cache");
const SHOTS = path.join(CACHE, "shots");

const { values: opt } = parseArgs({
  options: {
    base: { type: "string", default: process.env.ORVITALS_URL ?? "http://localhost:8080" },
    crew: { type: "string", default: "AX-01" },
    pin: { type: "string", default: process.env.DEMO_PIN ?? "123456" },
    out: { type: "string", default: path.join(HERE, "out", "orvitals-demo.mp4") },
    fps: { type: "string", default: "30" },
    still: { type: "string" },
    chrome: { type: "string", default: process.env.CHROME_PATH },
    "skip-capture": { type: "boolean", default: false },
  },
});

/** App viewport captured, and its pixel ratio (2× keeps text sharp when the camera zooms in). */
const VW = 1440;
const VH = 900;
const DPR = 2;
const STAGE = { w: 1920, h: 1080 };
/** Under the 30 s limit with a margin: encoders can round the last frame up. */
const DURATION = 29;

const log = (...a) => console.log("[video]", ...a);

main().catch((err) => {
  console.error("[video] failed:", err.message);
  process.exit(1);
});

async function main() {
  if (!opt.still && spawnSync("ffmpeg", ["-version"]).status !== 0) throw new Error("ffmpeg is not on the PATH");
  const browser = await chromium.launch(opt.chrome ? { executablePath: opt.chrome } : { channel: "chrome" });
  try {
    const manifestPath = path.join(CACHE, "manifest.json");
    if (!opt["skip-capture"]) await capture(browser, manifestPath);
    else if (!existsSync(manifestPath)) throw new Error("no capture in .cache/, run once without --skip-capture");
    const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
    await render(browser, manifest);
  } finally {
    await browser.close();
  }
}

/* ------------------------------------------------------------------------------------------ */
/* 1. Capture                                                                                 */
/* ------------------------------------------------------------------------------------------ */

async function capture(browser, manifestPath) {
  const base = opt.base.replace(/\/$/, "");
  log(`capturing ${base} as ${opt.crew}`);
  await fs.rm(SHOTS, { recursive: true, force: true });
  await fs.mkdir(SHOTS, { recursive: true });

  const context = await browser.newContext({
    viewport: { width: VW, height: VH },
    deviceScaleFactor: DPR,
    colorScheme: "dark",
    reducedMotion: "reduce",
    locale: "en-US",
    timezoneId: "UTC",
  });
  const page = await context.newPage();
  const shots = {};

  const settle = async (ms = 900) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(ms);
  };
  const open = async (route, ready) => {
    const res = await page.goto(base + route, { waitUntil: "networkidle" });
    if (!res?.ok()) throw new Error(`${route} answered ${res?.status() ?? "nothing"}. Is the app running at ${base}?`);
    await ready.first().waitFor({ state: "visible", timeout: 20_000 });
    await settle();
  };
  /** Page-coordinate box of the first visible match, or null (the stage then uses its defaults). */
  const boxOf = async (locator) => {
    try {
      const el = locator.first();
      if (!(await el.isVisible())) return null;
      const b = await el.boundingBox();
      const s = await page.evaluate(() => ({ x: scrollX, y: scrollY }));
      return b && { x: b.x + s.x, y: b.y + s.y, w: b.width, h: b.height };
    } catch {
      return null;
    }
  };
  const shot = async (name, { fullPage = false, anchors = {} } = {}) => {
    await page.evaluate(() => window.scrollTo(0, 0));
    const boxes = {};
    for (const [key, locator] of Object.entries(anchors)) boxes[key] = await boxOf(locator);
    const buf = await page.screenshot({ fullPage });
    await fs.writeFile(path.join(SHOTS, `${name}.png`), buf);
    const { w, h } = pngSize(buf);
    shots[name] = { src: `shots/${name}.png`, w: w / DPR, h: h / DPR, anchors: boxes };
    const missing = Object.keys(boxes).filter((k) => !boxes[k]);
    log(`  ${name.padEnd(12)} ${w / DPR}×${h / DPR}${missing.length ? `  (default position for: ${missing.join(", ")})` : ""}`);
  };

  // Crew selection, and the fonts the app uses.
  await open("/", page.getByText(/That.s me/));
  const fonts = await extractFonts(page);
  const card = page
    .locator("div, article, li")
    .filter({ has: page.getByText(opt.crew, { exact: true }) })
    .filter({ has: page.getByText(/That.s me/) })
    .last();
  await shot("crew", { anchors: { pick: card.getByText(/That.s me/) } });

  // Sign-in, one frame per PIN digit.
  const digit1 = page.getByLabel("Digit 1 of 6");
  await open(`/sign-in/${encodeURIComponent(opt.crew)}`, digit1);
  await digit1.focus();
  const continueBtn = page.getByRole("button", { name: "Continue" });
  await shot("signin-0", { anchors: { card: page.locator("section[aria-labelledby='identification-title']") } });
  for (let i = 1; i <= 6; i++) {
    await page.keyboard.type(opt.pin[i - 1] ?? "0");
    await page.waitForTimeout(150);
    await shot(`signin-${i}`, { anchors: i === 6 ? { submit: continueBtn } : {} });
  }
  await continueBtn.click();
  await page.waitForURL(/\/dashboard/, { timeout: 30_000 }).catch(() => {
    throw new Error(`sign-in as ${opt.crew} with PIN ${opt.pin} did not reach the dashboard`);
  });

  // Dashboard, then its customize mode (cancelled, nothing is saved).
  await page.getByText("To do today").first().waitFor({ timeout: 20_000 });
  await settle(1500);
  const customize = page.getByRole("button", { name: "Customize" });
  await shot("dashboard", { anchors: { todo: page.getByText("To do today"), customize } });
  await customize.click();
  await page.getByText("Add a widget").first().waitFor({ timeout: 10_000 });
  await settle(700);
  await shot("customize");
  await page.getByRole("button", { name: "Cancel" }).click();

  // Category pages, full height so the camera can travel down.
  const pages = [
    ["vitals", "/vitals", { chart: page.getByRole("heading", { name: /over \d+ (days|h)/i }) }],
    ["sleep", "/sleep", { banner: page.getByText(/getting shorter/i), chart: page.getByRole("heading", { name: "Your nights", exact: true }) }],
    ["environment", "/environment", { radiation: page.getByRole("heading", { name: "Radiation", exact: true }) }],
    ["risks", "/risks", { hazards: page.getByRole("heading", { name: /five hazards/i }) }],
    ["history", "/history", {}],
  ];
  for (const [name, route, anchors] of pages) {
    await open(route, page.locator("h1"));
    await shot(name, { fullPage: true, anchors });
  }
  await context.close();

  await fs.writeFile(path.join(CACHE, "fonts.css"), fonts.css);
  const logo = path.join(ROOT, "frontend/public/branding/orvitals-logo-dark.png");
  const hasLogo = existsSync(logo);
  if (hasLogo) await fs.copyFile(logo, path.join(CACHE, "logo.png"));
  const manifest = {
    capturedAt: new Date().toISOString(),
    base,
    crew: opt.crew,
    vw: VW,
    vh: VH,
    fonts: { sans: fonts.sans, mono: fonts.mono },
    logo: hasLogo ? "logo.png" : null,
    shots,
  };
  await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2));
}

/** The app's @font-face rules (Geist from next/font) with the files inlined, plus its font stacks. */
async function extractFonts(page) {
  const info = await page.evaluate(() => {
    const faces = [];
    for (const sheet of document.styleSheets) {
      let rules;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const r of rules) if (r instanceof CSSFontFaceRule) faces.push({ css: r.cssText, base: sheet.href ?? location.href });
    }
    const cs = getComputedStyle(document.documentElement);
    return { faces, sans: cs.getPropertyValue("--font-geist-sans").trim(), mono: cs.getPropertyValue("--font-geist-mono").trim() };
  });
  let css = "";
  for (const face of info.faces) {
    let rule = face.css;
    try {
      for (const m of [...rule.matchAll(/url\(["']?([^"')]+)["']?\)/g)]) {
        if (m[1].startsWith("data:")) continue;
        const res = await fetch(new URL(m[1], face.base));
        if (!res.ok) throw new Error(String(res.status));
        const type = m[1].endsWith(".woff") ? "font/woff" : "font/woff2";
        rule = rule.replace(m[0], `url(data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString("base64")})`);
      }
      css += `${rule}\n`;
    } catch {
      // A face that cannot be fetched falls back to the system stack.
    }
  }
  return { css, sans: info.sans, mono: info.mono };
}

function pngSize(buf) {
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

/* ------------------------------------------------------------------------------------------ */
/* 2. Render                                                                                  */
/* ------------------------------------------------------------------------------------------ */

async function render(browser, manifest) {
  const stagePath = path.join(CACHE, "stage.html");
  await fs.writeFile(stagePath, stageHtml(manifest));
  const page = await browser.newPage({ viewport: { width: STAGE.w, height: STAGE.h }, deviceScaleFactor: 1 });
  page.on("pageerror", (err) => console.error("[stage]", err.message));
  await page.goto(pathToFileURL(stagePath).href);
  await page.evaluate(() => window.stageReady);

  const outDir = path.dirname(path.resolve(opt.out));
  await fs.mkdir(outDir, { recursive: true });

  if (opt.still) {
    for (const s of opt.still.split(",")) {
      const t = Number(s);
      await page.evaluate((time) => window.renderFrame(time), t);
      const file = path.join(outDir, `still-${t.toFixed(2)}s.png`);
      await page.screenshot({ path: file });
      log(`still ${file}`);
    }
    return;
  }

  const fps = Number(opt.fps);
  const frames = Math.round(DURATION * fps);
  const out = path.resolve(opt.out);
  const ff = spawn(
    "ffmpeg",
    [
      "-y", "-hide_banner", "-loglevel", "error",
      "-f", "image2pipe", "-framerate", String(fps), "-c:v", "png", "-i", "-",
      // Silent stereo track: some upload forms reject videos without audio.
      "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
      ...videoCodec(),
      "-pix_fmt", "yuv420p", "-r", String(fps),
      "-c:a", "aac", "-b:a", "128k",
      "-t", String(DURATION), "-shortest", "-movflags", "+faststart",
      out,
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  ff.stdin.on("error", () => {});
  const done = new Promise((resolve, reject) => {
    ff.on("error", reject);
    ff.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with code ${code}`))));
  });

  log(`rendering ${frames} frames (${DURATION} s at ${fps} fps)`);
  const started = Date.now();
  for (let i = 0; i < frames; i++) {
    await page.evaluate((time) => window.renderFrame(time), i / fps);
    const buf = await page.screenshot({ type: "png" });
    if (!ff.stdin.write(buf)) await once(ff.stdin, "drain");
    if (i % (fps * 3) === 0) log(`  ${String(Math.round((i / frames) * 100)).padStart(3)}%  t=${(i / fps).toFixed(1)} s`);
  }
  ff.stdin.end();
  await done;
  const { size } = await fs.stat(out);
  log(`done in ${Math.round((Date.now() - started) / 1000)} s → ${out} (${(size / 1e6).toFixed(1)} MB)`);
}

/** Best H.264 encoder available: libx264, else OpenH264 (Fedora's ffmpeg-free), else MPEG-4. */
function videoCodec() {
  const list = spawnSync("ffmpeg", ["-hide_banner", "-encoders"], { encoding: "utf8" }).stdout ?? "";
  if (/\slibx264\s/.test(list)) return ["-c:v", "libx264", "-preset", "slow", "-crf", "17", "-profile:v", "high"];
  if (/\slibopenh264\s/.test(list)) return ["-c:v", "libopenh264", "-profile:v", "high", "-rc_mode", "bitrate", "-b:v", "14M"];
  return ["-c:v", "mpeg4", "-q:v", "2"];
}

/* ------------------------------------------------------------------------------------------ */
/* Stage                                                                                      */
/* ------------------------------------------------------------------------------------------ */

const CAPTIONS = [
  ["Crew station", "Pick your profile.", "Each crew member signs in with a PIN, even when the station is offline."],
  ["Overview", "What needs you today, first.", "Alerts, late questionnaires and readings to enter, right at the top."],
  ["Customize", "Your mission. Your dashboard.", "Drag, resize and add the widgets that matter to you."],
  ["Vitals", "Wearables, streaming live.", "Heart rate, SpO₂ and breathing, every minute, against your own usual range."],
  ["Sleep & mind", "Trends, before they become problems.", "Shorter nights are flagged early, with an experimental forecast. No diagnosis."],
  ["Environment", "Your body, in its habitat.", "Cabin air, CO₂ and your personal radiation dose, side by side."],
  ["Mission risks", "Mapped to NASA’s five hazards.", "Each Human Research Program risk is linked to what you measure."],
  ["Medical history", "Ready for the medical team.", "Exams, doctor notes, PDF reports and a full CSV export."],
];

const CHIPS = ["Wearables + habitat sensors", "Works offline", "Custom dashboard", "PDF & CSV export"];

function stageHtml(m) {
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const logo = (cls, id = "") => {
    const idAttr = id ? ` id="${id}"` : "";
    return m.logo ? `<img${idAttr} class="${cls}" src="${m.logo}" alt="">` : `<div${idAttr} class="${cls} wordmark">OrVitals<span>.</span></div>`;
  };
  const stack = (font, fallback) => (font ? `${font}, ${fallback}` : fallback);
  const frames = (name) => `<img data-shot="${name}" src="${m.shots[name].src}" style="width:${m.shots[name].w}px;height:${m.shots[name].h}px">`;
  const data = JSON.stringify({ ...m, captions: CAPTIONS.length }).replace(/</g, "\\u003c");

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>OrVitals video stage</title>
<link rel="stylesheet" href="fonts.css">
<style>
:root {
  --canvas: #0d0e12; --surface: #1a1b20; --line: #30333a; --line-subtle: #25272d;
  --fg: #f3f4f6; --fg-2: #b6bac2; --fg-3: #80858f; --accent: #4cc3e6;
  --sans: ${stack(m.fonts.sans, '"Geist", ui-sans-serif, system-ui, sans-serif')};
  --mono: ${stack(m.fonts.mono, '"Geist Mono", ui-monospace, monospace')};
}
* { box-sizing: border-box; }
html, body { margin: 0; width: ${STAGE.w}px; height: ${STAGE.h}px; overflow: hidden; background: var(--canvas); }
body { position: relative; font-family: var(--sans); color: var(--fg); -webkit-font-smoothing: antialiased; }
.abs { position: absolute; }
#glow { inset: 0; background: radial-gradient(ellipse 60% 55% at 50% -8%, rgb(76 195 230 / 0.14), transparent 70%); }
#dots { inset: -48px; background: radial-gradient(circle at 1px 1px, rgb(243 244 246 / 0.075) 1px, transparent 0) 0 0 / 24px 24px;
  -webkit-mask-image: radial-gradient(ellipse 85% 75% at 50% 30%, #000 35%, transparent 100%); }
#ecg { left: 0; top: 0; overflow: visible; }
#ecg path { fill: none; stroke: var(--accent); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; opacity: 0.55; }
#ecg circle { fill: var(--accent); }
.col { left: 0; right: 0; top: 0; bottom: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
.kicker { font-family: var(--mono); font-size: 15px; letter-spacing: 0.18em; text-transform: uppercase; color: var(--accent); }
#intro { gap: 30px; padding-bottom: 60px; }
.big-logo { width: 640px; }
.tagline { margin: 0; font-size: 42px; line-height: 1.22; font-weight: 500; letter-spacing: -0.015em; color: var(--fg-2); }
.tagline b { color: var(--fg); font-weight: 600; }
.wordmark { font-size: 120px; font-weight: 700; letter-spacing: -0.04em; }
.wordmark span { color: var(--accent); }
#brand { left: 96px; top: 125px; width: 156px; }
#brand.wordmark { font-size: 34px; }
#caps { left: 96px; top: 125px; width: 420px; height: 829px; }
.cap { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: center; gap: 24px; padding-bottom: 20px; }
.cap .k { display: flex; align-items: center; gap: 14px; font-family: var(--mono); font-size: 15px; letter-spacing: 0.18em; text-transform: uppercase; color: var(--fg-3); }
.cap .k b { color: var(--accent); font-weight: 500; }
.cap .k i { width: 28px; height: 1px; background: var(--line-strong, #464a53); }
.cap h2 { margin: 0; font-size: 58px; line-height: 1.06; font-weight: 600; letter-spacing: -0.03em; }
.cap p { margin: 0; font-size: 23px; line-height: 1.5; color: var(--fg-2); }
#label { left: 96px; top: 918px; font-family: var(--mono); font-size: 13px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--fg-3); }
#progress { left: 96px; top: 950px; display: flex; gap: 8px; }
#progress span { position: relative; width: 44px; height: 3px; border-radius: 2px; overflow: hidden; background: var(--line-subtle); }
#progress span i { position: absolute; inset: 0; background: var(--accent); transform-origin: 0 50%; transform: scaleX(0); }
#scene { left: 568px; top: 125px; width: 1256px; height: 829px; perspective: 2400px; perspective-origin: 50% 0%; }
#win { width: 100%; height: 100%; border-radius: 14px; overflow: hidden; background: #111216; transform-origin: 50% 100%;
  box-shadow: 0 0 0 1px var(--line), 0 60px 140px -30px rgb(0 0 0 / 0.85); }
.bar { position: relative; height: 44px; display: flex; align-items: center; padding: 0 18px; background: #16171b; border-bottom: 1px solid var(--line-subtle); }
.dots { display: flex; gap: 8px; }
.dots i { width: 11px; height: 11px; border-radius: 50%; background: #2b2d34; }
.url { position: absolute; left: 50%; top: 8px; transform: translateX(-50%); height: 28px; min-width: 440px; padding: 0 16px; display: flex; align-items: center; justify-content: center; gap: 8px;
  border: 1px solid var(--line-subtle); border-radius: 8px; background: #111216; font-family: var(--mono); font-size: 14px; color: var(--fg-3); }
.url svg { width: 13px; height: 13px; stroke: var(--fg-3); fill: none; stroke-width: 2; }
.url b { color: var(--fg); font-weight: 400; }
#screen { position: relative; width: 1256px; height: 785px; overflow: hidden; background: #111216; }
.layer { position: absolute; inset: 0; visibility: hidden; }
.layer img { position: absolute; left: 0; top: 0; transform-origin: 0 0; display: none; }
#cursor { left: 0; top: 0; width: 30px; height: 30px; transform-origin: 5px 3px; opacity: 0; filter: drop-shadow(0 2px 3px rgb(0 0 0 / 0.5)); }
#ripple { left: 0; top: 0; border-radius: 50%; border: 2px solid var(--accent); background: rgb(76 195 230 / 0.12); opacity: 0; }
#outro { gap: 28px; padding-bottom: 40px; }
.chips { display: flex; gap: 12px; margin-top: 18px; }
.chip { display: flex; align-items: center; gap: 12px; height: 46px; padding: 0 20px; border: 1px solid var(--line); border-radius: 6px; background: rgb(26 27 32 / 0.8);
  font-family: var(--mono); font-size: 15px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--fg-2); }
.chip i { width: 7px; height: 7px; background: var(--accent); }
.foot { margin-top: 14px; font-size: 17px; color: var(--fg-3); }
</style></head>
<body>
<div id="glow" class="abs"></div>
<div id="dots" class="abs"></div>
<svg id="ecg" class="abs" width="${STAGE.w}" height="${STAGE.h}"><path d="M-10 880 H830 l18 -10 l18 10 h24 l14 -66 l18 124 l14 -58 h30 l22 -16 l22 16 H1930"/><circle r="4.5"/></svg>

<div id="intro" class="abs col">
  <div class="kicker">NASA Space Apps Challenge</div>
  ${logo("big-logo")}
  <p class="tagline"><b>Crew health.</b><br>With the whole mission in mind.</p>
</div>

${logo("abs", "brand")}
<div id="caps" class="abs">
${CAPTIONS.map(([k, h, p], i) => `  <div class="cap"><div class="k"><b>${String(i + 1).padStart(2, "0")}</b><i></i>${esc(k)}</div><h2>${esc(h)}</h2><p>${esc(p)}</p></div>`).join("\n")}
</div>
<div id="label" class="abs">${esc(m.crew)} · Artemis-5 demo · synthetic data</div>
<div id="progress" class="abs">${CAPTIONS.map(() => "<span><i></i></span>").join("")}</div>

<div id="scene" class="abs">
  <div id="win">
    <div class="bar">
      <div class="dots"><i></i><i></i><i></i></div>
      <div class="url"><svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg><span>orvitals.local<b id="path">/</b></span></div>
    </div>
    <div id="screen">
      <div class="layer" data-seg="crew">${frames("crew")}</div>
      <div class="layer" data-seg="signin">${[0, 1, 2, 3, 4, 5, 6].map((i) => frames(`signin-${i}`)).join("")}</div>
      ${["dashboard", "customize", "vitals", "sleep", "environment", "risks", "history"].map((s) => `<div class="layer" data-seg="${s}">${frames(s)}</div>`).join("\n      ")}
      <div id="ripple" class="abs"></div>
      <svg id="cursor" class="abs" viewBox="0 0 24 24"><path d="M4 2.5v17.2l4.6-4.4 3 6.9 3-1.3-3-6.8h6.4z" fill="#fff" stroke="#0b0c0f" stroke-width="1.4" stroke-linejoin="round"/></svg>
    </div>
  </div>
</div>

<div id="outro" class="abs col">
  ${logo("big-logo")}
  <p class="tagline"><b>Crew health.</b> With the whole mission in mind.</p>
  <div class="chips">${CHIPS.map((c) => `<div class="chip"><i></i>${esc(c)}</div>`).join("")}</div>
  <div class="foot">NASA Space Apps Challenge · Hackathon prototype · Synthetic mission data</div>
</div>
<script>(${stageMain.toString()})(${data});</script>
</body></html>`;
}

/**
 * Runs in the stage page. Exposes `renderFrame(t)` (t in seconds), which sets every element from
 * the timeline below, so any frame can be rendered in any order.
 */
function stageMain(M) {
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const VW = M.vw;
  const VH = M.vh;
  const SCREEN_W = 1256;
  const FADE = 0.35;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const prog = (t, a, b) => clamp((t - a) / (b - a));
  const lerp = (a, b, p) => a + (b - a) * p;
  const ease = {
    out: (p) => 1 - (1 - p) ** 3,
    in: (p) => p ** 3,
    inOut: (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2),
  };

  /* Where things are in the captured screens (page px), with defaults for a missing anchor. */
  const anchor = (shot, key) => M.shots[shot]?.anchors?.[key] ?? null;
  const mid = (b, x, y) => (b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : { x, y });
  const topOf = (shot, key, y) => anchor(shot, key)?.y ?? y;
  const FULL = { x: 0, y: 0, w: VW };
  const MAIN = (y) => ({ x: 272, y, w: 1160 }); // content column, sidebar out of frame
  const card = mid(anchor("signin-0", "card"), 720, 461);
  const SIGNIN = { x: card.x - 520, y: card.y - 325, w: 1040 };
  const TODO = { x: 232, y: topOf("dashboard", "todo", 122) - 34, w: 960 };
  const vitalsChart = topOf("vitals", "chart", 603);
  const sleepBanner = topOf("sleep", "banner", 290);
  const sleepChart = topOf("sleep", "chart", 668);
  const radiation = topOf("environment", "radiation", 436);
  const hazards = topOf("risks", "hazards", 250);

  /* Screens shown in the window. Times in seconds; each one fades in over the previous. After
     Vitals, pages open on the same content framing so a page change reads as navigation. */
  const typed = (i) => (i === 0 ? 0 : 4.55 + (i - 1) * 0.11);
  const SEGS = [
    { id: "crew", path: "/", from: 2.2, to: 4.2, cams: [[0, FULL]] },
    { id: "signin", path: `/sign-in/${M.crew}`, from: 4.2, to: 6.0, cams: [[4.3, FULL], [5.4, SIGNIN]], frames: [0, 1, 2, 3, 4, 5, 6].map(typed) },
    { id: "dashboard", path: "/dashboard", from: 6.0, to: 8.8, cams: [[6.1, FULL], [7.0, TODO], [7.75, TODO], [8.45, FULL]] },
    { id: "customize", path: "/dashboard", from: 8.8, to: 11.4, cams: [[8.9, FULL], [11.4, { x: 280, y: 0, w: 1160 }]] },
    { id: "vitals", path: "/vitals", from: 11.4, to: 14.4, cams: [[11.5, FULL], [12.5, MAIN(132)], [12.9, MAIN(132)], [14.3, MAIN(vitalsChart - 50)]] },
    { id: "sleep", path: "/sleep", from: 14.4, to: 17.6, cams: [[14.5, MAIN(10)], [15.5, MAIN(sleepBanner - 140)], [16.0, MAIN(sleepBanner - 140)], [17.5, MAIN(sleepChart - 60)]] },
    { id: "environment", path: "/environment", from: 17.6, to: 20.4, cams: [[17.7, MAIN(10)], [18.8, MAIN(radiation - 200)], [20.4, MAIN(radiation - 160)]] },
    { id: "risks", path: "/risks", from: 20.4, to: 23.0, cams: [[20.5, MAIN(10)], [21.6, MAIN(hazards - 30)], [23.0, MAIN(hazards + 30)]] },
    { id: "history", path: "/history", from: 23.0, to: 26.3, cams: [[23.1, MAIN(10)], [25.8, { x: 292, y: 22, w: 1100 }]] },
  ];
  /* Chapters: caption + progress segment. */
  const CHAPTERS = [[2.85, 6.0], [6.0, 8.8], [8.8, 11.4], [11.4, 14.4], [14.4, 17.6], [17.6, 20.4], [20.4, 23.0], [23.0, 25.75]];
  /* Cursor moves in page px of the segment's screen; clicks at the given times. */
  const pick = mid(anchor("crew", "pick"), 190, 497);
  const submit = mid(anchor("signin-6", "submit"), 720, 577);
  const customize = mid(anchor("dashboard", "customize"), 1343, 60);
  const CURSORS = [
    { seg: "crew", show: [3.0, 4.2], path: [[3.0, { x: pick.x + 560, y: pick.y + 300 }], [3.75, pick]], clicks: [3.88] },
    { seg: "signin", show: [5.2, 6.0], path: [[5.2, { x: submit.x + 260, y: submit.y + 150 }], [5.6, submit]], clicks: [5.72] },
    { seg: "dashboard", show: [7.75, 8.8], path: [[7.75, { x: 1060, y: 520 }], [8.42, customize]], clicks: [8.55] },
  ];

  for (const s of SEGS) {
    s.el = $(`.layer[data-seg="${s.id}"]`);
    s.imgs = $$("img", s.el);
    s.shot = M.shots[s.imgs[0].dataset.shot];
  }
  const segById = Object.fromEntries(SEGS.map((s) => [s.id, s]));
  const el = {
    dots: $("#dots"), ecg: $("#ecg"), ecgPath: $("#ecg path"), ecgHead: $("#ecg circle"),
    intro: $$("#intro > *"), outro: $$("#outro > .big-logo, #outro > .tagline, #outro > .foot"), chips: $$(".chip"),
    brand: $("#brand"),
    caps: $$(".cap").map((c) => ({ root: c, parts: [...c.children] })), bars: $$("#progress i"),
    label: $("#label"), progress: $("#progress"), scene: $("#scene"), win: $("#win"), path: $("#path"),
    cursor: $("#cursor"), ripple: $("#ripple"),
  };
  const ecgLen = el.ecgPath.getTotalLength();
  el.ecgPath.style.strokeDasharray = `${ecgLen}`;

  function show(node, opacity, transform = "") {
    node.style.opacity = opacity;
    node.style.visibility = opacity > 0.002 ? "visible" : "hidden";
    node.style.transform = transform;
  }
  /** Fade + rise in from `start`, and out (with `outP` 0→1) towards `outDy`. */
  function appear(node, t, start, outP = 0, { dur = 0.6, dy = 24, outDy = -24, scale = 0 } = {}) {
    const p = ease.out(prog(t, start, start + dur));
    show(node, p * (1 - outP), `translateY(${(1 - p) * dy + outP * outDy}px) scale(${1 - (1 - p) * scale})`);
  }
  function camAt(seg, t) {
    const k = seg.cams;
    let c = k[k.length - 1][1];
    if (t <= k[0][0]) c = k[0][1];
    else {
      for (let i = 0; i < k.length - 1; i++) {
        if (t >= k[i][0] && t <= k[i + 1][0]) {
          const p = ease.inOut(prog(t, k[i][0], k[i + 1][0]));
          c = { x: lerp(k[i][1].x, k[i + 1][1].x, p), y: lerp(k[i][1].y, k[i + 1][1].y, p), w: lerp(k[i][1].w, k[i + 1][1].w, p) };
          break;
        }
      }
    }
    const w = Math.min(c.w, seg.shot.w);
    const h = (w * VH) / VW;
    return { x: clamp(c.x, 0, Math.max(0, seg.shot.w - w)), y: clamp(c.y, 0, Math.max(0, seg.shot.h - h)), w };
  }
  function pathAt(points, t) {
    if (t <= points[0][0]) return points[0][1];
    for (let i = 0; i < points.length - 1; i++) {
      const [ta, a] = points[i];
      const [tb, b] = points[i + 1];
      if (t <= tb) {
        const p = ease.inOut(prog(t, ta, tb));
        return { x: lerp(a.x, b.x, p), y: lerp(a.y, b.y, p) };
      }
    }
    return points[points.length - 1][1];
  }

  function renderFrame(t) {
    // Backdrop: the dot grid drifts slowly.
    el.dots.style.transform = `translate(${-((t * 7) % 24)}px, ${-((t * 3.5) % 24)}px)`;

    // Pulse line: drawn under the intro, then again under the outro.
    const inOutro = t > 20;
    const draw = ease.inOut(inOutro ? prog(t, 26.25, 27.7) : prog(t, 0.05, 1.6));
    el.ecg.style.opacity = inOutro ? prog(t, 26.1, 26.4) : 1 - prog(t, 1.95, 2.4);
    el.ecgPath.style.strokeDashoffset = `${ecgLen * (1 - draw)}`;
    const head = el.ecgPath.getPointAtLength(ecgLen * draw);
    el.ecgHead.setAttribute("cx", head.x);
    el.ecgHead.setAttribute("cy", head.y);
    el.ecgHead.style.opacity = draw > 0 && draw < 1 ? 1 : 0;

    // Intro title.
    const introOut = ease.inOut(prog(t, 1.95, 2.45));
    appear(el.intro[0], t, 0.1, introOut, { dur: 0.6, dy: 14, outDy: -50 });
    appear(el.intro[1], t, 0.2, introOut, { dur: 0.8, dy: 18, outDy: -50, scale: 0.03 });
    appear(el.intro[2], t, 0.55, introOut, { dur: 0.7, dy: 18, outDy: -50 });

    // Browser window: rises in, settles, then steps back for the outro.
    const winIn = ease.out(prog(t, 2.1, 3.05));
    const winOut = ease.inOut(prog(t, 25.7, 26.3));
    show(el.scene, Math.min(prog(t, 2.1, 2.4), 1 - winOut));
    el.win.style.transform = `translateY(${(1 - winIn) * 560 + winOut * 24}px) rotateX(${(1 - winIn) * 14}deg) scale(${1 - winOut * 0.05})`;

    // Screens and camera.
    let active = SEGS[0];
    for (const s of SEGS) {
      const visible = t >= s.from && t <= s.to + FADE;
      s.el.style.visibility = visible ? "visible" : "hidden";
      if (t >= s.from) active = s;
      if (!visible) continue;
      s.el.style.opacity = s === SEGS[0] ? 1 : ease.inOut(prog(t, s.from, s.from + FADE));
      let frame = 0;
      if (s.frames) s.frames.forEach((at, i) => { if (t >= at) frame = i; });
      const cam = camAt(s, t);
      const sc = SCREEN_W / cam.w;
      s.imgs.forEach((img, i) => {
        img.style.display = i === frame ? "block" : "none";
        if (i === frame) img.style.transform = `translate(${-cam.x * sc}px, ${-cam.y * sc}px) scale(${sc})`;
      });
    }
    el.path.textContent = active.path;

    // Cursor and click ripple.
    let cursorOn = false;
    let rippleOn = false;
    for (const c of CURSORS) {
      if (t < c.show[0] || t > c.show[1]) continue;
      const seg = segById[c.seg];
      const cam = camAt(seg, t);
      const sc = SCREEN_W / cam.w;
      const pos = pathAt(c.path, t);
      const x = (pos.x - cam.x) * sc;
      const y = (pos.y - cam.y) * sc;
      let press = 1;
      for (const k of c.clicks) {
        press = Math.min(press, 1 - 0.16 * Math.sin(Math.PI * prog(t, k - 0.06, k + 0.14)));
        if (t >= k && t <= k + 0.5) {
          const p = ease.out(prog(t, k, k + 0.5));
          const d = 14 + 56 * p;
          el.ripple.style.width = `${d}px`;
          el.ripple.style.height = `${d}px`;
          show(el.ripple, 0.9 * (1 - p), `translate(${x - d / 2}px, ${y - d / 2}px)`);
          rippleOn = true;
        }
      }
      const o = prog(t, c.show[0], c.show[0] + 0.15) * (1 - prog(t, c.show[1] - 0.12, c.show[1]));
      show(el.cursor, o, `translate(${x - 5}px, ${y - 3}px) scale(${press})`);
      cursorOn = true;
    }
    if (!cursorOn) show(el.cursor, 0);
    if (!rippleOn) show(el.ripple, 0);

    // Captions, brand, progress.
    const chrome = prog(t, 2.5, 2.9) * (1 - winOut);
    show(el.brand, chrome);
    show(el.label, chrome);
    show(el.progress, chrome);
    CHAPTERS.forEach(([a, b], i) => {
      const cap = el.caps[i];
      el.bars[i].style.transform = `scaleX(${prog(t, a, b)})`;
      if (t < a || t > b) return show(cap.root, 0);
      show(cap.root, 1);
      const out = ease.in(prog(t, b - 0.3, b));
      cap.parts.forEach((part, j) => appear(part, t, a + j * 0.08, out, { dur: 0.55, dy: 22 + j * 4, outDy: -16 }));
    });

    // Outro.
    const o = 26.1;
    appear(el.outro[0], t, o, 0, { dur: 0.75, dy: 20, scale: 0.03 });
    appear(el.outro[1], t, o + 0.25, 0, { dur: 0.6, dy: 18 });
    el.chips.forEach((chip, i) => appear(chip, t, o + 0.55 + i * 0.1, 0, { dur: 0.5, dy: 16 }));
    appear(el.outro[2], t, o + 1.1, 0, { dur: 0.6, dy: 10 });
  }

  window.renderFrame = renderFrame;
  window.stageReady = Promise.all([document.fonts.ready, ...[...document.images].map((img) => img.decode().catch(() => {}))]).then(() => {
    renderFrame(0);
    return true;
  });
}
