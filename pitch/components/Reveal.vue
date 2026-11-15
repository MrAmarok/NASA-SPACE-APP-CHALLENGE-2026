<script setup lang="ts">
import { useEntrance } from '../composables/useEntrance'
withDefaults(defineProps<{ delay?: number; x?: number; y?: number }>(), { delay: 0, x: 0, y: 24 })
const { armed } = useEntrance()
</script>
<template><div class="reveal" :class="{ armed }" :style="{ '--delay': `${delay}s`, '--x': `${x}px`, '--y': `${y}px` }"><slot /></div></template>
