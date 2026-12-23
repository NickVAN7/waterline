import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'

import { ApiError } from '@/api/client'
import type Alert from '@/components/Alert.vue'

import { messageFor, useActionFailure } from './useActionFailure'
import { ANNOUNCE_DELAY_MS } from './useFormErrors'

type AlertRef = InstanceType<typeof Alert>

const MESSAGES = { 403: 'Not allowed.', 404: 'Gone.', 409: 'Changed.', other: 'Try again.' }

afterEach(() => {
  document.body.innerHTML = ''
})

describe('messageFor', () => {
  it.each([
    [403, 'Not allowed.'],
    [404, 'Gone.'],
    [409, 'Changed.'],
    [500, 'Try again.'],
    [0, 'Try again.'],
  ])('gives status %i its message', (status, expected) => {
    expect(messageFor(status, MESSAGES)).toBe(expected)
  })

  // Bug: a status with no message of its own shown as nothing.
  it('falls back to `other` for a status the action has no message for', () => {
    expect(messageFor(404, { 403: 'Not allowed.', other: 'Try again.' })).toBe('Try again.')
  })
})

describe('useActionFailure', () => {
  // The control that held focus went with its row or the permission (UI-FRM-7). The alert ref is
  // set by hand here; that `show` waits for the alert to render before focusing it is guarded by
  // the views' specs (TrashView's and RequirementView's 403 cases).
  it('shows the message, counts it, and moves focus to the alert when focus was lost', async () => {
    const failure = useActionFailure()
    const focus = vi.fn()
    failure.alert.value = { focus } as unknown as AlertRef

    await failure.show('Gone.', undefined)

    expect([failure.message.value, failure.count.value]).toEqual(['Gone.', 1])
    expect(focus).toHaveBeenCalledOnce()
  })

  // Bug: focus pulled away from a control the user still has.
  it('leaves focus where it is when the control is still there', async () => {
    const failure = useActionFailure()
    const focus = vi.fn()
    failure.alert.value = { focus } as unknown as AlertRef
    const button = document.createElement('button')
    document.body.append(button)
    button.focus()

    await failure.show('Try again.', undefined)

    expect(focus).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(button)
  })

  // The alert is keyed on the count, so the same words are announced again (UI-FBK-13).
  it('counts each failure, the same words again included', async () => {
    const failure = useActionFailure()

    await failure.show('Try again.', undefined)
    await failure.show('Try again.', undefined)

    expect(failure.count.value).toBe(2)
  })

  describe('reference (UI-FBK-17)', () => {
    const error = (status: number, code: string) =>
      new ApiError(status, { code, message: '', details: {}, request_id: 'abc12345' })

    it.each([
      ["is a server error's", error(500, 'internal_error'), 'abc12345'],
      ['is none for a 403', error(403, 'forbidden'), undefined],
      ['is none for a network failure', error(0, 'network_error'), undefined],
    ])('%s', async (_case, given, expected) => {
      const failure = useActionFailure()

      await failure.show('Try again.', given)

      expect(failure.reference.value).toBe(expected)
    })

    // Bug: an earlier failure's ID shown with the next one, which the logs would contradict.
    it.each([
      [
        'a failure with no error',
        (f: ReturnType<typeof useActionFailure>) => f.show('Gone.', undefined),
      ],
      ['dismiss', (f: ReturnType<typeof useActionFailure>) => f.dismiss(() => {})],
    ])('goes with %s', async (_case, next) => {
      const failure = useActionFailure()
      await failure.show('Try again.', error(500, 'internal_error'))

      await next(failure)

      expect(failure.reference.value).toBeUndefined()
    })

    // Bug: another action's success (`quiet`) took the ID off an alert still on screen.
    it('stays through quiet, as the message does', async () => {
      const failure = useActionFailure()
      await failure.show('Try again.', error(500, 'internal_error'))

      failure.quiet()

      expect([failure.message.value, failure.reference.value]).toEqual(['Try again.', 'abc12345'])
    })
  })

  describe('dismiss (UI-FBK-13, DL-448)', () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    // Bug: the alert stays, nothing is said, or focus is left on the body where the alert was.
    it('clears the message, says "Alert dismissed" after a pause, and returns focus', async () => {
      vi.useFakeTimers()
      const failure = useActionFailure()
      await failure.show('Try again.', undefined)
      const returnTo = vi.fn()

      await failure.dismiss(returnTo)

      expect([failure.message.value, failure.said.value]).toEqual(['', ''])
      expect(returnTo).toHaveBeenCalledOnce()
      vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
      expect(failure.said.value).toBe('Alert dismissed')
    })

    // Bug: a second dismissal leaves the words in place, so the live region doesn't read them.
    it('clears what it said before saying it again', async () => {
      vi.useFakeTimers()
      const failure = useActionFailure()
      await failure.dismiss(() => {})
      vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)

      await failure.dismiss(() => {})

      expect(failure.said.value).toBe('')
      vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
      expect(failure.said.value).toBe('Alert dismissed')
    })

    // Bug: "Alert dismissed" said late, over the next failure, or again after a reload.
    it.each([
      [
        'a new failure',
        (failure: ReturnType<typeof useActionFailure>) => failure.show('Gone.', undefined),
      ],
      ['quiet', (failure: ReturnType<typeof useActionFailure>) => failure.quiet()],
    ])('says nothing once %s follows', async (_case, next) => {
      vi.useFakeTimers()
      const failure = useActionFailure()
      await failure.dismiss(() => {})

      await next(failure)
      vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)

      expect(failure.said.value).toBe('')
    })

    // Bug: the timer outlives the view and writes to a region that's gone.
    it('says nothing once its scope has ended', async () => {
      vi.useFakeTimers()
      const scope = effectScope()
      const failure = scope.run(() => useActionFailure())!
      await failure.dismiss(() => {})

      scope.stop()
      vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)

      expect(failure.said.value).toBe('')
    })
  })
})
