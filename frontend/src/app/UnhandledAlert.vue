<script setup lang="ts">
// The alert for an error no view handled (UI-FBK-18), wherever the user is: at the top of the
// window as the page scrolls, or, while a modal dialog is open (the page behind is inert), at the
// bottom of that dialog, until it closes. Going to another page clears it. Out of scope: a dialog
// opened over an alert already showing, which was seen.
import { inject, nextTick, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'

import Alert from '@/components/Alert.vue'
import Button from '@/components/Button.vue'

import { focusHeading } from './routeFocus'
import { UNHANDLED_ERRORS } from './unhandledErrors'

const { message, count, said, dismiss: dismissAlert } = inject(UNHANDLED_ERRORS)!
const route = useRoute()
const box = ref<HTMLElement>()
const alert = ref<InstanceType<typeof Alert>>()
const dialog = shallowRef<HTMLDialogElement>()
// What had focus when it failed: Dismiss goes back there (UI-FBK-13).
let before: HTMLElement | null = null

// Sync: before the new page renders, whose own error must stay.
watch(
  () => route.path,
  () => (message.value = ''),
  { flush: 'sync' },
)

// Every dialog here is modal, and one opened from another is inside it or after it: the last is on top.
function place() {
  dialog.value = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1)
  dialog.value?.addEventListener('close', place, { once: true })
}

watch(count, async () => {
  const active = document.activeElement
  // A repeat replaces the alert (it's keyed): focus on one of its buttons stays in it.
  const inside = !!box.value?.contains(active)
  if (!inside) before = active instanceof HTMLElement && active !== document.body ? active : null
  place()
  await nextTick()
  if (inside) alert.value?.focus()
})

// Its height, which the sticky layers below it and the focus clearance add (UI-SHL-3).
watch(
  [box, dialog],
  ([shown], _, onCleanup) => {
    if (!shown) return
    const host = dialog.value ?? document.documentElement
    let arrived = false
    const observer = new ResizeObserver(() => {
      const focused = document.activeElement
      const { top, bottom } = focused!.getBoundingClientRect()
      const inView = bottom > 0 && top < window.innerHeight
      host.style.setProperty('--alert-clearance', `${shown.offsetHeight}px`)
      // As it arrives, it may cover what has focus: that moves clear, unless it was scrolled away.
      if (!arrived && inView) focused!.scrollIntoView({ block: 'nearest' })
      arrived = true
    })
    observer.observe(shown)
    onCleanup(() => {
      observer.disconnect()
      host.style.removeProperty('--alert-clearance')
    })
  },
  { flush: 'post' },
)

const dismiss = () =>
  dismissAlert(() => {
    // It may have gone, or be in a dialog closed since, where it can't take focus.
    before?.focus()
    if (before && document.activeElement === before) return
    const heading = dialog.value?.querySelector<HTMLElement>('h2')
    if (!heading) return focusHeading()
    heading.tabIndex = -1
    heading.focus()
  })
const reload = () => window.location.reload()
</script>

<template>
  <Teleport :to="dialog" :disabled="!dialog">
    <div v-if="message" ref="box" class="sticky top-0 bottom-0 z-(--z-toolbar) bg-bg p-3">
      <Alert ref="alert" :key="count" tone="danger" live dismissible @dismiss="dismiss">
        {{ message }}
        <template #actions><Button variant="secondary" @click="reload">Reload</Button></template>
      </Alert>
    </div>
    <p class="sr-only" aria-live="polite">{{ said }}</p>
  </Teleport>
</template>
