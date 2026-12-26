/**
 * Copying to the clipboard and saying what happened in the caller's polite live region (`said`):
 * `done` once the clipboard took the text, or `failed` when it's blocked or unavailable, never a
 * false success.
 */
import { useAnnouncer } from './useAnnouncer'

export function useCopy() {
  const { said, announce, quiet } = useAnnouncer()

  async function copy(
    text: string,
    { done, failed }: { done: string; failed: string },
  ): Promise<void> {
    quiet()
    let outcome = failed
    try {
      await navigator.clipboard.writeText(text)
      outcome = done
    } catch {
      // Blocked or unavailable: `failed` says so.
    }
    announce(outcome)
  }

  return { said, copy, quiet }
}
