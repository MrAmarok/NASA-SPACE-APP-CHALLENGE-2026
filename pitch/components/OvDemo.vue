<script setup lang="ts">
// Demo slide actions: open the running app, or play the rendered backup video over the slide.
// Labels follow the deck's `lang` headmatter (French or English).
import { useSlideContext } from '@slidev/client'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

withDefaults(defineProps<{ app?: string; video?: string; poster?: string }>(), {
  app: 'http://localhost:8080',
  video: '/demo/orvitals-demo.mp4',
  poster: '/demo/poster.webp',
})
const { $slidev } = useSlideContext()
const LABELS = {
  en: {
    open: 'Open the live app',
    backup: 'Backup video · 29 s',
    close: 'Close · Esc',
    missing: 'Backup video not found. Render it with <code>bun video</code> from the repository root.',
  },
  fr: {
    open: 'Ouvrir l’app en direct',
    backup: 'Vidéo de secours · 29 s',
    close: 'Fermer · Échap',
    missing: 'Vidéo de secours introuvable. Générez-la avec <code>bun video</code> à la racine du dépôt.',
  },
}
const t = computed(() => (String($slidev.configs.lang ?? '').startsWith('fr') ? LABELS.fr : LABELS.en))
const open = ref(false)
const missing = ref(false)

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && open.value) {
    open.value = false
    e.stopPropagation()
  }
}
onMounted(() => window.addEventListener('keydown', onKey, true))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))
</script>

<template>
  <div class="ov-demo-actions">
    <a class="ov-btn primary" :href="app" target="_blank" rel="noopener" @click.stop>
      {{ t.open }} <ph-arrow-square-out />
    </a>
    <button class="ov-btn" type="button" @click.stop="open = true; missing = false">
      <ph-play-fill /> {{ t.backup }}
    </button>
  </div>
  <div v-if="open" class="ov-backup" @click.stop>
    <p v-if="missing" v-html="t.missing" />
    <video v-else :src="video" :poster="poster" autoplay muted controls playsinline @error="missing = true" />
    <button class="ov-btn" type="button" @click.stop="open = false">{{ t.close }}</button>
  </div>
</template>
