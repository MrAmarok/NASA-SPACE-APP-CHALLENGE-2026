<script setup lang="ts">
import fixture from '../../ml/artifacts/oxygen_pressure/fixture.json'
const x = (i: number) => 45 + i / 69 * 435
const y = (v: number) => 260 - (v - 90) / 2.5 * 200
const path = (values: number[], offset = 0) => values.map((v, i) => `${i ? 'L' : 'M'}${x(i + offset)},${y(v)}`).join(' ')
</script>
<template>
<div class="forecast-panel">
<div class="console-top"><span>Oxygen pressure</span><span>ONNX fixture</span></div>
<svg viewBox="0 0 510 325" role="img" aria-label="Synthetic oxygen-pressure fixture: sixty historical readings decline from about 92 to 90.9, ten forecasts decline to about 90.4">
<rect :x="x(59)" y="40" :width="480 - x(59)" height="220" fill="#75cbe0" fill-opacity=".07" />
<g v-for="v in [90,91,92]" :key="v"><line x1="45" x2="480" :y1="y(v)" :y2="y(v)" stroke="#30475e"/><text x="12" :y="y(v)+5">{{ v }}</text></g>
<line :x1="x(59)" :x2="x(59)" y1="40" y2="260" stroke="#86a0b8" stroke-dasharray="4 6" />
<path :d="path(fixture.history)" fill="none" stroke="#e5f2f8" stroke-width="3" />
<path :d="path([fixture.history[59], ...fixture.forecast],59)" fill="none" stroke="#85d2e5" stroke-width="3" stroke-dasharray="5 4" />
<text x="45" y="292">60 past readings</text><text x="388" y="292">10 ahead</text>
</svg>
<div class="plot-legend"><span>━━━━ Observed</span><span>┄┄ Forecast</span></div>
<p class="console-caption">Bundled synthetic fixture · measurement index on horizontal axis</p>
</div>
</template>
