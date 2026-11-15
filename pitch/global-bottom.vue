<script setup lang="ts">
import { useNav } from '@slidev/client'
const { currentPage, total } = useNav()
</script>
<!-- Footer of slides.md. Decks with their own footer set `missionFooter: false` in the headmatter. -->
<template><div v-if="$slidev.configs.missionFooter !== false" class="mission-footer"><span>OrVitals / Space Apps</span><div class="orbit-progress"><i :style="{ width: `${currentPage / total * 100}%` }" /></div><span>{{ String(currentPage).padStart(2, '0') }} / {{ total }}</span></div></template>
