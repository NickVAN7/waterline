/**
 * How a row or menu action shows its failure (UI-FBK-13, UI-FRM-7; the outside review's Package
 * 5 item 3, S3-C0x): one alert in our own words, re-keyed by `count` so the same words are
 * announced again, and focus moved to it when the control that held focus has gone with the row
 * or the permission. Forms keep `useFormErrors`. What a failure reloads differs by view (the
 * user's permissions, the list, the item), so the caller reloads, then calls `show`. `dismiss`
 * clears it, says "Alert dismissed" in `said` (the caller's polite live region shows it), and
 * returns focus (UI-FBK-13, DL-448). `reference` is a server error's request ID (UI-FBK-17).
 */
import { nextTick, onScopeDispose, ref } from 'vue'

import { referenceFor } from '@/api/client'
import type Alert from '@/components/Alert.vue'

import { ANNOUNCE_DELAY_MS } from './useFormErrors'

/** The words for a failed action, by its status; `other` for anything else. */
export type FailureMessages = { 403?: string; 404?: string; 409?: string; other: string }

/** The message for `status` from `messages`, `other` when it has none for it. */
export function messageFor(status: number, messages: FailureMessages): string {
  return (
    (status === 403 || status === 404 || status === 409 ? messages[status] : undefined) ??
    messages.other
  )
}

export function useActionFailure() {
  const message = ref('')
  const count = ref(0)
  const alert = ref<InstanceType<typeof Alert>>()
  const said = ref('')
  const reference = ref<string>()
  let announcing: ReturnType<typeof setTimeout> | undefined
  // Silently outside a component (the unit spec): there is nothing to unmount.
  onScopeDispose(() => clearTimeout(announcing), true)

  /** Stops what `dismiss` said, so a region shown again after a reload doesn't repeat it. */
  function quiet() {
    clearTimeout(announcing)
    said.value = ''
  }

  /** Shows `text`, with the reference of the `error` behind it (`undefined` for none); once it renders, focus
   * goes to it if the control that had focus is gone. */
  async function show(text: string, error: unknown) {
    quiet()
    count.value += 1
    message.value = text
    reference.value = referenceFor(error)
    await nextTick()
    if (document.activeElement === document.body) alert.value?.focus()
  }

  /** The alert goes, that's said (cleared, then set after a pause, so a repeat is read again),
   * and once it has gone `returnTo` puts focus back: the control that failed, or where it was. */
  async function dismiss(returnTo: () => unknown) {
    message.value = ''
    reference.value = undefined
    quiet()
    announcing = setTimeout(() => (said.value = 'Alert dismissed'), ANNOUNCE_DELAY_MS)
    await nextTick()
    await returnTo()
  }

  return { message, count, alert, said, reference, show, dismiss, quiet }
}
