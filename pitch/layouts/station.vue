<script setup lang="ts">
// Layout of presentation.md (live presentation + demo). Uses the app's own tokens and fonts so
// the slides and the live app look like one product. Every rule is scoped under `.station`.
import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import { useSlideContext } from '@slidev/client'
import { computed } from 'vue'

const props = defineProps<{ chapter?: string }>()
const { $page, $nav } = useSlideContext()
const chapter = computed(() => {
  const m = props.chapter?.match(/^(\S+)\s*·\s*(.+)$/)
  return m ? { num: m[1], label: m[2] } : null
})
const pad = (n: number) => String(n).padStart(2, '0')
</script>

<template>
  <div class="slidev-layout station">
    <div class="station-backdrop" aria-hidden="true" />
    <header v-if="chapter" class="station-chapter"><b>{{ chapter.num }}</b><i />{{ chapter.label }}</header>
    <div class="station-body"><slot /></div>
    <footer class="station-footer">
      <img src="/branding/orvitals-logo-dark.png" alt="OrVitals">
      <span>NASA Space Apps Challenge 2026</span>
      <div class="station-progress"><i :style="{ width: `${($page / $nav.total) * 100}%` }" /></div>
      <span>{{ pad($page) }} / {{ pad($nav.total) }}</span>
    </footer>
  </div>
</template>

<style>
.slidev-layout.station {
  --canvas: #111216; --surface: #1a1b20; --surface-2: #212329; --surface-3: #2b2d34;
  --line-subtle: #25272d; --line: #30333a; --line-strong: #464a53;
  --fg: #f3f4f6; --fg-2: #b6bac2; --fg-3: #80858f;
  --accent: #4cc3e6; --violet: #9d90ff; --nominal: #4cc38a; --caution: #f2b33d; --critical: #f0616d;
  --sans: 'Geist Variable', ui-sans-serif, system-ui, sans-serif;
  --mono: 'Geist Mono Variable', ui-monospace, monospace;
  position: relative; height: 100%; overflow: hidden; padding: 96px 72px 84px;
  background: var(--canvas); color: var(--fg); font-family: var(--sans); -webkit-font-smoothing: antialiased;
}
.station-backdrop {
  position: absolute; inset: 0; pointer-events: none;
  background:
    radial-gradient(ellipse 60% 60% at 50% -12%, rgb(76 195 230 / 0.13), transparent 70%),
    radial-gradient(circle at 1px 1px, rgb(243 244 246 / 0.06) 1px, transparent 0) 0 0 / 24px 24px;
  -webkit-mask-image: linear-gradient(#000 35%, transparent 95%); mask-image: linear-gradient(#000 35%, transparent 95%);
}
.station-body { position: relative; z-index: 2; height: 100%; display: flex; flex-direction: column; }
.station-chapter {
  position: absolute; z-index: 1; top: 44px; left: 72px; display: flex; align-items: center; gap: 12px;
  font: 500 12px/1 var(--mono); letter-spacing: 0.18em; text-transform: uppercase; color: var(--fg-3);
}
.station-chapter b { color: var(--accent); font-weight: 500; }
.station-chapter i { width: 24px; height: 1px; background: var(--line-strong); }
.station-footer {
  position: absolute; z-index: 1; left: 72px; right: 72px; bottom: 28px; display: flex; align-items: center; gap: 18px;
  font: 11px/1 var(--mono); letter-spacing: 0.1em; text-transform: uppercase; color: var(--fg-3);
}
.station-footer img { height: 17px; width: auto; }
.station-progress { flex: 1; height: 2px; border-radius: 2px; overflow: hidden; background: var(--line-subtle); }
.station-progress i { display: block; height: 100%; background: var(--accent); transition: width 0.85s var(--ease); }

/* Type */
.slidev-layout.station h1 {
  margin: 0 0 16px; max-width: 1040px; font-size: 46px; line-height: 1.08; font-weight: 600; letter-spacing: -0.03em; color: var(--fg);
}
.slidev-layout.station h1 + p { margin: 0; opacity: 1; }
.station p { margin: 0; }
.station .accent { color: var(--accent); }
.station .ov-dim { color: var(--fg-3); }
.station .ov-lead { max-width: 860px; font-size: 20px; line-height: 1.5; color: var(--fg-2); }
.station .ov-small { font-size: 15px; line-height: 1.5; color: var(--fg-3); }
.station .ov-kicker { font: 500 13px/1.4 var(--mono); letter-spacing: 0.18em; text-transform: uppercase; color: var(--accent); }
.station .ov-label { font: 500 11px/1.4 var(--mono); letter-spacing: 0.14em; text-transform: uppercase; color: var(--fg-3); }
.station .ov-chip {
  display: inline-flex; align-items: center; gap: 8px; height: 30px; padding: 0 12px; border: 1px solid var(--line); border-radius: 6px;
  background: var(--surface); font-size: 14px; color: var(--fg-2); white-space: nowrap;
}
.station .ov-chip::before { content: ''; width: 6px; height: 6px; background: var(--accent); }

/* 1 · Cover */
.station .ov-cover { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 22px; text-align: center; padding-bottom: 70px; }
.station .ov-cover-logo { width: 520px; height: auto; }
.station .ov-cover-line { font-size: 34px; line-height: 1.2; font-weight: 500; letter-spacing: -0.015em; color: var(--fg-2); }
.station .ov-cover-line strong { color: var(--fg); font-weight: 600; }
.station .ov-cover .ov-lead { max-width: 720px; font-size: 19px; }

/* 2 · Distance track */
.station .ov-track { position: relative; display: grid; grid-template-columns: repeat(4, 1fr); margin-top: 34px; }
.station .ov-track::before {
  content: ''; position: absolute; top: 7px; left: 7px; right: calc(25% - 7px); height: 2px;
  background: linear-gradient(90deg, var(--nominal), var(--fg-3) 30%, var(--accent) 62%, var(--caution));
}
.station .ov-stop { position: relative; display: flex; flex-direction: column; gap: 4px; padding-right: 20px; }
.station .ov-stop > i { width: 16px; height: 16px; margin-bottom: 14px; border-radius: 50%; border: 2px solid var(--canvas); background: var(--fg-3); box-shadow: 0 0 0 1px var(--fg-3); }
.station .ov-stop.earth > i { background: var(--nominal); box-shadow: 0 0 0 1px var(--nominal); }
.station .ov-stop.moon > i { background: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
.station .ov-stop.mars > i { background: var(--caution); box-shadow: 0 0 0 1px var(--caution); }
.station .ov-stop strong { font-size: 19px; font-weight: 600; }
.station .ov-stop > span { font-size: 14px; color: var(--fg-3); }
.station .ov-stop dl { display: grid; grid-template-columns: auto 1fr; gap: 4px 14px; margin: 12px 0 0; font-size: 15px; }
.station .ov-stop dt { font: 500 11px/20px var(--mono); letter-spacing: 0.12em; text-transform: uppercase; color: var(--fg-3); }
.station .ov-stop dd { margin: 0; color: var(--fg); font-variant-numeric: tabular-nums; }
.station .ov-stop.mars dd { color: var(--caution); }
.station .ov-quote {
  margin: 34px 0 0; padding: 4px 0 4px 20px; border-left: 2px solid var(--accent); font-size: 19px; line-height: 1.5; color: var(--fg); max-width: 960px;
}
.station .ov-quote cite { display: block; margin-top: 8px; font: normal 500 11px/1.4 var(--mono); letter-spacing: 0.14em; text-transform: uppercase; color: var(--fg-3); }

/* 3 · Hazards */
.station .ov-hazards { display: grid; grid-template-columns: repeat(5, 1fr); margin-top: 30px; border: 1px solid var(--line-subtle); border-radius: 10px; background: var(--surface); }
.station .ov-hazards > .reveal + .reveal { border-left: 1px solid var(--line-subtle); }
.station .ov-hazard { height: 100%; padding: 20px 18px 22px; display: flex; flex-direction: column; gap: 10px; }
.station .ov-letter {
  width: 30px; height: 30px; display: grid; place-items: center; border: 1px solid var(--line-strong); border-radius: 5px;
  font: 500 14px/1 var(--mono); color: var(--accent);
}
.station .ov-hazard strong { font-size: 18px; line-height: 1.25; font-weight: 600; }
.station .ov-hazard p { font-size: 14.5px; line-height: 1.5; color: var(--fg-2); }
.station .ov-outcomes { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 26px; }
.station .ov-outcomes .ov-label { margin-right: 6px; }
.station .ov-outcomes .ov-chip::before { background: var(--caution); }

/* 4 · Sources and loop */
.station .ov-sources { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-top: 26px; }
.station .ov-source { height: 100%; padding: 20px; border: 1px solid var(--line-subtle); border-radius: 10px; background: var(--surface); }
.station .ov-source-head { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
.station .ov-source-head svg { font-size: 26px; color: var(--accent); }
.station .ov-source-head strong { display: block; font-size: 19px; font-weight: 600; }
.station .ov-source-head span { font-size: 13.5px; color: var(--fg-3); }
.station .ov-chips { display: flex; flex-wrap: wrap; gap: 7px; }
.station .ov-chips .ov-chip { height: 27px; font-size: 13px; padding: 0 10px; background: var(--surface-2); }
.station .ov-chips .ov-chip::before { display: none; }
.station .ov-loop { display: flex; align-items: center; gap: 12px; margin-top: 24px; }
.station .ov-step { display: flex; align-items: baseline; gap: 10px; font-size: 17px; color: var(--fg); white-space: nowrap; }
.station .ov-step b { font: 500 12px/1 var(--mono); color: var(--accent); }
.station .ov-loop .ov-arrow { flex: 1; height: 1px; min-width: 18px; background: var(--line-strong); }
.station .ov-principle { margin-top: 18px; font-size: 15px; color: var(--fg-3); }

/* 5 · Demo */
.station .ov-demo-grid { display: grid; grid-template-columns: 1.05fr 1fr; gap: 56px; align-items: center; flex: 1; padding-bottom: 8px; }
.station .ov-demo-grid .ov-lead { margin-top: 4px; font-size: 19px; }
.station .ov-demo-grid .ov-small { margin-top: 14px; }
.station .ov-route { margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--line-subtle); }
.station .ov-route li { display: grid; grid-template-columns: 34px 1fr; align-items: baseline; padding: 11px 0; border-bottom: 1px solid var(--line-subtle); }
.station .ov-route b { font: 500 12px/1 var(--mono); color: var(--accent); }
.station .ov-route strong { font-size: 17px; font-weight: 600; }
.station .ov-route span { margin-left: 8px; font-size: 15px; color: var(--fg-3); }
.station .ov-demo-actions { display: flex; gap: 12px; margin-top: 28px; }
.station .ov-btn {
  display: inline-flex; align-items: center; gap: 10px; height: 44px; padding: 0 18px; border: 1px solid var(--line); border-radius: 8px;
  background: var(--surface); color: var(--fg); font: 500 15px/1 var(--sans); cursor: pointer; text-decoration: none;
}
.station .ov-btn:hover { border-color: var(--line-strong); background: var(--surface-2); }
.station .ov-btn.primary { border-color: var(--accent); background: var(--accent); color: #06141a; }
.station .ov-btn.primary:hover { background: #6fd0ec; }
.station .ov-backup { position: fixed; z-index: 30; inset: 0; display: grid; place-items: center; background: rgb(0 0 0 / 0.86); }
.station .ov-backup video { width: 100%; height: 100%; object-fit: contain; background: #000; }
.station .ov-backup .ov-btn { position: absolute; top: 18px; right: 18px; height: 36px; }
.station .ov-backup p { max-width: 640px; font-size: 18px; line-height: 1.5; color: var(--fg-2); text-align: center; }
.station .ov-backup code { font-family: var(--mono); color: var(--fg); }

/* 6 · Challenge fit */
.station .ov-fit { width: 100%; margin-top: 22px; border-collapse: collapse; }
.station .ov-fit th { padding: 0 0 10px; text-align: left; font: 500 11px/1.4 var(--mono); letter-spacing: 0.14em; text-transform: uppercase; color: var(--fg-3); border-bottom: 1px solid var(--line); }
.station .ov-fit td { padding: 11px 16px 11px 0; vertical-align: top; border-bottom: 1px solid var(--line-subtle); font-size: 16px; line-height: 1.45; }
.station .ov-fit td:first-child { width: 34%; color: var(--fg-2); }
.station .ov-fit td:first-child::before { content: ''; display: inline-block; width: 8px; height: 8px; margin-right: 12px; background: var(--nominal); vertical-align: 1px; }

/* 7 · Pipeline */
.station .ov-pipe { display: grid; grid-template-columns: 1fr 26px 1fr 26px 1fr 26px 1fr; align-items: stretch; margin-top: 28px; }
.station .ov-node { height: 100%; padding: 16px 16px 18px; border: 1px solid var(--line-subtle); border-top: 2px solid var(--accent); border-radius: 8px; background: var(--surface); }
.station .ov-node b { font: 500 11px/1 var(--mono); color: var(--accent); }
.station .ov-node strong { display: block; margin: 12px 0 8px; font-size: 18px; font-weight: 600; }
.station .ov-node p { font-size: 14px; line-height: 1.5; color: var(--fg-2); }
.station .ov-pipe .ov-arrow { height: 100%; display: grid; place-items: center; color: var(--fg-3); font-size: 18px; }
.station .ov-callouts { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 20px; }
.station .ov-callout { display: flex; gap: 14px; padding: 16px 18px; border: 1px solid var(--line-subtle); border-radius: 8px; }
.station .ov-callout svg { flex: none; font-size: 24px; color: var(--accent); }
.station .ov-callout strong { display: block; margin-bottom: 4px; font-size: 16px; font-weight: 600; }
.station .ov-callout p { font-size: 14.5px; line-height: 1.5; color: var(--fg-2); }

/* 8 · Closing */
.station .ov-close-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 48px; margin-top: 22px; }
.station .ov-list { margin: 12px 0 0; padding: 0; list-style: none; }
.station .ov-list li { position: relative; padding: 7px 0 7px 20px; font-size: 16.5px; line-height: 1.45; color: var(--fg); }
.station .ov-list li::before { content: ''; position: absolute; left: 0; top: 15px; width: 7px; height: 7px; background: var(--nominal); }
.station .ov-list.next li::before { background: var(--accent); }
.station .ov-push { margin-top: auto; }
.station .ov-lockup { display: flex; align-items: center; gap: 28px; padding-top: 18px; border-top: 1px solid var(--line-subtle); }
.station .ov-lockup img { height: 44px; width: auto; }
.station .ov-lockup strong { font-size: 24px; font-weight: 600; }
.station .ov-lockup span { margin-left: auto; font: 500 11px/1.5 var(--mono); letter-spacing: 0.12em; text-transform: uppercase; color: var(--fg-3); text-align: right; }

/* 9 · Backup slide */
.station .ov-video { flex: 1; min-height: 0; margin-top: 8px; border: 1px solid var(--line); border-radius: 10px; overflow: hidden; background: #000; }
.station .ov-video video { display: block; width: 100%; height: 100%; object-fit: contain; }
</style>
