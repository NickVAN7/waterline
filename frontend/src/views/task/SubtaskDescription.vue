<script setup lang="ts">
// A subtask's description under its title (S5-C0j): rendered, small, one line of it, and the rest
// behind a small "Show more", there only while the text is cut.
import { onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'

import MarkdownView from '@/components/MarkdownView.vue'

const props = defineProps<{ source: string; name: string }>()

const id = useId()
const text = ref<HTMLElement>()
const open = ref(false)
const cut = ref(false)
// By the width it has: the panel is resizable. Open, nothing is cut: what was measured stays.
function measure() {
  if (!open.value && text.value) cut.value = text.value.scrollHeight > text.value.clientHeight + 1
}
const resized = new ResizeObserver(measure)
onMounted(() => resized.observe(text.value!))
onBeforeUnmount(() => resized.disconnect())
// Not on `open`: Show less would take itself away, focus and all, where the text has come to fit.
watch(() => props.source, measure, { flush: 'post' })
</script>

<template>
  <div class="flex flex-col items-start text-sm">
    <!-- A focused link opens it all: one past the cut would be out of sight, and any link's focus
         ring clipped. A text that wasn't cut closes as focus leaves, to be measured again.
         `w-full`: as wide as its first line, the "…" would eat that line's end. `max-h-12` cuts a
         table, whose rows the clamp doesn't count as lines. -->
    <div
      :id="id"
      ref="text"
      :class="['w-full', { 'line-clamp-1 max-h-12': !open }]"
      @focusin="open = true"
      @focusout="open = open && cut"
    >
      <!-- Under the Subtasks h2: a # in it is an h3. -->
      <MarkdownView :source="source" :level="2" />
    </div>
    <button
      v-if="cut"
      type="button"
      class="inline-flex min-h-(--target-min) items-center rounded-md text-xs text-text-muted underline hover:text-text"
      :aria-label="`${open ? 'Show less' : 'Show more'} of ${name}`"
      :aria-expanded="open ? 'true' : 'false'"
      :aria-controls="id"
      @click="open = !open"
    >
      {{ open ? 'Show less' : 'Show more' }}
    </button>
  </div>
</template>
