import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { client } from '@/api/client'
import type { components } from '@/api/schema'
import { installRouteFocus } from '@/app/routeFocus'
import { useCurrentUserStore } from '@/stores/currentUser'
import { listSetting, listSettingsButton } from '@/test/listSettings'
import { expectNoA11yViolations } from '@/test/a11y'
import { ACME, failed, me, noContent, ok, PASSWORD_POLICY, validationFailed } from '@/test/api'
import { stubDialog, stubResizeObserver } from '@/test/overlay'
import { choosePerson } from '@/test/picker'
import { project } from '@/test/projects'
import { savedFiltersAsked, savedFiltersQuery } from '@/test/savedFilters'
import { listPage } from '@/test/workspace'
import { withTrailRoutes } from '@/test/router'
import { settingsTabs, trail } from '@/test/trail'

import ProjectMembersView from './ProjectMembersView.vue'

type Action = components['schemas']['Action']
type Project = components['schemas']['ProjectRead']
type Member = components['schemas']['ProjectMemberRead']

const Page = { template: '<h1>page</h1>' }
const ADMIN: Action[] = ['project.view', 'project_member.manage', 'project.view_access']
const CANDIDATE = { user_id: 'u-ann', name: 'Ann Lee', email: 'ann@acme.example', username: 'ann' }

function member(name: string, overrides: Partial<Member> = {}): Member {
  const handle = name.toLowerCase().split(' ')[0]!
  return {
    user_id: `u-${handle}`,
    email: `${handle}@acme.example`,
    username: handle,
    name,
    role: 'member',
    is_active: true,
    allowed_actions: [],
    ...overrides,
  }
}

/** Mounts the page for `shown` (each later read of the project answers `next`, if given), with
 * the members `rows`. */
async function mountAt(shown: Project, rows: Member[], next: Project[] = []) {
  useCurrentUserStore().me = me()
  const answers = [shown, ...next]
  const get = vi.spyOn(client, 'GET').mockImplementation(((
    path: string,
    init?: { params?: { query?: Record<string, string> } },
  ) => {
    const query = init?.params?.query ?? {}
    if (path === '/api/projects/{key}/members') return Promise.resolve(ok(listPage(rows)))
    if (path === '/api/orgs/{org_id}')
      return Promise.resolve(ok({ ...ACME, workspace_id: 'ws', allowed_actions: [] }))
    if (path === '/api/auth/me') return Promise.resolve(ok(me()))
    if (path === '/api/auth/password-policy') return Promise.resolve(ok(PASSWORD_POLICY))
    if (path === '/api/projects/{key}/member-candidates')
      return Promise.resolve(ok(listPage([CANDIDATE])))
    // An account exists for any email but a `new@` one; a name suggests `jane-doe`.
    if (path === '/api/workspaces/{workspace_id}/user-check') {
      if ('email' in query)
        return Promise.resolve(ok({ email: query.email, exists: !query.email!.startsWith('new@') }))
      if ('name' in query) return Promise.resolve(ok({ suggestion: 'jane-doe' }))
      return Promise.resolve(ok({ available: true, problem: null }))
    }
    return Promise.resolve(ok(answers.length > 1 ? answers.shift()! : answers[0]!))
  }) as never)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: withTrailRoutes([
      { path: '/', name: 'my-work', component: Page },
      { path: '/status', name: 'status', component: Page },
      { path: '/:orgSlug/projects/:key/settings', name: 'project-settings', component: Page },
      { path: '/:orgSlug/projects/:key/activity', name: 'project-activity', component: Page },
      { path: '/:orgSlug/projects/:key/trash', name: 'project-trash', component: Page },
      { path: '/:orgSlug/projects/:key', name: 'project-home', component: Page },
      { path: '/:orgSlug/projects/:key/access', name: 'project-access', component: Page },
      { path: '/workspace/users/:userId/access', name: 'user-access', component: Page },
      {
        path: '/:orgSlug/projects/:key/members',
        name: 'project-members',
        component: ProjectMembersView,
        meta: { settlesItself: true },
      },
    ]),
  })
  installRouteFocus(router)
  await router.push(`/acme/projects/${shown.key}/members`)
  const wrapper = mount(
    { template: '<main><RouterView :key="$route.path" /></main>' },
    { global: { plugins: [router, PrimeVue] }, attachTo: document.body },
  )
  await flushPromises()
  return { wrapper, get, router }
}

type Wrapper = Awaited<ReturnType<typeof mountAt>>['wrapper']

const button = (wrapper: Wrapper, text: string) =>
  wrapper.findAll('button').find((b) => b.text() === text)
/** A button on the page itself, not in a dialog (the picker's submit is "Add member" too). */
const pageButton = (wrapper: Wrapper, text: string) =>
  wrapper.findAll('button').find((b) => b.text() === text && !b.element.closest('dialog'))
const openDialog = (wrapper: Wrapper) =>
  wrapper.findAll('dialog').find((d) => d.attributes('open') !== undefined)!
/** A button in the open dialog (the page's own buttons may share its name). */
const dialogButton = (wrapper: Wrapper, text: string) =>
  openDialog(wrapper)
    .findAll('button')
    .find((b) => b.text() === text)

async function rowAction(wrapper: Wrapper, row: number, item: string) {
  await wrapper.findAll('tbody tr')[row]!.get('button[aria-haspopup=menu]').trigger('click')
  await flushPromises()
  const entry = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (e) => e.textContent?.trim() === item,
  )!
  entry.click()
  await flushPromises()
}

beforeEach(() => {
  setActivePinia(createPinia())
  stubDialog()
  stubResizeObserver()
})
afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('ProjectMembersView', () => {
  // 15 s: past the 5 s default in a 4-core machine's full suite, under 1 s alone (TD-125).
  it(
    'lists the members with their roles, a deactivated one marked, under the project header',
    { timeout: 15_000 },
    async () => {
      const { wrapper } = await mountAt(project({ allowed_actions: ['project.view'] }), [
        member('Ann Lee', { role: 'admin' }),
        member('Dee Gone', { role: 'viewer', is_active: false }),
      ])

      expect(wrapper.get('h1').text()).toBe('ERP rollout members')
      // Its trail (DL-327, UI-SHL-14).
      expect(trail()).toEqual({
        links: [
          ['Acme Manufacturing', '/acme/projects'],
          ['ERP rollout', '/acme/projects/ERP'],
          ['Settings', '/acme/projects/ERP/members'],
        ],
        current: 'Members',
      })
      expect(document.title).toBe('ERP members · Waterline')
      expect(
        wrapper.findAll('tbody tr').map((r) => r.findAll('td').map((c) => c.text().trim())),
      ).toEqual([
        ['Ann Lee', 'ann@acme.example', 'Admin'],
        ['Dee Gone · Deactivated', 'dee@acme.example', 'Viewer'],
      ])
      // Nobody they may change, so no Actions column (TD-102).
      expect(wrapper.findAll('thead th').map((th) => th.text())).toEqual(['Name', 'Email', 'Role'])
      await expectNoA11yViolations(wrapper)
    },
  )

  it('shows the project settings tabs with Members current', async () => {
    const actions: Action[] = [
      'project.view',
      'project.update',
      'project.view_activity',
      'requirement.view',
    ]
    await mountAt(project({ allowed_actions: actions }), [member('Ann Lee')])

    expect(settingsTabs()).toEqual([
      ['General', '/acme/projects/ERP/settings', null],
      ['Members', '/acme/projects/ERP/members', 'page'],
      ['Activity', '/acme/projects/ERP/activity', null],
      ['Trash', '/acme/projects/ERP/trash', null],
    ])
  })

  it('shows a plain member no General tab', async () => {
    await mountAt(project({ allowed_actions: ['project.view'] }), [member('Ann Lee')])

    expect(settingsTabs()).toEqual([['Members', '/acme/projects/ERP/members', 'page']])
  })

  it('offers no adding, row actions, or access review to someone who only sees the project', async () => {
    const { wrapper, get } = await mountAt(project({ allowed_actions: ['project.view'] }), [
      member('Ann Lee'),
    ])

    expect(pageButton(wrapper, 'Add member')).toBeUndefined()
    expect(wrapper.find('button[aria-label^="More actions for"]').exists()).toBe(false)
    expect(wrapper.find('tbody button[aria-haspopup=menu]').exists()).toBe(false)
    expect(get).not.toHaveBeenCalledWith('/api/orgs/{org_id}', expect.anything())
  })

  it("ends Add filter with its Saved filters group, for this project's members list (DL-450, S4-C15)", async () => {
    await mountAt(project({ allowed_actions: ['project.view'] }), [member('Ann Lee')])

    await savedFiltersAsked()

    expect(savedFiltersQuery()).toEqual({
      project_id: [project().id],
      list: ['project_members'],
      limit: 200,
    })
  })

  it('offers Show deactivated to its admins only (DL-294, DL-295)', async () => {
    const viewer = await mountAt(project({ allowed_actions: ['project.view'] }), [
      member('Ann Lee'),
    ])
    expect(listSettingsButton(viewer.wrapper).exists()).toBe(false)
    viewer.wrapper.unmount()

    const admin = await mountAt(project({ allowed_actions: ADMIN }), [member('Ann Lee')])

    expect(await listSetting(admin.wrapper)).toEqual({ label: 'Show deactivated', checked: false })
  })

  it('has one Add member button, opening the email dialog', async () => {
    const { wrapper } = await mountAt(project({ allowed_actions: ADMIN }), [member('Ann Lee')])

    expect(pageButton(wrapper, 'Add by email')).toBeUndefined()
    // In the header, beside the `h1`, as a page's actions are (TD-49, UI-SHL-8).
    const actions = wrapper.get('header h1 + div')
    expect(
      actions.findAll('button, a').map((el) => el.attributes('aria-label') ?? el.text()),
    ).toEqual(['Add member', 'More actions for ERP rollout'])
    await pageButton(wrapper, 'Add member')!.trigger('click')
    await flushPromises()
    expect(openDialog(wrapper).get('h2').text()).toBe('Add member')
    expect(openDialog(wrapper).find('#add-email').exists()).toBe(true)
  })

  it('Add current acme member opens the picker, focus on its title', async () => {
    const { wrapper } = await mountAt(project({ allowed_actions: ADMIN }), [member('Ann Lee')])
    await pageButton(wrapper, 'Add member')!.trigger('click')
    await flushPromises()

    await dialogButton(wrapper, 'Add current acme member')!.trigger('click')
    await flushPromises()

    expect(openDialog(wrapper).find('#add-email').exists()).toBe(false)
    expect(openDialog(wrapper).get('h2').text()).toBe('Add member')
    expect(document.activeElement).toBe(openDialog(wrapper).get('h2').element)
  })

  // S5-C0i (UI-FRM-13). Bug: the picker looked at, the email and role had to be given again.
  it('Back opens Add a person, on its email step, with the email and role kept', async () => {
    const { wrapper } = await mountAt(project({ allowed_actions: ADMIN }), [member('Ann Lee')])
    await pageButton(wrapper, 'Add member')!.trigger('click')
    await flushPromises()
    // Refused for its shape, so there is an error to leave behind.
    await wrapper.get('#add-email').setValue('ann@acme')
    await wrapper.get('#add-role').setValue('viewer')
    await openDialog(wrapper).get('form').trigger('submit')
    await flushPromises()
    expect(openDialog(wrapper).get('#add-email').attributes('aria-invalid')).toBe('true')
    await dialogButton(wrapper, 'Add current acme member')!.trigger('click')
    await flushPromises()

    await dialogButton(wrapper, 'Back')!.trigger('click')
    await flushPromises()

    expect(wrapper.findAll('dialog[open]')).toHaveLength(1)
    const email = openDialog(wrapper).get<HTMLInputElement>('#add-email')
    expect(email.element.value).toBe('ann@acme')
    expect(wrapper.get<HTMLSelectElement>('#add-role').element.value).toBe('viewer')
    expect(document.activeElement).toBe(email.element)
    // The two are all it keeps: the error is gone.
    expect(email.attributes('aria-invalid')).not.toBe('true')
  })

  it('Add member opens it empty after a Cancel', async () => {
    const { wrapper } = await mountAt(project({ allowed_actions: ADMIN }), [member('Ann Lee')])
    const email = () => wrapper.get<HTMLInputElement>('#add-email').element.value
    const role = () => wrapper.get<HTMLSelectElement>('#add-role').element.value
    const press = async (text: string) => {
      await dialogButton(wrapper, text)!.trigger('click')
      await flushPromises()
    }
    const addMember = async () => {
      await pageButton(wrapper, 'Add member')!.trigger('click')
      await flushPromises()
    }
    await addMember()
    await wrapper.get('#add-email').setValue('ann@acme.example')
    await wrapper.get('#add-role').setValue('viewer')

    // Cancel in the dialog Back filled.
    await press('Add current acme member')
    await press('Back')
    expect([email(), role()]).toEqual(['ann@acme.example', 'viewer'])
    await press('Cancel')
    await addMember()
    expect([email(), role()]).toEqual(['', 'member'])

    // Cancel in the picker.
    await wrapper.get('#add-email').setValue('ann@acme.example')
    await wrapper.get('#add-role').setValue('viewer')
    await press('Add current acme member')
    await press('Cancel')
    await addMember()
    expect([email(), role()]).toEqual(['', 'member'])
  })

  it('opens Access review from the ⋯ menu', async () => {
    const { router } = await mountAt(project({ allowed_actions: ADMIN }), [member('Ann Lee')])

    document
      .querySelector<HTMLButtonElement>('button[aria-label="More actions for ERP rollout"]')!
      .click()
    await flushPromises()
    const items = [...document.querySelectorAll<HTMLElement>('[role=menuitem]')]
    expect(items.map((li) => li.textContent!.trim())).toEqual(['Access review'])
    items[0]!.querySelector<HTMLElement>('[data-pc-section=itemcontent]')!.click()
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('project-access')
    expect(router.currentRoute.value.params.key).toBe('ERP')
  })

  it('adds by email with join_org once an account from outside the org is confirmed (DL-78)', async () => {
    const { wrapper } = await mountAt(project({ allowed_actions: ADMIN }), [member('Ann Lee')])
    const post = vi
      .spyOn(client, 'POST')
      .mockResolvedValueOnce(
        validationFailed([
          {
            loc: ['body', 'email'],
            message: "This person isn't in the organization. Confirm to add them to it too.",
            type: 'outside_org',
          },
        ]),
      )
      .mockResolvedValue(ok(member('Out Side'), 201))
    await pageButton(wrapper, 'Add member')!.trigger('click')
    await flushPromises()
    await wrapper.get('#add-email').setValue('out@else.example')
    await wrapper.get('#add-role').setValue('member')
    await openDialog(wrapper).get('form').trigger('submit')
    await flushPromises()

    await dialogButton(wrapper, 'Add member')!.trigger('click')
    await flushPromises()
    await button(wrapper, 'Add to both')!.trigger('click')
    await flushPromises()

    expect(post.mock.calls.map((c) => (c[1] as { body: unknown }).body)).toEqual([
      { email: 'out@else.example', role: 'member' },
      { email: 'out@else.example', role: 'member', join_org: true },
    ])
    expect(wrapper.text()).toContain('out@else.example added to the project.')
  })

  it('sends the export-control confirmation with an add by email on an export-controlled project', async () => {
    const { wrapper } = await mountAt(
      project({ allowed_actions: ADMIN, restriction_categories: ['export_controlled'] }),
      [member('Ann Lee')],
    )
    const post = vi.spyOn(client, 'POST').mockResolvedValue(ok(member('Out Side'), 201))
    await pageButton(wrapper, 'Add member')!.trigger('click')
    await flushPromises()
    await wrapper.get('#add-email').setValue('out@else.example')
    await openDialog(wrapper).get('form').trigger('submit')
    await flushPromises()

    await openDialog(wrapper).get('input[type=checkbox]').setValue(true)
    await dialogButton(wrapper, 'Add member')!.trigger('click')
    await flushPromises()

    expect((post.mock.calls[0]![1] as { body: unknown }).body).toEqual({
      email: 'out@else.example',
      role: 'member',
      export_control_confirmed: true,
    })
  })

  it('changes a role and removes a member with no projects option (DL-71)', async () => {
    const { wrapper } = await mountAt(project({ allowed_actions: ADMIN }), [
      member('Ann Lee', { allowed_actions: ['project_member.manage'] }),
    ])
    const patch = vi.spyOn(client, 'PATCH').mockResolvedValue(ok(member('Ann Lee')))
    const del = vi.spyOn(client, 'DELETE').mockResolvedValue(noContent())

    await rowAction(wrapper, 0, 'Change role')
    await wrapper.get('#role-change').setValue('viewer')
    await openDialog(wrapper).get('form').trigger('submit')
    await flushPromises()
    expect(patch).toHaveBeenCalledWith('/api/projects/{key}/members/{user_id}', {
      params: { path: { key: 'ERP', user_id: 'u-ann' } },
      body: { role: 'viewer' },
    })

    await rowAction(wrapper, 0, 'Remove from project')
    expect(openDialog(wrapper).get('h2').text()).toBe('Remove Ann Lee from the project?')
    expect(openDialog(wrapper).find('input[type=checkbox]').exists()).toBe(false)
    await openDialog(wrapper).get('form').trigger('submit')
    await flushPromises()
    expect(del).toHaveBeenCalledWith('/api/projects/{key}/members/{user_id}', {
      params: { path: { key: 'ERP', user_id: 'u-ann' } },
    })
  })

  it('an admin who steps down loses the admin controls, with focus on the h1, not <body> (UI-FRM-14)', async () => {
    const casey = member('Casey Cole', {
      user_id: me().user.id,
      role: 'admin',
      allowed_actions: ['project_member.manage'],
    })
    const { wrapper } = await mountAt(
      project({ allowed_actions: ADMIN }),
      [casey],
      [project({ allowed_actions: ['project.view'] })],
    )
    vi.spyOn(client, 'PATCH').mockImplementation((() => {
      Object.assign(casey, { role: 'member', allowed_actions: [] })
      return Promise.resolve(ok(casey))
    }) as never)

    await rowAction(wrapper, 0, 'Change role')
    await wrapper.get('#role-change').setValue('member')
    await openDialog(wrapper).get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain("Casey Cole's role changed.")
    expect(pageButton(wrapper, 'Add member')).toBeUndefined()
    expect(document.activeElement).toBe(wrapper.get('h1').element)
  })

  it('reloads the project, the list, and /me after a 403 in a dialog, dropping what is gone (UI-FRM-7)', async () => {
    const { wrapper, get } = await mountAt(
      project({ allowed_actions: ADMIN }),
      [member('Ann Lee', { allowed_actions: ['project_member.manage'] })],
      [project({ allowed_actions: ['project.view'] })],
    )
    vi.spyOn(client, 'DELETE').mockResolvedValue(
      failed(403, { code: 'forbidden', message: '', details: {} }),
    )
    const reads = () => get.mock.calls.filter((c) => c[0] === '/api/projects/{key}').length
    const lists = () => get.mock.calls.filter((c) => c[0] === '/api/projects/{key}/members').length
    const [readsBefore, listsBefore] = [reads(), lists()]

    await rowAction(wrapper, 0, 'Remove from project')
    await openDialog(wrapper).get('form').trigger('submit')
    await flushPromises()

    expect(reads()).toBe(readsBefore + 1)
    expect(lists()).toBe(listsBefore + 1)
    expect(get).toHaveBeenCalledWith('/api/auth/me')
    expect(pageButton(wrapper, 'Add member')).toBeUndefined()
  })

  it('moves focus to the not-found h1 when a refused action takes the project away, on the first page of a visit (TD-90)', async () => {
    const { wrapper, get } = await mountAt(project({ allowed_actions: ADMIN }), [
      member('Ann Lee', { allowed_actions: ['project_member.manage'] }),
    ])
    // The project read is now a 404; everything else answers as before.
    const before = get.getMockImplementation() as (path: string, init?: unknown) => unknown
    get.mockImplementation(((path: string, init?: unknown) =>
      path === '/api/projects/{key}'
        ? Promise.resolve(failed(404, { code: 'not_found', message: '', details: {} }))
        : before(path, init)) as never)
    vi.spyOn(client, 'DELETE').mockResolvedValue(
      failed(403, { code: 'forbidden', message: '', details: {} }),
    )

    await rowAction(wrapper, 0, 'Remove from project')
    await openDialog(wrapper).get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.get('h1').text()).toBe('Page not found')
    expect(document.activeElement).toBe(wrapper.get('h1').element)
    expect(document.title).toBe('Page not found · Waterline')
  })

  it("is the not-found page for a project the user can't see (UI-FBK-14)", async () => {
    vi.spyOn(client, 'GET').mockResolvedValue(
      failed(404, { code: 'not_found', message: '', details: {} }),
    )
    useCurrentUserStore().me = me()
    const router = createRouter({
      history: createMemoryHistory(),
      routes: withTrailRoutes([
        { path: '/', name: 'my-work', component: Page },
        { path: '/status', name: 'status', component: Page },
        {
          path: '/:orgSlug/projects/:key/members',
          name: 'project-members',
          component: ProjectMembersView,
          meta: { settlesItself: true },
        },
      ]),
    })
    installRouteFocus(router)
    await router.push('/acme/projects/NOPE/members')
    const wrapper = mount(
      { template: '<main><RouterView /></main>' },
      { global: { plugins: [router, PrimeVue] }, attachTo: document.body },
    )
    await flushPromises()

    expect(wrapper.get('h1').text()).toBe('Page not found')
    expect(wrapper.find('table').exists()).toBe(false)
  })

  it('sends the export-control confirmation, and no join_org, when creating an account for an export-controlled project', async () => {
    const { wrapper } = await mountAt(
      project({ allowed_actions: ADMIN, restriction_categories: ['export_controlled'] }),
      [member('Ann Lee')],
    )
    const post = vi.spyOn(client, 'POST').mockResolvedValue(ok(member('Jane Doe'), 201))
    await pageButton(wrapper, 'Add member')!.trigger('click')
    await flushPromises()
    await wrapper.get('#add-email').setValue('new@acme.example')
    await openDialog(wrapper).get('form').trigger('submit')
    await flushPromises()
    await wrapper.get('#add-name').setValue('Jane Doe')
    await wrapper.get('#add-username').setValue('jane-doe')
    await wrapper.get('#add-password').setValue('fake-fake-fake-01')
    await openDialog(wrapper).get('input[type=checkbox]').setValue(true)

    await openDialog(wrapper).get('form').trigger('submit')
    await flushPromises()

    expect(post).toHaveBeenCalledWith('/api/projects/{key}/members/new', {
      params: { path: { key: 'ERP' } },
      body: {
        email: 'new@acme.example',
        name: 'Jane Doe',
        username: 'jane-doe',
        password: 'fake-fake-fake-01',
        role: 'member',
        export_control_confirmed: true,
      },
    })
  })

  it('keeps the picker open with its alert after a 403 reload takes Add member away, then focuses the h1 (UI-FRM-14)', async () => {
    const { wrapper, get } = await mountAt(
      project({ allowed_actions: ADMIN }),
      [member('Casey Cole')],
      [project({ allowed_actions: ['project.view'] })],
    )
    vi.spyOn(client, 'POST').mockResolvedValue(
      failed(403, { code: 'forbidden', message: '', details: {} }),
    )
    const reads = () => get.mock.calls.filter((c) => c[0] === '/api/projects/{key}').length
    const before = reads()
    // A real click focuses the button, which the dialog remembers as its opener.
    pageButton(wrapper, 'Add member')!.element.focus()
    await pageButton(wrapper, 'Add member')!.trigger('click')
    await flushPromises()
    await dialogButton(wrapper, 'Add current acme member')!.trigger('click')
    await flushPromises()
    await choosePerson('add-member-person', 'ann')

    await openDialog(wrapper).get('form').trigger('submit')
    await flushPromises()

    expect(reads()).toBe(before + 1)
    expect(pageButton(wrapper, 'Add member')).toBeUndefined()
    expect(openDialog(wrapper).get('h2').text()).toBe('Add member')
    expect(document.activeElement?.closest('[role="alert"]')).not.toBeNull()
    await openDialog(wrapper)
      .findAll('button')
      .find((b) => b.text() === 'Cancel')!
      .trigger('click')
    await flushPromises()
    expect(document.activeElement?.tagName).toBe('H1')
  })

  it('shows the confirmation in the open dialog once a refusal says the project became export-controlled (DL-116)', async () => {
    const { wrapper } = await mountAt(
      project({ allowed_actions: ADMIN }),
      [member('Ann Lee')],
      [project({ allowed_actions: ADMIN, restriction_categories: ['export_controlled'] })],
    )
    vi.spyOn(client, 'POST').mockResolvedValue(
      validationFailed([
        {
          loc: ['body', 'export_control_confirmed'],
          message: 'Confirm the person is authorized for export-controlled data.',
          type: 'confirmation_required',
        },
      ]),
    )
    await pageButton(wrapper, 'Add member')!.trigger('click')
    await flushPromises()
    await wrapper.get('#add-email').setValue('out@else.example')
    await openDialog(wrapper).get('form').trigger('submit')
    await flushPromises()
    expect(openDialog(wrapper).find('input[type=checkbox]').exists()).toBe(false)

    await dialogButton(wrapper, 'Add member')!.trigger('click')
    await flushPromises()

    expect(openDialog(wrapper).find('input[type=checkbox]').exists()).toBe(true)
    expect(dialogButton(wrapper, 'Add member')!.attributes('aria-disabled')).toBe('true')
  })

  it('adds without the confirmation once a refusal says export control was removed (DL-116)', async () => {
    const { wrapper } = await mountAt(
      project({ allowed_actions: ADMIN, restriction_categories: ['export_controlled'] }),
      [member('Ann Lee')],
      [project({ allowed_actions: ADMIN })],
    )
    const post = vi
      .spyOn(client, 'POST')
      .mockResolvedValueOnce(
        validationFailed([
          {
            loc: ['body', 'export_control_confirmed'],
            message: 'No export-control confirmation is needed here.',
            type: 'confirmation_not_needed',
          },
        ]),
      )
      .mockResolvedValue(ok(member('Out Side'), 201))
    await pageButton(wrapper, 'Add member')!.trigger('click')
    await flushPromises()
    await wrapper.get('#add-email').setValue('out@else.example')
    await openDialog(wrapper).get('form').trigger('submit')
    await flushPromises()
    await openDialog(wrapper).get('input[type=checkbox]').setValue(true)
    await dialogButton(wrapper, 'Add member')!.trigger('click')
    await flushPromises()
    expect(openDialog(wrapper).find('input[type=checkbox]').exists()).toBe(false)

    await dialogButton(wrapper, 'Add member')!.trigger('click')
    await flushPromises()

    expect((post.mock.calls[1]![1] as { body: unknown }).body).toEqual({
      email: 'out@else.example',
      role: 'member',
    })
    expect(wrapper.text()).toContain('out@else.example added to the project.')
  })
})
