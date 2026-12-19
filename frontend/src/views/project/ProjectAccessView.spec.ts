import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { client } from '@/api/client'
import type { components } from '@/api/schema'
import { installRouteFocus } from '@/app/routeFocus'
import { useCurrentUserStore } from '@/stores/currentUser'
import { expectNoA11yViolations } from '@/test/a11y'
import { failed, me, ok } from '@/test/api'
import { project } from '@/test/projects'
import { withTrailRoutes } from '@/test/router'
import { trail } from '@/test/trail'

import ProjectAccessView from './ProjectAccessView.vue'

type Project = components['schemas']['ProjectRead']
type Review = components['schemas']['ProjectAccessReview']

const Page = { template: '<h1>page</h1>' }

const REVIEW: Review = {
  people: [
    {
      user: {
        id: 'u-ann',
        email: 'ann@acme.example',
        username: 'ann',
        name: 'Ann Lee',
        is_active: true,
      },
      role: 'admin',
      reasons: ['project_admin'],
      access: 'content',
    },
    {
      user: {
        id: 'u-dee',
        email: 'dee@acme.example',
        username: 'dee',
        name: 'Dee Gone',
        is_active: false,
      },
      role: 'viewer',
      reasons: ['project_viewer'],
      access: 'content',
    },
    {
      user: {
        id: 'u-wes',
        email: 'wes@harbor.example',
        username: 'wes',
        name: 'Wes Admin',
        is_active: true,
      },
      role: null,
      reasons: ['workspace_admin', 'org_owner'],
      access: 'management',
    },
  ],
}

async function mountAt(shown: Project, review: unknown = ok(REVIEW)) {
  useCurrentUserStore().me = me()
  const get = vi
    .spyOn(client, 'GET')
    .mockImplementation(((path: string) =>
      Promise.resolve(path === '/api/projects/{key}/access' ? review : ok(shown))) as never)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: withTrailRoutes([
      { path: '/', name: 'my-work', component: Page },
      { path: '/status', name: 'status', component: Page },
      { path: '/:orgSlug/projects/:key/settings', name: 'project-settings', component: Page },
      { path: '/:orgSlug/projects/:key/members', name: 'project-members', component: Page },
      {
        path: '/:orgSlug/projects/:key/access',
        name: 'project-access',
        component: ProjectAccessView,
        meta: { settlesItself: true },
      },
    ]),
  })
  installRouteFocus(router)
  await router.push(`/acme/projects/${shown.key}/access`)
  const wrapper = mount(
    { template: '<main><RouterView /></main>' },
    { global: { plugins: [router] }, attachTo: document.body },
  )
  await flushPromises()
  return { wrapper, get }
}

beforeEach(() => setActivePinia(createPinia()))
afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('ProjectAccessView', () => {
  it('lists everyone who reaches an export-controlled project, why, and whether it is content or management only', async () => {
    const { wrapper } = await mountAt(
      project({
        allowed_actions: ['project.view', 'project.view_access'],
        restriction_categories: ['export_controlled'],
      }),
    )

    expect(wrapper.get('h1').text()).toBe('ERP rollout project access review')
    // Its trail (DL-327, UI-SHL-14).
    expect(trail()).toEqual({
      links: [
        ['Acme Manufacturing', '/acme/projects'],
        ['ERP rollout', '/acme/projects/ERP'],
        ['Settings', '/acme/projects/ERP/members'],
        ['Members', '/acme/projects/ERP/members'],
      ],
      current: 'Access review',
    })
    // Only the trail: the tabs aren't on this page.
    expect(document.querySelector('nav[aria-label="Project settings"]')).toBeNull()
    expect(document.title).toBe('ERP project access review · Waterline')
    // What the page is for, said under its title (DL-137).
    expect(wrapper.get('header + p').text()).toBe(
      'Everyone who can open this project, and why: their own role on it, or an admin role they inherit from the organization or the workspace.',
    )
    expect(wrapper.findAll('th').map((h) => h.text())).toEqual([
      'Name',
      'Email',
      'Project role',
      'Access through',
      'Access',
    ])
    expect(
      wrapper.findAll('tbody tr').map((r) => r.findAll('td').map((c) => c.text().trim())),
    ).toEqual([
      ['Ann Lee', 'ann@acme.example', 'Admin', 'Project admin', 'Content and management'],
      [
        'Dee Gone · Deactivated',
        'dee@acme.example',
        'Viewer',
        'Project viewer',
        'Content and management',
      ],
      [
        'Wes Admin',
        'wes@harbor.example',
        'Admin (inherited)',
        'Workspace admin, Org owner',
        'Management only',
      ],
    ])
    // The deactivated person's row muted, the others not (UI-FBK-6, S3-C0k).
    expect(
      wrapper.findAll('tbody tr').map((tr) => tr.classes().includes('text-text-muted')),
    ).toEqual([false, true, false])
    await expectNoA11yViolations(wrapper)
  })

  it('has no Access column on a project that is not export-controlled (DL-133)', async () => {
    const { wrapper } = await mountAt(
      project({
        allowed_actions: ['project.view', 'project.view_access'],
        restriction_categories: ['pii'],
      }),
    )

    expect(wrapper.findAll('th').map((h) => h.text())).toEqual([
      'Name',
      'Email',
      'Project role',
      'Access through',
    ])
    expect(
      wrapper
        .findAll('tbody tr')[2]!
        .findAll('td')
        .map((c) => c.text().trim()),
    ).toEqual([
      'Wes Admin',
      'wes@harbor.example',
      'Admin (inherited)',
      'Workspace admin, Org owner',
    ])
    await expectNoA11yViolations(wrapper)
  })

  it("is the 403 page, without asking for the review, for someone who sees the project but isn't its admin", async () => {
    const { wrapper, get } = await mountAt(project({ allowed_actions: ['project.view'] }))

    expect(wrapper.get('h1').text()).toBe("You can't open this page")
    expect(wrapper.text()).toContain("The access review is for the project's admins.")
    expect(get).not.toHaveBeenCalledWith('/api/projects/{key}/access', expect.anything())
  })

  it('is the not-found page when the review answers 404 (UI-FBK-14)', async () => {
    const { wrapper } = await mountAt(
      project({ allowed_actions: ['project.view', 'project.view_access'] }),
      failed(404, { code: 'not_found', message: '', details: {} }),
    )

    expect(wrapper.get('h1').text()).toBe('Page not found')
  })
})
