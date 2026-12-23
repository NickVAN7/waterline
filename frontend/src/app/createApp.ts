/**
 * The app, with Pinia, the router, PrimeVue, and the session and error handling wired up. `main.ts` mounts
 * it; tests build it the same way.
 */
import { createPinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { createApp } from 'vue'
import type { RouterHistory } from 'vue-router'

import { onSessionProblem } from '@/api/client'
import App from '@/App.vue'

import { createAppRouter } from './router'
import { sessionProblemHandler } from './session'
import { theme } from './theme/preset'
import { installErrorHandlers } from './unhandledErrors'

export function createWaterlineApp(history?: RouterHistory) {
  const app = createApp(App)
  installErrorHandlers(app)
  const pinia = createPinia()
  // Pinia first: the router's guard reads the current-user store on the first navigation.
  app.use(pinia)
  const router = createAppRouter(history)
  app.use(router)
  // The owner's PrimeUI Community License key (DL-135): a build-time setting, never committed.
  // Without it PrimeVue shows an "Invalid PrimeUI License" notice, which the e2e tests fail on.
  app.use(PrimeVue, { theme, license: import.meta.env.VITE_PRIMEUI_LICENSE })
  onSessionProblem(sessionProblemHandler(router))
  return { app, pinia, router }
}
