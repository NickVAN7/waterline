import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'

import { useAnnouncer } from './useAnnouncer'
import { ANNOUNCE_DELAY_MS } from './useFormErrors'

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('useAnnouncer', () => {
  // Bug: the same words set again in place, which a screen reader doesn't read (UI-FRM-6).
  it('clears the region, then says the words after the delay, a repeat included', () => {
    const { said, announce } = useAnnouncer()
    announce('Saved.')
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
    expect(said.value).toBe('Saved.')

    announce('Saved.')
    expect(said.value).toBe('')
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS - 1)
    expect(said.value).toBe('')
    vi.advanceTimersByTime(1)
    expect(said.value).toBe('Saved.')
  })

  // Bug: the first message's timer left running, so it's said just before the second.
  it('says only the later of two messages', () => {
    const { said, announce } = useAnnouncer()
    announce('Saving…')
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS / 2)
    announce('Saved.')

    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS / 2)
    expect(said.value).toBe('')
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS / 2)
    expect(said.value).toBe('Saved.')
  })

  it('quiet clears what was said and cancels what is waiting', () => {
    const { said, announce, quiet } = useAnnouncer()
    announce('Saved.')
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
    quiet()
    expect(said.value).toBe('')

    announce('Changing the status…')
    quiet()
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
    expect(said.value).toBe('')
  })

  it('says nothing once its component has gone', () => {
    const scope = effectScope()
    const { said, announce } = scope.run(() => useAnnouncer())!
    announce('Saved.')
    scope.stop()
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
    expect(said.value).toBe('')
  })
})
