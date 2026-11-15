<script setup lang="ts">
import { ref } from 'vue'
const habitat = ref(false)
</script>
<template>
<div class="console">
<div class="console-top"><span>OrVitals</span><span>Artemis V / AV-01</span></div>
<div class="console-tabs"><button :aria-pressed="!habitat" @click="habitat = false">My health</button><button :aria-pressed="habitat" @click="habitat = true">Habitat</button></div>
<div class="console-body">
<p class="console-greeting">{{ habitat ? 'Your surroundings' : 'Your daily overview' }}</p>
<div class="readings"><div><span>{{ habitat ? 'Cabin temperature' : 'Heart rate' }}</span><strong>{{ habitat ? '22.4' : '68' }}<small>{{ habitat ? '°C' : 'bpm' }}</small></strong></div><div><span>{{ habitat ? 'Relative humidity' : 'Oxygen saturation' }}</span><strong>{{ habitat ? '45' : '98' }}<small>%</small></strong></div></div>
<div class="trace-label">{{ habitat ? 'Habitat sensor trace' : 'Heart rate trend' }}<span>Illustrative</span></div>
<svg viewBox="0 0 420 100" role="img" :aria-label="habitat ? 'Illustrative stable cabin trace' : 'Illustrative heart rate trace'"><path d="M0 25H420M0 60H420M0 95H420" stroke="#30475e" fill="none"/><path :d="habitat ? 'M0 64L30 60L60 61L90 56L120 59L150 52L180 54L210 49L240 52L270 47L300 45L330 48L360 43L390 47L420 44' : 'M0 63L30 58L60 67L90 34L120 53L150 45L180 62L210 52L240 66L270 45L300 50L330 29L360 51L390 44L420 48'" fill="none" stroke="#85d2e5" stroke-width="3"/></svg>
<div class="console-task">{{ habitat ? 'Review air quality and module availability' : 'Next action: complete your wellbeing check' }}</div>
</div>
<div class="console-caption">Interactive illustration of implemented screens · Synthetic values</div>
</div>
</template>
