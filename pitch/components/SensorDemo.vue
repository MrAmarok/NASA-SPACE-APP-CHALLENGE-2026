<script setup lang="ts">
import { ref } from 'vue'
const offline = ref(false)
</script>
<template>
<div class="console sensor-demo" :class="{ offline }">
<div class="console-top"><span>Habitat sensor</span><span>Illustrated scenario</span></div>
<div class="console-body">
<div class="sensor-state" role="status"><i />{{ offline ? 'Offline · no new packets' : 'Online · receiving packets' }}</div>
<div class="sensor-value">22.4 <span>°C</span></div>
<p class="reading-age">{{ offline ? 'Last known value · connection lost' : 'Illustrative cabin temperature' }}</p>
<div class="packet-track"><i v-for="n in 18" :key="n" :class="{ missing: offline && n > 10 }" /></div>
<p class="sensor-explanation">{{ offline ? 'Keep the last reading. Show the loss of connection.' : 'Measurements arrive. Device availability is visible.' }}</p>
<button class="action" @click="offline = !offline">{{ offline ? 'Restore sensor' : 'Disconnect sensor' }}</button>
</div>
</div>
</template>
