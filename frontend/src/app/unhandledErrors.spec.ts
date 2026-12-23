import { flushPromises } from '@vue/test-utils'
import { createApp, defineComponent, h, inject, type App } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/client'

import { installErrorHandlers, UNHANDLED_ERRORS } from './unhandledErrors'

const TEXT = 'Something went wrong. Reload the page if it keeps happening.'
const apiError = (status: number, code: string) =>
  new ApiError(status, { code, message: '', details: {} })

let app: App | undefined
let logged: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  logged = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  app?.unmount()
  app = undefined
  document.body.innerHTML = ''
})

/** An app that shows the state, with a button whose click throws `error`. */
function mountThrowing(error: unknown) {
  const Root = defineComponent(() => {
    const state = inject(UNHANDLED_ERRORS)!
    const fail = () => {
      throw error
    }
    return () => h('button', { onClick: fail }, `${state.count.value}:${state.message.value}`)
  })
  app = createApp(Root)
  installErrorHandlers(app)
  const root = document.createElement('div')
  document.body.append(root)
  app.mount(root)
  return root.querySelector('button')!
}

// jsdom has no PromiseRejectionEvent, and a real rejection would fail the run.
function reject(reason: unknown) {
  window.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason }))
}

describe('installErrorHandlers (UI-FBK-18)', () => {
  it("shows and logs a component's error, counting each, so a repeat is announced again", async () => {
    const error = new Error('a bug')
    const button = mountThrowing(error)

    button.click()
    await flushPromises()
    expect(button.textContent).toBe(`1:${TEXT}`)
    expect(logged).toHaveBeenCalledWith(error)

    button.click()
    await flushPromises()
    expect(button.textContent).toBe(`2:${TEXT}`)
  })

  it('shows and logs a rejection nobody caught', async () => {
    const button = mountThrowing(undefined)
    const error = apiError(500, 'internal_error')

    reject(error)
    await flushPromises()

    expect(button.textContent).toBe(`1:${TEXT}`)
    expect(logged).toHaveBeenCalledWith(error)
  })

  it.each([
    ['an ended session', apiError(401, 'not_authenticated')],
    ['a forced password change', apiError(403, 'password_change_required')],
  ])('logs %s but shows nothing: the session handler redirects', async (_case, error) => {
    const button = mountThrowing(error)

    button.click()
    reject(error)
    await flushPromises()

    expect(button.textContent).toBe('0:')
    expect(logged).toHaveBeenCalledTimes(2)
  })

  it('shows any other 403, which no handler redirects', async () => {
    const button = mountThrowing(apiError(403, 'forbidden'))

    button.click()
    await flushPromises()

    expect(button.textContent).toBe(`1:${TEXT}`)
  })

  it('stops listening once the app is unmounted', () => {
    mountThrowing(undefined)
    app!.unmount()
    app = undefined

    reject(new Error('later'))

    expect(logged).not.toHaveBeenCalled()
  })
})
