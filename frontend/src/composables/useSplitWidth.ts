/**
 * Whether the window is wide enough for the item panel's split pane: 80rem (UI-SHL-11, DL-383;
 * at 64rem the list kept about 176px, TD-108). Below it the panel is a modal overlay, so a list
 * that opens what's selected (DL-432) only selects there.
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'

export function useSplitWidth() {
  const query = window.matchMedia('(min-width: 80rem)')
  const wide = ref(query.matches)
  const onWidth = () => (wide.value = query.matches)
  onMounted(() => query.addEventListener('change', onWidth))
  onBeforeUnmount(() => query.removeEventListener('change', onWidth))
  return wide
}
