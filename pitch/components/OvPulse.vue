<script setup lang="ts">
// Heartbeat line drawn across the slide, replayed on each visit (same timing helper as Reveal).
import { useEntrance } from '../composables/useEntrance'
withDefaults(defineProps<{ top?: number; delay?: number }>(), { top: 470, delay: 0.3 })
const { armed } = useEntrance()
</script>

<template>
  <svg class="ov-pulse" :class="{ armed }" viewBox="0 0 1280 120" :style="{ top: `${top}px`, '--delay': `${delay}s` }" aria-hidden="true">
    <path pathLength="1" d="M-80 80 H560 l12 -7 l12 7 h16 l10 -46 l13 86 l10 -40 h20 l15 -11 l15 11 H1360" />
  </svg>
</template>

<style>
.ov-pulse { position: absolute; left: -72px; width: 1280px; height: 120px; overflow: visible; pointer-events: none; z-index: 0; }
.ov-pulse path {
  fill: none; stroke: #4cc3e6; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; opacity: 0.5;
  stroke-dasharray: 1; stroke-dashoffset: 0; transition: stroke-dashoffset 1.8s cubic-bezier(0.65, 0, 0.35, 1) var(--delay);
}
.ov-pulse.armed path { stroke-dashoffset: 1; transition: none; }
@media (prefers-reduced-motion: reduce) { .ov-pulse path { transition: none; } }
</style>
