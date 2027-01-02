import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ANNOUNCE_DELAY_MS } from './useAnnouncer'
import { useCopy } from './useCopy'

const MESSAGES = { done: 'Link copied.', failed: "Couldn't copy the link." }

function stubClipboard(writeText: () => Promise<void>) {
  const write = vi.fn(writeText)
  vi.stubGlobal('navigator', { clipboard: { writeText: write } })
  return write
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('useCopy', () => {
  // Bug: "copied" said before, or whether or not, the clipboard took the text.
  it('says done once the clipboard took it', async () => {
    let take: () => void = () => undefined
    const write = stubClipboard(() => new Promise((resolve) => (take = resolve)))
    const { said, copy } = useCopy()

    void copy('https://waterline.example/x', MESSAGES)
    await vi.advanceTimersByTimeAsync(ANNOUNCE_DELAY_MS)
    expect(write).toHaveBeenCalledWith('https://waterline.example/x')
    expect(said.value).toBe('')

    take()
    await flushPromises()
    await vi.advanceTimersByTimeAsync(ANNOUNCE_DELAY_MS)
    expect(said.value).toBe('Link copied.')
  })

  it("says failed when it's blocked", async () => {
    stubClipboard(() => Promise.reject(new Error('blocked')))
    const { said, copy } = useCopy()

    await copy('text', MESSAGES)
    await vi.advanceTimersByTimeAsync(ANNOUNCE_DELAY_MS)

    expect(said.value).toBe("Couldn't copy the link.")
  })

  // Bug: the same words set again in place, which a screen reader doesn't read (UI-FRM-6).
  it('says it again on a second copy', async () => {
    stubClipboard(() => Promise.resolve())
    const { said, copy } = useCopy()
    await copy('text', MESSAGES)
    await vi.advanceTimersByTimeAsync(ANNOUNCE_DELAY_MS)
    expect(said.value).toBe('Link copied.')

    await copy('text', MESSAGES)

    expect(said.value).toBe('')
    await vi.advanceTimersByTimeAsync(ANNOUNCE_DELAY_MS)
    expect(said.value).toBe('Link copied.')
  })
})
