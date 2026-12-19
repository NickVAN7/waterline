/**
 * The app's last resort for an error no view handled (UI-FBK-18): a component's, or a promise's
 * nobody caught, is logged and shown as one alert (`UnhandledAlert.vue`), instead of a
 * control that seems to do nothing. Out of scope: reporting it to the server (Slice 8 decides).
 */
import type { App, InjectionKey } from 'vue'

import { ApiError } from '@/api/client'
import { useActionFailure } from '@/composables/useActionFailure'

export const UNHANDLED_MESSAGE = 'Something went wrong. Reload the page if it keeps happening.'

/** The alert's state: a row action's, without its `alert` ref, so focus doesn't move to it. */
export const UNHANDLED_ERRORS: InjectionKey<ReturnType<typeof useActionFailure>> =
  Symbol('unhandled errors')

// The session handler (`session.ts`) redirects for these.
const isSessionProblem = (error: unknown) =>
  error instanceof ApiError &&
  (error.status === 401 || (error.status === 403 && error.code === 'password_change_required'))

export function installErrorHandlers(app: App): void {
  const state = useActionFailure()
  app.provide(UNHANDLED_ERRORS, state)

  function report(error: unknown) {
    console.error(error)
    if (!isSessionProblem(error)) void state.show(UNHANDLED_MESSAGE, undefined)
  }
  const onRejection = (event: PromiseRejectionEvent) => report(event.reason)

  app.config.errorHandler = report
  window.addEventListener('unhandledrejection', onRejection)
  app.onUnmount(() => window.removeEventListener('unhandledrejection', onRejection))
}
