<script setup lang="ts">
import { useNav } from '@slidev/client'
const { currentPage, total } = useNav()
</script>
<template><div class="mission-footer"><span>OrVitals / Space Apps</span><div class="orbit-progress"><i :style="{ width: `${currentPage / total * 100}%` }" /></div><span>{{ String(currentPage).padStart(2, '0') }} / {{ total }}</span></div></template>
