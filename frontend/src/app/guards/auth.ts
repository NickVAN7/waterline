/**
 * Who may open which route (build plan, "Web screens"): signed out → sign-in, keeping where they
 * were going; `must_change_password` → the change-password screen until it's done; no
 * memberships left → the no-access page (design-doc §4, "Sessions"), though account settings
 * still open. Routes say `meta.public` (anyone) or `meta.guest` (only when signed out: sign-in).
 */
import type { NavigationGuardWithThis, RouteLocationRaw } from 'vue-router'

import { ApiError } from '@/api/client'
import { type Me, useCurrentUserStore } from '@/stores/currentUser'

declare module 'vue-router' {
  interface RouteMeta {
    public?: boolean
    guest?: boolean
    layout?: 'auth'
    /** The page sets its title and focus once its data loads (`settlePage()`). */
    settlesItself?: boolean
    /** An admin page, or Documentation's: the sidebar shows this area's pages in place of the
     * project selector (UI-SHL-5, UI-SHL-10, DL-338). */
    adminArea?: 'workspace' | 'org' | 'docs'
    /** The page fits the viewport under the header, so only its own list scrolls (the backlog,
     * S4-C15): a list's sticky header in a scrolled page went under the app's. */
    fitsViewport?: boolean
  }
}

const HOME = '/'
// What a signed-in user with no org or project can still open: their own account.
const NO_ACCESS_PAGES = new Set<unknown>(['no-access', 'account', 'account-password'])

/** Whether the user can open anything: a system admin, or staff, or in an org or project. */
export function hasAccess(me: Me): boolean {
  return me.is_system_admin || me.workspaces.length > 0 || me.orgs.length > 0
}

/** A `next` that stays inside the app: a path, never another origin (`//evil.example`). */
export function safeNext(next: unknown): string {
  if (typeof next !== 'string' || !next.startsWith('/') || /^\/[/\\]/.test(next)) return HOME
  return next
}

export const authGuard: NavigationGuardWithThis<undefined> = async (to) => {
  const store = useCurrentUserStore()
  if (!store.loaded) {
    try {
      await store.load()
    } catch (error) {
      // The API can't be reached: public pages still open (the status page says why), and the
      // rest go to sign-in, which reports it on submit. `loaded` stays false, so it retries.
      if (!(error instanceof ApiError)) throw error
    }
  }
  const me = store.me
  if (to.meta.public) return true
  if (!me) {
    if (to.meta.guest) return true
    return { name: 'sign-in', query: to.fullPath === HOME ? {} : { next: to.fullPath } }
  }
  if (me.must_change_password) {
    return to.name === 'change-password' ? true : ({ name: 'change-password' } as RouteLocationRaw)
  }
  if (to.meta.guest || to.name === 'change-password') return safeNext(to.query.next)
  if (!hasAccess(me)) return NO_ACCESS_PAGES.has(to.name) || { name: 'no-access' }
  if (to.name === 'no-access') return HOME
  return true
}
