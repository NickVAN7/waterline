import {
  createRouter,
  createWebHistory,
  type RouteRecordRaw,
  type Router,
  type RouterHistory,
} from 'vue-router'

import { authGuard } from './guards/auth'
import { installRouteFocus } from './routeFocus'
import MyWorkView from '@/views/my_work/MyWorkView.vue'

// Every top-level path segment here is on the backend's reserved-slug list (`ReservedSlug` in the
// API schema), so no org slug can take it; `/` is My work, and `/:orgSlug` is an org's pages
// (router.spec.ts checks it).
// The segment each org page has after the org's slug (`/:orgSlug/<page>`): no guide page takes one.
export const ORG_PAGES = ['overview', 'members', 'settings', 'projects'] as const

export const routes: RouteRecordRaw[] = [
  { path: '/', name: 'my-work', component: MyWorkView },
  {
    path: '/sign-in',
    name: 'sign-in',
    component: () => import('@/views/auth/SignInView.vue'),
    meta: { guest: true, layout: 'auth' },
  },
  {
    path: '/account/change-password',
    name: 'change-password',
    component: () => import('@/views/auth/ChangePasswordView.vue'),
    meta: { layout: 'auth' },
  },
  {
    path: '/account',
    name: 'account',
    component: () => import('@/views/user/AccountView.vue'),
    // `#saved-filters` (the filter bar's Manage saved filters, DL-450) focuses that section.
    meta: { settlesItself: true },
  },
  {
    path: '/account/password',
    name: 'account-password',
    component: () => import('@/views/user/AccountPasswordView.vue'),
  },
  {
    path: '/account/no-access',
    name: 'no-access',
    component: () => import('@/views/errors/NoAccessView.vue'),
    meta: { layout: 'auth' },
  },
  // Workspace administration (UI-SHL-10, DL-104): every page is for its owners, admins, and system
  // admins; anyone else gets the not-found page from the API's 404.
  { path: '/workspace', redirect: { name: 'workspace-staff' } },
  {
    path: '/workspace/staff',
    name: 'workspace-staff',
    meta: { adminArea: 'workspace' },
    component: () => import('@/views/workspace/StaffView.vue'),
  },
  {
    path: '/workspace/orgs',
    name: 'workspace-orgs',
    meta: { adminArea: 'workspace' },
    component: () => import('@/views/workspace/OrgsView.vue'),
  },
  {
    path: '/workspace/users',
    name: 'workspace-users',
    meta: { adminArea: 'workspace' },
    component: () => import('@/views/workspace/UsersView.vue'),
  },
  {
    path: '/workspace/users/:userId/access',
    name: 'user-access',
    meta: { adminArea: 'workspace' },
    component: () => import('@/views/user/AccessReviewView.vue'),
  },
  {
    path: '/workspace/settings',
    name: 'workspace-settings',
    meta: { adminArea: 'workspace' },
    component: () => import('@/views/workspace/WorkspaceSettingsView.vue'),
  },
  // Org administration (UI-SHL-10, DL-104): for its owners and admins, and workspace admins. The
  // overview is its landing page (DL-137, DL-163).
  {
    path: '/:orgSlug/overview',
    name: 'org-overview',
    meta: { adminArea: 'org' },
    component: () => import('@/views/org/OrgOverviewView.vue'),
  },
  {
    path: '/:orgSlug/members',
    name: 'org-members',
    meta: { adminArea: 'org' },
    component: () => import('@/views/org/OrgMembersView.vue'),
  },
  {
    path: '/:orgSlug/settings',
    name: 'org-settings',
    meta: { adminArea: 'org' },
    component: () => import('@/views/org/OrgSettingsView.vue'),
  },
  {
    path: '/:orgSlug/projects',
    name: 'org-projects',
    component: () => import('@/views/project/OrgProjectsView.vue'),
  },
  {
    path: '/:orgSlug/projects/:key',
    name: 'project-home',
    component: () => import('@/views/project/ProjectHomeView.vue'),
    meta: { settlesItself: true },
  },
  {
    path: '/:orgSlug/projects/:key/requirements',
    name: 'project-requirements',
    component: () => import('@/views/requirement/RequirementsView.vue'),
    meta: { settlesItself: true },
  },
  {
    path: '/:orgSlug/projects/:key/requirements/new',
    name: 'project-requirement-new',
    component: () => import('@/views/requirement/NewRequirementView.vue'),
    meta: { settlesItself: true },
  },
  {
    path: '/:orgSlug/projects/:key/requirements/:number(\\d+)',
    name: 'project-requirement',
    component: () => import('@/views/requirement/RequirementView.vue'),
    meta: { settlesItself: true },
  },
  // Tasks: the backlog and the board, two tabs of one view (DL-425, DL-430).
  {
    path: '/:orgSlug/projects/:key/tasks/backlog',
    name: 'project-backlog',
    component: () => import('@/views/task/TasksView.vue'),
    meta: { settlesItself: true, fitsViewport: true },
  },
  // Creating a task on a full page (DL-434).
  {
    path: '/:orgSlug/projects/:key/tasks/new',
    name: 'project-task-new',
    component: () => import('@/views/task/NewTaskView.vue'),
    meta: { settlesItself: true },
  },
  // A task's page (DL-436): numbers only, so `new`, `backlog`, and `board` are never one.
  {
    path: '/:orgSlug/projects/:key/tasks/:number(\\d+)',
    name: 'project-task',
    component: () => import('@/views/task/TaskView.vue'),
    meta: { settlesItself: true },
  },
  {
    path: '/:orgSlug/projects/:key/tasks/board',
    name: 'project-board',
    component: () => import('@/views/task/TasksView.vue'),
    meta: { settlesItself: true },
  },
  {
    path: '/:orgSlug/projects/:key/timeline',
    name: 'project-timeline',
    component: () => import('@/views/timeline/TimelineView.vue'),
    meta: { settlesItself: true },
  },
  {
    path: '/:orgSlug/projects/:key/workstreams',
    name: 'project-workstreams',
    component: () => import('@/views/workstream/WorkstreamsView.vue'),
    meta: { settlesItself: true },
  },
  {
    path: '/:orgSlug/projects/:key/activity',
    name: 'project-activity',
    component: () => import('@/views/activity/ActivityView.vue'),
    meta: { settlesItself: true },
  },
  {
    path: '/:orgSlug/projects/:key/trash',
    name: 'project-trash',
    component: () => import('@/views/project/TrashView.vue'),
    meta: { settlesItself: true },
  },
  {
    path: '/:orgSlug/projects/:key/members',
    name: 'project-members',
    component: () => import('@/views/project/ProjectMembersView.vue'),
    meta: { settlesItself: true },
  },
  {
    path: '/:orgSlug/projects/:key/access',
    name: 'project-access',
    component: () => import('@/views/project/ProjectAccessView.vue'),
    meta: { settlesItself: true },
  },
  {
    path: '/:orgSlug/projects/:key/settings',
    name: 'project-settings',
    component: () => import('@/views/project/ProjectSettingsView.vue'),
    meta: { settlesItself: true },
  },
  // Documentation (design-doc §11, DL-338): the landing page and the guide's pages, which settle
  // their own focus for a section's hash.
  {
    path: '/docs',
    name: 'docs',
    component: () => import('@/views/docs/DocsLandingView.vue'),
    meta: { adminArea: 'docs' },
  },
  {
    // Not an org page's name: an org that took the slug `docs` keeps those pages (DL-309). Each
    // `)` inside is escaped: vue-router ends a param's regex at the first bare one.
    path: `/docs/:slug((?!(?:${ORG_PAGES.join('|')}\\)$\\)[a-z0-9-]+)`,
    name: 'docs-page',
    component: () => import('@/views/docs/DocsArticleView.vue'),
    meta: { adminArea: 'docs', settlesItself: true },
  },
  {
    path: '/status',
    name: 'status',
    component: () => import('@/views/status/StatusView.vue'),
    meta: { public: true },
  },
  // Last: any path no other route matches.
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/views/errors/NotFoundView.vue'),
  },
]

/** The app's router. Tests pass a memory history. */
export function createAppRouter(history: RouterHistory = createWebHistory()): Router {
  const router = createRouter({ history, routes })
  router.beforeEach(authGuard)
  installRouteFocus(router)
  return router
}
