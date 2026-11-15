import { useSlideContext } from '@slidev/client'
import { computed, onBeforeUnmount, ref, watch } from 'vue'

// Replay on revisits; print and overview always show the final state.
export function useEntrance() {
  const { $nav, $page, $renderContext } = useSlideContext()
  const live = computed(() => ['slide', 'presenter'].includes($renderContext.value))
  const current = computed(() => $nav.value.currentPage === $page.value)
  const armed = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  let frame = 0
  watch([current, live], ([active, interactive]) => {
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    if (!interactive) { armed.value = false; return }
    if (active) {
      armed.value = true
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => { armed.value = false })
      })
    } else timer = setTimeout(() => { armed.value = true }, 650)
  }, { immediate: true })
  onBeforeUnmount(() => { clearTimeout(timer); cancelAnimationFrame(frame) })
  return { armed }
}
