/**
 * What a polite live region says (WCAG 4.1.3): `announce` clears `said`, then sets it after
 * `ANNOUNCE_DELAY_MS`, so the same words are read again (UI-FRM-6). `quiet` clears it and cancels
 * one still waiting.
 */
import { onScopeDispose, ref, type Ref } from 'vue'

/** How long an announcement waits after being cleared, so it registers as a change. */
export const ANNOUNCE_DELAY_MS = 100

export function useAnnouncer(): {
  said: Ref<string>
  announce(text: string): void
  quiet(): void
} {
  const said = ref('')
  let announcing: ReturnType<typeof setTimeout> | undefined
  // Silently outside a component (the unit spec): there is nothing to unmount.
  onScopeDispose(() => clearTimeout(announcing), true)

  function quiet() {
    clearTimeout(announcing)
    said.value = ''
  }

  function announce(text: string) {
    quiet()
    announcing = setTimeout(() => (said.value = text), ANNOUNCE_DELAY_MS)
  }

  return { said, announce, quiet }
}
