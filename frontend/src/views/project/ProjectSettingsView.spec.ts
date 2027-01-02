import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { client } from '@/api/client'
import { installRouteFocus } from '@/app/routeFocus'
import type { components } from '@/api/schema'
import { useCurrentOrgStore } from '@/stores/currentOrg'
import { useCurrentUserStore } from '@/stores/currentUser'
import { expectNoA11yViolations } from '@/test/a11y'
import { failed, me, noContent, ok, validationFailed } from '@/test/api'
import { stubDialog } from '@/test/overlay'
import { choosePerson, openPicker, pickerOptions, typeInPicker } from '@/test/picker'
import { project } from '@/test/projects'
import { listPage } from '@/test/workspace'
import { withTrailRoutes } from '@/test/router'
import { settingsTabs, trail } from '@/test/trail'

import ProjectSettingsView from './ProjectSettingsView.vue'

type Action = components['schemas']['Action']
type Project = components['schemas']['ProjectRead']

const Page = { template: '<h1>page</h1>' }

const ME = me().user
const LEAD = '0190f0a0-0000-7000-8000-0000000000d1'
const ADMIN: Action[] = [
  'project.view',
  'project.update',
  'project.raise_restriction',
  'project.lower_restriction',
]
const GUIDANCE: components['schemas']['ModuleGuidance'] = {
  modules: [
    // As though both had shipped, so they can be turned off (DL-136); `raid` hasn't.
    { module: 'sprints', note: 'Plan work in sprints.', available: true },
    { module: 'github', note: 'Link pull requests.', available: true },
    { module: 'raid', note: 'Track risks and issues.', available: false },
  ],
  types: [
    { type: 'software', recommended: ['sprints', 'github'] },
    { type: 'erp', recommended: [] },
    { type: 'general', recommended: [] },
  ],
}

function member(name: string, overrides: Partial<components['schemas']['ProjectMemberRead']> = {}) {
  const handle = name.toLowerCase().split(' ')[0]!
  return {
    user_id: `u-${handle}`,
    email: `${handle}@acme.example`,
    username: handle,
    name,
    role: 'member' as const,
    is_active: true,
    allowed_actions: [],
    ...overrides,
  }
}

const MEMBERS = [
  member('Liam Lead', { user_id: LEAD }),
  member('Ann Lee'),
  member('Casey Cole', { user_id: ME.id, role: 'admin' }),
]

// As shipped today: no module has.
const NONE_SHIPPED: typeof GUIDANCE = {
  ...GUIDANCE,
  modules: GUIDANCE.modules.map((m) => ({ ...m, available: false })),
}

/** Mounts the page for `shown`; each later GET of the project answers with `next` if given. A
 * search of the members finds them by name. */
async function mountAt(shown: Project, next: Project[] = [], guidance = GUIDANCE) {
  useCurrentUserStore().me = me()
  const answers = [shown, ...next]
  const get = vi.spyOn(client, 'GET').mockImplementation(((
    path: string,
    init?: { params?: { query?: { q?: string } } },
  ) => {
    if (path === '/api/module-guidance') return Promise.resolve(ok(guidance))
    if (path === '/api/projects/{key}/members') {
      const q = (init?.params?.query?.q ?? '').toLowerCase()
      const found = MEMBERS.filter((m) => m.name.toLowerCase().includes(q))
      return Promise.resolve(ok(listPage(found, found.length)))
    }
    return Promise.resolve(ok(answers.length > 1 ? answers.shift()! : answers[0]!))
  }) as never)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: withTrailRoutes([
      { path: '/', name: 'my-work', component: Page },
      { path: '/status', name: 'status', component: Page },
      { path: '/:orgSlug/projects/:key/members', name: 'project-members', component: Page },
      { path: '/:orgSlug/projects/:key/activity', name: 'project-activity', component: Page },
      { path: '/:orgSlug/projects/:key/trash', name: 'project-trash', component: Page },
      { path: '/:orgSlug/projects/:key', name: 'project-home', component: Page },
      {
        path: '/:orgSlug/projects/:key/settings',
        name: 'project-settings',
        component: ProjectSettingsView,
        meta: { settlesItself: true },
      },
    ]),
  })
  installRouteFocus(router)
  await router.push(`/acme/projects/${shown.key}/settings`)
  const wrapper = mount(
    { template: '<main><RouterView :key="$route.path" /></main>' },
    { global: { plugins: [router, PrimeVue] }, attachTo: document.body },
  )
  await flushPromises()
  return { wrapper, get }
}

type Wrapper = Awaited<ReturnType<typeof mountAt>>['wrapper']

// By the start of its text: a blocked Save's hidden reason follows its label.
const button = (wrapper: Wrapper, text: string) =>
  wrapper.findAll('button').find((b) => b.text().startsWith(text))!
/** The text a button's `aria-describedby` points at. */
const reason = (wrapper: Wrapper, text: string) =>
  document.getElementById(button(wrapper, text).attributes('aria-describedby') ?? '')
/** How often the page has the reason, shown or not: once in each blocked Save. */
const said = (wrapper: Wrapper) => wrapper.text().split('No changes to save').length - 1
const LEAD_ID = 'project-settings-lead-id'
const lead = () => document.getElementById(LEAD_ID) as HTMLInputElement
const memberSearches = (get: { mock: { calls: unknown[][] } }) =>
  get.mock.calls.filter((call) => call[0] === '/api/projects/{key}/members')
/** The members refused from now on (403); everything else answers as before. */
function refuseMembers(get: Awaited<ReturnType<typeof mountAt>>['get']) {
  const answer = get.getMockImplementation()! as (...args: unknown[]) => unknown
  get.mockImplementation(((...args: unknown[]) =>
    args[0] === '/api/projects/{key}/members'
      ? Promise.resolve(failed(403, { code: 'forbidden', message: 'Forbidden.', details: {} }))
      : answer(...args)) as never)
}
const body = (spy: { mock: { calls: unknown[][] } }, index = 0) =>
  (spy.mock.calls[index] as [string, { body: Record<string, unknown> }])[1].body
const dialogs = (wrapper: Wrapper) => wrapper.findAll('dialog')
const openDialog = (wrapper: Wrapper) =>
  dialogs(wrapper).find((d) => d.attributes('open') !== undefined)

async function submitForm(wrapper: Wrapper, index: number) {
  await wrapper.findAll('form')[index]!.trigger('submit')
  await flushPromises()
}

beforeEach(() => {
  setActivePinia(createPinia())
  stubDialog()
})
afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})
enableAutoUnmount(afterEach)

describe('ProjectSettingsView', () => {
  it('shows the project settings tabs with General current', async () => {
    await mountAt(
      project({ allowed_actions: [...ADMIN, 'project.view_activity', 'requirement.view'] }),
    )

    expect(settingsTabs()).toEqual([
      ['General', '/acme/projects/ERP/settings', 'page'],
      ['Members', '/acme/projects/ERP/members', null],
      ['Activity', '/acme/projects/ERP/activity', null],
      ['Trash', '/acme/projects/ERP/trash', null],
    ])
  })

  // R0f.1: Tasks' look (`PageTabs`), not the smaller one these had.
  it("draws its tabs as Tasks' views are, the strip pulled up to the header", async () => {
    const { wrapper } = await mountAt(project({ allowed_actions: ADMIN }))

    const nav = wrapper.get('nav[aria-label="Project settings"]')
    expect(nav.classes()).toEqual(expect.arrayContaining(['-mt-3', 'flex-wrap', 'gap-x-4']))
    expect(nav.get('a[aria-current=page]').classes()).toEqual(
      expect.arrayContaining(['px-3', 'pb-3', 'text-lg', 'border-b-3', 'border-accent']),
    )
  })

  it.each([
    ['none, on My work', null],
    ['another', project({ id: 'another', key: 'PORTAL' })],
  ])('leaves the project selected since when a late save answers: %s (R13.1)', async (_, next) => {
    const shown = project({ allowed_actions: ADMIN })
    const { wrapper } = await mountAt(shown)
    let answer!: (r: ReturnType<typeof ok>) => void
    const patch = vi
      .spyOn(client, 'PATCH')
      .mockReturnValue(
        new Promise((resolve) => (answer = resolve)) as ReturnType<typeof client.PATCH>,
      )
    await wrapper.get('#project-settings-name').setValue('Billing')
    wrapper.get('#project-settings-name').element.closest('form')!.requestSubmit()
    await flushPromises()
    expect(patch).toHaveBeenCalledOnce()
    wrapper.unmount()
    const nav = useCurrentOrgStore()
    if (next) nav.select(next)
    else nav.clearProject()

    answer(ok({ ...shown, name: 'Billing' }))
    await flushPromises()

    expect(nav.project).toEqual(next)
  })

  it('blocks Save restriction until the restriction changes (UI-TOK-10)', async () => {
    const { wrapper } = await mountAt(project({ allowed_actions: ADMIN }))
    const blocked = () => button(wrapper, 'Save restriction').attributes('aria-disabled') === 'true'

    expect(blocked()).toBe(true)
    // Its description, in the tooltip only: not on the page at rest (R0f.2, DL-486).
    expect(reason(wrapper, 'Save restriction')?.textContent).toBe('No changes to save')
    expect(reason(wrapper, 'Save restriction')!.hidden).toBe(true)
    expect(said(wrapper)).toBe(2)

    await wrapper.get('input[type=radio][value=confidential]').setValue(true)
    expect(blocked()).toBe(false)
    expect(button(wrapper, 'Save restriction').attributes('aria-describedby')).toBeUndefined()
    // Save settings' alone.
    expect(said(wrapper)).toBe(1)
  })

  it('blocks Save restriction for the restriction as loaded, and again once a change is saved', async () => {
    const shown = project({ restriction_level: 'confidential', allowed_actions: ADMIN })
    const { wrapper } = await mountAt(shown)
    vi.spyOn(client, 'PUT').mockResolvedValue(
      ok(project({ ...shown, restriction_level: 'internal' })),
    )
    const blocked = () => button(wrapper, 'Save restriction').attributes('aria-disabled') === 'true'
    expect(blocked()).toBe(true)

    await wrapper.get('input[type=radio][value=internal]').setValue(true)
    expect(blocked()).toBe(false)
    await submitForm(wrapper, 1)

    expect(wrapper.text()).toContain('Restriction saved.')
    expect(blocked()).toBe(true)
  })

  it('blocks Save until a field changes', async () => {
    const shown = project({ allowed_actions: ADMIN })
    const { wrapper } = await mountAt(shown)
    vi.spyOn(client, 'PATCH').mockResolvedValue(ok(project({ ...shown, name: 'Billing' })))
    const blocked = () => button(wrapper, 'Save settings').attributes('aria-disabled') === 'true'

    expect(blocked()).toBe(true)
    // Its description, in the tooltip only: not on the page at rest (R0f.2, DL-486).
    expect(reason(wrapper, 'Save settings')?.textContent).toBe('No changes to save')
    expect(reason(wrapper, 'Save settings')!.hidden).toBe(true)
    expect(said(wrapper)).toBe(2)

    await wrapper.get('#project-settings-name').setValue('Billing')
    expect(blocked()).toBe(false)
    // Save restriction's alone.
    expect(said(wrapper)).toBe(1)
    expect(button(wrapper, 'Save settings').attributes('aria-describedby')).toBeUndefined()

    await wrapper.get('#project-settings-name').setValue(shown.name)
    expect(blocked()).toBe(true)

    await wrapper.get('#project-settings-name').setValue('Billing')
    await submitForm(wrapper, 0)
    expect(wrapper.text()).toContain('Settings saved.')
    expect(blocked()).toBe(true)
  })

  it('has no Status hint (R12.2)', async () => {
    const { wrapper } = await mountAt(project({ allowed_actions: ADMIN }))

    expect(wrapper.text()).not.toContain('For information only')
  })

  it('fills the details from the project, saves them, and says so', async () => {
    const shown = project({
      type: 'software',
      enabled_modules: ['sprints'],
      allowed_actions: ADMIN,
    })
    const { wrapper } = await mountAt(shown)
    const patch = vi
      .spyOn(client, 'PATCH')
      .mockResolvedValue(ok(project({ ...shown, name: 'Billing', status: 'on_hold' })))

    expect(wrapper.get('h1').text()).toBe('ERP rollout settings')
    // Its trail (DL-327, UI-SHL-14).
    expect(trail()).toEqual({
      links: [
        ['Acme Manufacturing', '/acme/projects'],
        ['ERP rollout', '/acme/projects/ERP'],
        ['Settings', '/acme/projects/ERP/settings'],
      ],
      current: 'General',
    })
    expect(document.title).toBe('ERP settings · Waterline')
    expect(wrapper.get<HTMLInputElement>('#project-settings-name').element.value).toBe(
      'ERP rollout',
    )
    await expectNoA11yViolations(wrapper)

    await wrapper.get('#project-settings-name').setValue('Billing')
    await wrapper.get('#project-settings-status').setValue('on_hold')
    await submitForm(wrapper, 0)

    // Only what changed, so another admin's change to the rest stands (TD-56).
    expect(body(patch)).toEqual({ name: 'Billing', status: 'on_hold' })
    expect(wrapper.text()).toContain('Settings saved.')
    expect(wrapper.get('h1').text()).toBe('Billing settings')
    expect(useCurrentOrgStore().project?.name).toBe('Billing')
  })

  // UI-FRM-12. Bug: only the first page of members offered, or the pick never sent.
  it('finds a lead by searching the members', async () => {
    const shown = project({ allowed_actions: ADMIN })
    const { wrapper, get } = await mountAt(shown)
    const patch = vi
      .spyOn(client, 'PATCH')
      .mockResolvedValue(ok(project({ ...shown, lead_id: 'u-ann', lead_name: 'Ann Lee' })))
    // The project's read has no email for its lead: by name alone.
    expect(lead().value).toBe('Liam Lead')
    expect(wrapper.get(`label[for="${LEAD_ID}"]`).text()).toBe('Lead')

    await typeInPicker(LEAD_ID, 'ann')
    expect(pickerOptions(LEAD_ID)).toEqual(['Ann Lee (ann@acme.example)'])
    expect(memberSearches(get).at(-1)![1]).toEqual({
      params: { path: { key: 'ERP' }, query: { limit: 20, offset: 0, q: 'ann' } },
    })
    await expectNoA11yViolations(wrapper)
    await choosePerson(LEAD_ID, 'ann')
    expect(lead().value).toBe('Ann Lee (ann@acme.example)')
    await submitForm(wrapper, 0)

    expect(body(patch)).toEqual({ lead_id: 'u-ann' })
    expect(wrapper.text()).toContain('Settings saved.')
    expect(wrapper.get('header').text()).toContain('Lead: Ann Lee')
  })

  it('clearing the lead saves none', async () => {
    const shown = project({ allowed_actions: ADMIN })
    const { wrapper } = await mountAt(shown)
    const patch = vi
      .spyOn(client, 'PATCH')
      .mockResolvedValue(
        ok(project({ ...shown, lead_id: null, lead_name: null, lead_is_active: null })),
      )
    expect(wrapper.text()).toContain('Who to ask about the project. It gives no extra permissions.')

    await typeInPicker(LEAD_ID, '')
    expect(wrapper.text()).toContain(
      'This project has no lead. Name one of its members, so people know who to ask about it.',
    )
    await submitForm(wrapper, 0)

    expect(body(patch)).toEqual({ lead_id: null })
    expect(wrapper.text()).toContain('Settings saved.')
    expect(lead().value).toBe('')
  })

  // R0f.7, TD-172. Bug: a name half typed over the lead, and the page already says there is none.
  describe("the lead's help", () => {
    const NONE =
      'This project has no lead. Name one of its members, so people know who to ask about it.'
    const help = (wrapper: Wrapper) => wrapper.get(`#${LEAD_ID}-help`).text()

    it("the lead's help says how to have none, and doesn't say there's none while a name is typed", async () => {
      const { wrapper } = await mountAt(project({ allowed_actions: ADMIN }))
      const active =
        'Who to ask about the project. It gives no extra permissions. Empty for no lead.'
      expect(help(wrapper)).toBe(active)

      await typeInPicker(LEAD_ID, 'ann')
      expect(help(wrapper)).toBe(active)

      await typeInPicker(LEAD_ID, '')
      expect(help(wrapper)).toBe(NONE)

      // Typed again from the emptied field: still the saved lead's.
      await typeInPicker(LEAD_ID, 'ann')
      expect(help(wrapper)).toBe(active)
    })

    it("stays a deactivated lead's while a name is typed", async () => {
      const { wrapper } = await mountAt(
        project({
          lead_id: 'u-dee',
          lead_name: 'Dee Gone',
          lead_is_active: false,
          allowed_actions: ADMIN,
        }),
      )

      await typeInPicker(LEAD_ID, 'ann')
      expect(help(wrapper)).toBe('Dee Gone is deactivated. Name an active member to replace them.')

      await typeInPicker(LEAD_ID, '')
      expect(help(wrapper)).toBe(NONE)
    })

    it('says there is none while a name is typed on a project with no lead', async () => {
      const { wrapper } = await mountAt(
        project({ lead_id: null, lead_name: null, lead_is_active: null, allowed_actions: ADMIN }),
      )

      await typeInPicker(LEAD_ID, 'ann')
      expect(help(wrapper)).toBe(NONE)

      // One chosen, not saved yet.
      await choosePerson(LEAD_ID, 'ann')
      expect(help(wrapper)).toBe(
        'Who to ask about the project. It gives no extra permissions. Empty for no lead.',
      )
    })
  })

  it("keeps a deactivated lead until it's changed", async () => {
    const shown = project({
      lead_id: 'u-dee',
      lead_name: 'Dee Gone',
      lead_is_active: false,
      allowed_actions: ADMIN,
    })
    const { wrapper } = await mountAt(shown)
    const patch = vi.spyOn(client, 'PATCH').mockResolvedValue(ok(shown))
    const help = 'Dee Gone is deactivated. Name an active member to replace them.'

    expect(lead().value).toBe('Dee Gone')
    expect(wrapper.text()).toContain(help)
    expect(wrapper.get('header').text()).toContain('Deactivated')

    // Another field saved: they stay the lead, which isn't sent (DL-296).
    await wrapper.get('#project-settings-name').setValue('Billing')
    await submitForm(wrapper, 0)
    expect(body(patch)).toEqual({ name: 'Billing' })
    expect(lead().value).toBe('Dee Gone')

    await choosePerson(LEAD_ID, 'ann')
    expect(wrapper.text()).not.toContain(help)
    await submitForm(wrapper, 0)
    expect(body(patch, 1)).toEqual({ lead_id: 'u-ann' })
  })

  // Bug: every page of members fetched whenever Settings opens.
  it('asks for no members until the field is used', async () => {
    const { get } = await mountAt(
      project({ lead_id: null, lead_name: null, lead_is_active: null, allowed_actions: ADMIN }),
    )
    expect(memberSearches(get)).toHaveLength(0)

    expect(await openPicker(LEAD_ID)).toEqual([
      'Liam Lead (liam@acme.example)',
      'Ann Lee (ann@acme.example)',
      'Casey Cole (casey@acme.example)',
    ])
    expect(memberSearches(get)).toHaveLength(1)
  })

  // Bug: the saved values compared with the person picked (their email too), so the lead chosen
  // again counts as a change.
  it('blocks Save again when the saved lead is chosen again', async () => {
    const { wrapper } = await mountAt(project({ allowed_actions: ADMIN }))
    const blocked = () => button(wrapper, 'Save settings').attributes('aria-disabled') === 'true'

    await choosePerson(LEAD_ID, 'ann')
    expect(blocked()).toBe(false)
    await choosePerson(LEAD_ID, 'liam')

    expect(lead().value).toBe('Liam Lead (liam@acme.example)')
    expect(blocked()).toBe(true)
  })

  it('reads the project again when a lead search is refused, keeping what was typed', async () => {
    const shown = project({ allowed_actions: ADMIN })
    const { wrapper, get } = await mountAt(shown, [project({ ...shown, name: 'Renamed' })])
    const reads = () => get.mock.calls.filter((c) => c[0] === '/api/projects/{key}').length
    const before = reads()
    refuseMembers(get)
    await wrapper.get('#project-settings-description').setValue('Typed description')

    await typeInPicker(LEAD_ID, 'ann')

    expect(reads()).toBe(before + 1)
    expect(wrapper.get('h1').text()).toBe('Renamed settings')
    expect(wrapper.get<HTMLTextAreaElement>('#project-settings-description').element.value).toBe(
      'Typed description',
    )
    expect(lead().value).toBe('ann')
    expect(wrapper.text()).toContain("Couldn't search. Type again to try again.")
  })

  // UI-FBK-13. Bug: focus lost on the body, the field that held it gone with the form.
  it('puts focus on the h1 when a refused lead search took the edit away', async () => {
    const { wrapper, get } = await mountAt(project({ allowed_actions: ADMIN }), [
      project({ allowed_actions: ['project.view', 'project.raise_restriction'] }),
    ])
    refuseMembers(get)

    await typeInPicker(LEAD_ID, 'ann')

    expect(wrapper.find('#project-settings-name').exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.get('h1').element)
  })

  // S4-C21, lost once in S5-C0b. Bug: a chosen "Name (email)" cut off at 20rem.
  it('gives the lead the whole width of the field', async () => {
    await mountAt(project({ allowed_actions: ADMIN }))

    const field = document.getElementById(LEAD_ID)!.closest('.p-autocomplete')!
    expect(field.className).toContain('max-w-full')
  })

  // S5-C0b's review. Bug: the first reload's end unmarked the second as ours, so its answer refilled
  // the forms over what was typed.
  it('keeps what was typed through two refused lead searches, the reloads overlapping', async () => {
    const shown = project({ allowed_actions: ADMIN })
    const { wrapper, get } = await mountAt(shown)
    refuseMembers(get)
    const answers: (() => void)[] = []
    const refuse = get.getMockImplementation()! as (...args: unknown[]) => unknown
    get.mockImplementation(((...args: unknown[]) =>
      args[0] === '/api/projects/{key}'
        ? new Promise((resolve) => answers.push(() => resolve(ok(shown))))
        : refuse(...args)) as never)
    const description = () =>
      wrapper.get<HTMLTextAreaElement>('#project-settings-description').element.value
    await wrapper.get('#project-settings-description').setValue('Typed description')

    await typeInPicker(LEAD_ID, 'ann')
    await typeInPicker(LEAD_ID, 'anne')
    expect(answers).toHaveLength(2)
    for (const answer of answers) {
      answer()
      await flushPromises()
    }

    expect(description()).toBe('Typed description')
  })

  // S5-C0b's reviews. Bug: focus taken from the control the user had moved on to.
  it('leaves focus where the user moved it when a refused lead search takes the edit away', async () => {
    const { wrapper, get } = await mountAt(project({ allowed_actions: ADMIN }), [
      project({ allowed_actions: ['project.view', 'project.raise_restriction'] }),
    ])
    const tab = wrapper.get<HTMLElement>('nav[aria-label="Project settings"] a').element
    refuseMembers(get)
    const refuse = get.getMockImplementation()! as (...args: unknown[]) => unknown
    get.mockImplementation(((...args: unknown[]) => {
      if (args[0] === '/api/projects/{key}/members') tab.focus()
      return refuse(...args)
    }) as never)

    await typeInPicker(LEAD_ID, 'ann')

    expect(wrapper.find('#project-settings-name').exists()).toBe(false)
    expect(document.activeElement).toBe(tab)
  })

  it("shows the server's 422 under the lead and focuses it", async () => {
    const { wrapper } = await mountAt(project({ allowed_actions: ADMIN }))
    vi.spyOn(client, 'PATCH').mockResolvedValue(
      validationFailed([
        {
          loc: ['body', 'lead_id'],
          message: 'This account is deactivated.',
          type: 'account_inactive',
        },
      ]),
    )

    await submitForm(wrapper, 0)

    expect(wrapper.text()).toContain('This account is deactivated.')
    expect(document.activeElement?.id).toBe('project-settings-lead-id')
  })

  describe('Modules, collapsed to one line (Q12c)', () => {
    const modules = () => document.querySelector<HTMLDetailsElement>('details')!

    // The handoff's Package 4 item 5. Bug: the section shown with nothing it can turn on.
    it('is left out until a module has shipped, the rest of the form kept', async () => {
      const { wrapper } = await mountAt(
        project({ enabled_modules: [], allowed_actions: ADMIN }),
        [],
        NONE_SHIPPED,
      )

      expect(document.querySelector('details')).toBeNull()
      expect(wrapper.text()).not.toContain('Modules')
      expect(wrapper.text()).not.toContain('modules')
      expect(wrapper.text()).toContain('Save settings')
      await expectNoA11yViolations(wrapper.element)
    })

    it('shows the modules turned on, and opens on demand', async () => {
      const { wrapper } = await mountAt(
        project({ enabled_modules: ['sprints', 'github'], allowed_actions: ADMIN }),
      )

      expect(modules().open).toBe(false)
      expect(wrapper.get('summary').text()).toBe('Modules Sprints, GitHub Edit')
      // With a module shipped, the type's help speaks of its modules (DL-402).
      expect(wrapper.text()).toContain(
        'Changes the labels and the recommended modules, never the data or the modules turned on.',
      )
      modules().open = true
      modules().dispatchEvent(new Event('toggle'))
      await flushPromises()
      expect(wrapper.get('summary').text()).toBe('Modules Sprints, GitHub')
      // What it says follows the form, before a save.
      await wrapper.get('input[type=checkbox][value=sprints]').setValue(false)
      await wrapper.get('input[type=checkbox][value=github]').setValue(false)
      expect(wrapper.get('summary').text()).toBe('Modules None turned on')
      await expectNoA11yViolations(wrapper)
    })

    it("opens for the server's 422 on the modules, and focuses them", async () => {
      const { wrapper } = await mountAt(project({ allowed_actions: ADMIN }))
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        validationFailed([
          {
            loc: ['body', 'enabled_modules'],
            message: 'This module is not available yet.',
            type: 'module_unavailable',
          },
        ]),
      )
      await wrapper.get('input[type=checkbox][value=github]').setValue(true)

      await submitForm(wrapper, 0)

      expect(modules().open).toBe(true)
      expect(document.activeElement?.id).toBe('project-settings-enabled-modules')
    })

    it('opens for an error on the modules when focus goes to an earlier field', async () => {
      const { wrapper } = await mountAt(project({ allowed_actions: ADMIN }))
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        validationFailed([
          {
            loc: ['body', 'lead_id'],
            message: 'This account is deactivated.',
            type: 'account_inactive',
          },
          {
            loc: ['body', 'enabled_modules'],
            message: 'This module is not available yet.',
            type: 'module_unavailable',
          },
        ]),
      )
      await wrapper.get('input[type=checkbox][value=github]').setValue(true)

      await submitForm(wrapper, 0)

      expect(document.activeElement?.id).toBe('project-settings-lead-id')
      expect(modules().open).toBe(true)
      expect(wrapper.text()).toContain('This module is not available yet.')
    })
  })

  it('gives Save restriction the primary tone, as Save settings (UI-FRM-15: one per form)', async () => {
    const { wrapper } = await mountAt(project({ allowed_actions: ADMIN }))
    // Blocked until changed (UI-TOK-10), so changed first.
    await wrapper.get('input[type=radio][value=confidential]').setValue(true)

    const save = wrapper.findAll('button').find((b) => b.text() === 'Save restriction')!
    expect(save.classes()).toContain('bg-accent')
  })

  it('asks for the name first, focusing it, and sends nothing', async () => {
    const { wrapper } = await mountAt(project({ allowed_actions: ADMIN }))
    const patch = vi.spyOn(client, 'PATCH')

    await wrapper.get('#project-settings-name').setValue('')
    await submitForm(wrapper, 0)

    expect(patch).not.toHaveBeenCalled()
    expect(document.activeElement?.id).toBe('project-settings-name')
  })

  it('warns when a module holding data, or a recommended one, is turned off (design-doc §1.1)', async () => {
    const { wrapper } = await mountAt(
      project({
        type: 'software',
        enabled_modules: ['sprints', 'github'],
        modules_holding_data: ['sprints'],
        allowed_actions: ADMIN,
      }),
    )
    expect(wrapper.text()).not.toContain('Nothing is deleted.')

    await wrapper.get('input[type=checkbox][value=sprints]').setValue(false)
    await wrapper.get('input[type=checkbox][value=github]').setValue(false)

    expect(wrapper.get('#project-settings-module-sprints-warning').text()).toBe(
      "Sprints holds data: turning it off hides that data until it's turned back on. Nothing is deleted.",
    )
    expect(wrapper.get('#project-settings-module-github-warning').text()).toBe(
      'GitHub is recommended for Software projects: turning it off hides its features. Nothing is deleted.',
    )
    expect(wrapper.get('input[type=checkbox][value=sprints]').attributes('aria-describedby')).toBe(
      'project-settings-module-sprints-warning',
    )
  })

  it("shows a module that hasn't shipped as a disabled checkbox, not available yet (DL-136)", async () => {
    const { wrapper } = await mountAt(project({ allowed_actions: ADMIN }))

    const raid = wrapper.get<HTMLInputElement>('input[type=checkbox][value=raid]')
    expect(raid.element.disabled).toBe(true)
    expect(raid.element.labels![0]!.textContent).toContain('Not available yet')
    expect(
      wrapper.get<HTMLInputElement>('input[type=checkbox][value=github]').element.disabled,
    ).toBe(false)
    await expectNoA11yViolations(wrapper)
  })

  it('sends the modules only when they changed, and then alone (TD-56)', async () => {
    const { wrapper } = await mountAt(
      project({ enabled_modules: ['sprints'], allowed_actions: ADMIN }),
    )
    const patch = vi.spyOn(client, 'PATCH').mockResolvedValue(ok(project()))

    await wrapper.get('input[type=checkbox][value=sprints]').setValue(false)
    await submitForm(wrapper, 0)

    expect(body(patch)).toEqual({ enabled_modules: [] })
  })

  it("sends no field another section's save brought in, only what was typed (TD-56)", async () => {
    const shown = project({ status: 'active', allowed_actions: ADMIN })
    const { wrapper } = await mountAt(shown)
    // Another admin put it on hold meanwhile; the restriction save's answer carries that.
    vi.spyOn(client, 'PUT').mockResolvedValue(ok({ ...shown, status: 'on_hold' }))
    const patch = vi.spyOn(client, 'PATCH').mockResolvedValue(ok(shown))
    await wrapper.get('input[type=radio][value=confidential]').setValue(true)
    await submitForm(wrapper, 1)

    await wrapper.get('#project-settings-name').setValue('Billing')
    await submitForm(wrapper, 0)

    expect(body(patch)).toEqual({ name: 'Billing' })
  })

  it('warns about no module that was off, or an unrecommended one without data', async () => {
    const { wrapper } = await mountAt(
      project({ type: 'erp', enabled_modules: ['sprints'], allowed_actions: ADMIN }),
    )

    await wrapper.get('input[type=checkbox][value=sprints]').setValue(false)
    await wrapper.get('input[type=checkbox][value=github]').setValue(true)
    await wrapper.get('input[type=checkbox][value=github]').setValue(false)

    expect(wrapper.find('[id$=-warning]').exists()).toBe(false)
  })

  it("keeps the other form's edits when one form is saved", async () => {
    const shown = project({ allowed_actions: ADMIN })
    const { wrapper } = await mountAt(shown)
    vi.spyOn(client, 'PATCH').mockResolvedValue(ok(shown))

    await wrapper.get('input[type=radio][value=confidential]').setValue(true)
    await submitForm(wrapper, 0)

    expect(
      wrapper.get<HTMLInputElement>('input[type=radio][value=confidential]').element.checked,
    ).toBe(true)
  })

  it('on a 403 that took the edit away, keeps the alert, focused, and shows no form (UI-FRM-7)', async () => {
    const { wrapper } = await mountAt(project({ allowed_actions: ADMIN }), [
      project({ allowed_actions: ['project.view', 'project.raise_restriction'] }),
    ])
    vi.spyOn(client, 'PATCH').mockResolvedValue(
      failed(403, { code: 'forbidden', message: 'Forbidden.', details: {} }),
    )

    await submitForm(wrapper, 0)

    expect(wrapper.find('#project-settings-name').exists()).toBe(false)
    expect(wrapper.text()).toContain("You don't have permission to do that.")
    expect(document.activeElement?.closest('[role=alert]')).not.toBeNull()
  })

  it('reads the project again, keeping what was typed, when its export control changed elsewhere, and saves on the next try (DL-116)', async () => {
    // Export-controlled through the API (DL-133) when loaded, and removed elsewhere since: the
    // first save still sends it, as last read.
    const shown = project({ restriction_categories: ['export_controlled'], allowed_actions: ADMIN })
    const reloaded = project({ allowed_actions: ADMIN })
    const { wrapper, get } = await mountAt(shown, [reloaded])
    const put = vi
      .spyOn(client, 'PUT')
      .mockResolvedValueOnce(
        validationFailed([
          {
            loc: ['body', 'export_control_confirmed'],
            message: 'Confirm that the people involved are authorized for export-controlled data.',
            type: 'confirmation_required',
          },
        ]),
      )
      .mockResolvedValueOnce(ok(project({ ...reloaded, restriction_level: 'confidential' })))
    const reads = () => get.mock.calls.filter((c) => c[0] === '/api/projects/{key}').length
    const before = reads()
    // A level the reloaded project doesn't have: a reload that refilled the form would lose it.
    await wrapper.get('input[type=radio][value=confidential]').setValue(true)
    await submitForm(wrapper, 1)

    expect(reads()).toBe(before + 1)
    expect(
      wrapper.get<HTMLInputElement>('input[type=radio][value=confidential]').element.checked,
    ).toBe(true)
    // Not the server's words: this form offers no confirmation (DL-133).
    expect(wrapper.text()).toContain(
      "This project's export control changed since you opened it. It has been read again: save again.",
    )
    expect(wrapper.text()).not.toContain('Confirm that the people involved')

    await submitForm(wrapper, 1)

    expect(body(put, 1)).toEqual({ level: 'confidential', categories: [] })
    expect(wrapper.text()).toContain('Restriction saved.')
  })

  // R0k.1, DL-485: nor by a group with nothing in it.
  it('no categories are offered', async () => {
    const { wrapper } = await mountAt(
      project({ restriction_categories: ['financial'], allowed_actions: ADMIN }),
    )

    const legends = wrapper.findAll('legend').map((l) => l.text())
    expect(legends).toContain('Restriction')
    expect(legends).not.toContain('Categories')
    expect(wrapper.text()).not.toMatch(/Financial|Proprietary|Personal data/)
    await expectNoA11yViolations(wrapper)
  })

  // R0k.1, DL-485. Bugs: a save that clears what the form no longer shows; or one that sends what
  // the page opened with, so a category added since is refused as a lowering every time.
  it('saving a level sends the stored categories back, as last read', async () => {
    const shown = project({
      restriction_categories: ['financial', 'pii'],
      allowed_actions: ['project.view', 'project.raise_restriction'],
    })
    const reloaded = project({
      ...shown,
      restriction_categories: ['financial', 'pii', 'proprietary'],
    })
    const { wrapper } = await mountAt(shown, [reloaded])
    const put = vi
      .spyOn(client, 'PUT')
      .mockResolvedValueOnce(failed(403, { code: 'forbidden', message: 'Forbidden.', details: {} }))
      .mockResolvedValueOnce(ok(project({ ...reloaded, restriction_level: 'confidential' })))
    await wrapper.get('input[type=radio][value=confidential]').setValue(true)

    await submitForm(wrapper, 0)
    await submitForm(wrapper, 0)

    expect(body(put)).toEqual({ level: 'confidential', categories: ['financial', 'pii'] })
    expect(body(put, 1)).toEqual({
      level: 'confidential',
      categories: ['financial', 'pii', 'proprietary'],
    })
    expect(wrapper.text()).toContain('Restriction saved.')
  })

  it("offers no export control, and keeps the one it doesn't show (DL-133)", async () => {
    const shown = project({
      restriction_categories: ['pii', 'export_controlled'],
      allowed_actions: ADMIN,
    })
    const { wrapper } = await mountAt(shown)
    const put = vi
      .spyOn(client, 'PUT')
      .mockResolvedValue(ok(project({ ...shown, restriction_level: 'confidential' })))

    expect(wrapper.find('input[type=checkbox][value=export_controlled]').exists()).toBe(false)
    await wrapper.get('input[type=radio][value=confidential]').setValue(true)
    await submitForm(wrapper, 1)

    expect(openDialog(wrapper)).toBeUndefined()
    expect(body(put)).toEqual({ level: 'confidential', categories: ['pii', 'export_controlled'] })
    expect(wrapper.text()).toContain('Restriction saved.')
    expect(wrapper.get('header').text()).toContain('Confidential · Export-controlled')
  })

  it('sends a level change without asking, and says when lowering needs an explicit admin', async () => {
    const shown = project({
      restriction_categories: ['export_controlled'],
      allowed_actions: ['project.view', 'project.raise_restriction'],
    })
    const { wrapper } = await mountAt(shown)
    const put = vi.spyOn(client, 'PUT').mockResolvedValue(ok(shown))

    expect(wrapper.text()).toContain(
      "You can raise this project's restriction. Lowering its level needs one of its explicit project admins.",
    )
    expect(wrapper.find('#project-settings-name').exists()).toBe(false)
    await wrapper.get('input[type=radio][value=confidential]').setValue(true)
    await submitForm(wrapper, 0)

    expect(openDialog(wrapper)).toBeUndefined()
    expect(body(put)).toEqual({ level: 'confidential', categories: ['export_controlled'] })
  })

  it('archives only once confirmed, then offers Unarchive on the same, focused button', async () => {
    const actions: Action[] = ['project.view', 'project.archive', 'project.unarchive']
    const { wrapper } = await mountAt(project({ allowed_actions: actions }), [
      project({ archived: true, allowed_actions: ['project.view', 'project.unarchive'] }),
    ])
    const post = vi.spyOn(client, 'POST').mockResolvedValue(noContent())

    const archive = button(wrapper, 'Archive project')
    ;(archive.element as HTMLElement).focus()
    await archive.element.closest('form')!.dispatchEvent(new Event('submit'))
    await flushPromises()
    const confirm = openDialog(wrapper)!
    expect(confirm.get('h2').text()).toBe('Archive ERP rollout?')
    expect(post).not.toHaveBeenCalled()
    await confirm.get('form').trigger('submit')
    await flushPromises()

    expect(post.mock.calls[0]![0]).toBe('/api/projects/{key}/archive')
    expect(wrapper.text()).toContain('Project archived.')
    expect(wrapper.text()).toContain('This project is archived. It is read-only.')
    expect(archive.text()).toBe('Unarchive project')
    expect(document.activeElement).toBe(archive.element)
  })

  it('puts archiving in a Danger zone, its confirm on the danger button (UI-FRM-14, DL-137)', async () => {
    const { wrapper } = await mountAt(
      project({ allowed_actions: ['project.view', 'project.archive'] }),
    )

    const zone = wrapper.get('section[aria-labelledby=project-danger-heading]')
    expect(zone.get('h2').text()).toBe('Danger zone')
    expect(zone.get('h3').text()).toBe('Archive')
    expect(zone.classes()).toContain('border-tone-danger-edge')
    const archive = button(wrapper, 'Archive project')
    await archive.element.closest('form')!.dispatchEvent(new Event('submit'))
    await flushPromises()
    const confirm = openDialog(wrapper)!
    const confirmButton = confirm.findAll('button').find((b) => b.text() === 'Archive project')!
    expect(confirmButton.classes()).toContain('bg-danger')
    await expectNoA11yViolations(wrapper)
  })

  it('unarchives without asking', async () => {
    const { wrapper } = await mountAt(
      project({ archived: true, allowed_actions: ['project.view', 'project.unarchive'] }),
    )
    const post = vi.spyOn(client, 'POST').mockResolvedValue(noContent())

    button(wrapper, 'Unarchive project').element.closest('form')!.dispatchEvent(new Event('submit'))
    await flushPromises()

    expect(openDialog(wrapper)).toBeUndefined()
    expect(post.mock.calls[0]![0]).toBe('/api/projects/{key}/unarchive')
    expect(wrapper.text()).toContain('Project unarchived.')
  })

  it('is the 403 page for someone it offers nothing', async () => {
    const { wrapper } = await mountAt(project({ allowed_actions: ['project.view'] }))

    expect(wrapper.get('h1').text()).toBe("You can't open this page")
    expect(wrapper.text()).toContain("Project settings are for the project's admins.")
  })

  it("is the not-found page for a project the user can't see (UI-FBK-14)", async () => {
    const { wrapper } = await mountAt(project())
    vi.spyOn(client, 'GET').mockResolvedValue(
      failed(404, { code: 'not_found', message: 'Not found.', details: {} }),
    )
    const router = createRouter({
      history: createMemoryHistory(),
      routes: withTrailRoutes([
        { path: '/', name: 'my-work', component: Page },
        { path: '/status', name: 'status', component: Page },
        {
          path: '/:orgSlug/projects/:key/settings',
          name: 'project-settings',
          component: ProjectSettingsView,
        },
      ]),
    })
    wrapper.unmount()
    await router.push('/acme/projects/ERP/settings')
    const hidden = mount(
      { template: '<main><RouterView /></main>' },
      { global: { plugins: [router] } },
    )
    await flushPromises()

    expect(hidden.get('h1').text()).toBe('Page not found')
  })

  it('on a 403 that took the edit away, keeps what was typed in the other form', async () => {
    const { wrapper } = await mountAt(project({ allowed_actions: ADMIN }), [
      project({ allowed_actions: ['project.view', 'project.update'] }),
    ])
    vi.spyOn(client, 'PUT').mockResolvedValue(
      failed(403, { code: 'forbidden', message: 'Forbidden.', details: {} }),
    )

    await wrapper.get('#project-settings-name').setValue('Typed name')
    await wrapper.get('input[type=radio][value=confidential]').setValue(true)
    await submitForm(wrapper, 1)

    expect(wrapper.get<HTMLInputElement>('#project-settings-name').element.value).toBe('Typed name')
  })

  it('becomes the 403 page, titled and focused, when a 403 took every settings action away', async () => {
    const { wrapper } = await mountAt(project({ allowed_actions: ADMIN }), [
      project({ allowed_actions: ['project.view'] }),
    ])
    vi.spyOn(client, 'PATCH').mockResolvedValue(
      failed(403, { code: 'forbidden', message: 'Forbidden.', details: {} }),
    )
    await submitForm(wrapper, 0)

    expect(wrapper.get('h1').text()).toBe("You can't open this page")
    expect(document.title).toBe("You can't open this page · Waterline")
    expect(document.activeElement).toBe(wrapper.get('h1').element)
  })

  it('dismissing an alert returns focus to the button whose action failed (UI-FBK-13)', async () => {
    const { wrapper } = await mountAt(project({ allowed_actions: ADMIN }))
    vi.spyOn(client, 'PATCH').mockResolvedValue(
      failed(503, { code: 'network_error', message: '', details: {} }),
    )
    await submitForm(wrapper, 0)

    await wrapper.get('button[aria-label="Dismiss alert"]').trigger('click')
    await flushPromises()

    expect(document.activeElement).toBe(button(wrapper, 'Save settings').element)
  })

  it('on a failed archive says so, focused, and reads the project again after a 403', async () => {
    const actions: Action[] = ['project.view', 'project.archive', 'project.unarchive']
    const { wrapper, get } = await mountAt(project({ allowed_actions: actions }), [
      project({ allowed_actions: ['project.view', 'project.update'] }),
    ])
    vi.spyOn(client, 'POST').mockResolvedValue(
      failed(403, { code: 'forbidden', message: 'Forbidden.', details: {} }),
    )
    get.mockClear()

    button(wrapper, 'Archive project').element.closest('form')!.dispatchEvent(new Event('submit'))
    await flushPromises()
    await openDialog(wrapper)!.get('form').trigger('submit')
    await flushPromises()

    expect(get).toHaveBeenCalledWith('/api/projects/{key}', expect.anything())
    expect(document.activeElement?.closest('[role=alert]')?.textContent).toContain(
      "You don't have permission to do that.",
    )
    expect(wrapper.find('#project-archive-heading').exists()).toBe(true)

    // Archiving gone, the dismissed alert's focus goes to the `h1` (UI-FBK-13).
    await wrapper.get('button[aria-label="Dismiss alert"]').trigger('click')
    await flushPromises()
    expect(document.activeElement).toBe(wrapper.get('h1').element)
  })

  it('divides each section from the one before', async () => {
    const first = (wrapper: Wrapper) => wrapper.get('section')
    const admin = await mountAt(
      project({
        allowed_actions: [...ADMIN, 'project.archive'],
        get_started: {
          hidden: true,
          invite_team: false,
          compile_plan: false,
          has_requirement: false,
          has_task: false,
        },
      }),
    )
    expect(first(admin.wrapper).attributes('aria-labelledby')).toBe('project-details-heading')
    expect(first(admin.wrapper).classes()).toContain('first-of-type:border-t-0')
    expect(admin.wrapper.get('[aria-labelledby=project-get-started-heading]').classes()).toContain(
      'border-t',
    )
    expect(admin.wrapper.get('[aria-labelledby=project-restriction-heading]').classes()).toContain(
      'border-t',
    )
    expect(admin.wrapper.get('[aria-labelledby=project-danger-heading]').classes()).not.toContain(
      'border-t',
    )

    const raiser = await mountAt(
      project({ allowed_actions: ['project.view', 'project.raise_restriction'] }),
    )
    expect(first(raiser.wrapper).attributes('aria-labelledby')).toBe('project-restriction-heading')
    expect(first(raiser.wrapper).classes()).toContain('first-of-type:border-t-0')
    // Its hint right under the heading (UI-SHL-15).
    expect(raiser.wrapper.get('#project-restriction-heading + p').text()).toContain(
      "You can raise this project's restriction.",
    )
  })

  it('shows each part only to whoever it is for', async () => {
    const { wrapper } = await mountAt(
      project({ allowed_actions: ['project.view', 'project.update'] }),
    )

    expect(wrapper.find('#project-details-heading').exists()).toBe(true)
    expect(wrapper.find('#project-restriction-heading').exists()).toBe(false)
    expect(wrapper.find('#project-archive-heading').exists()).toBe(false)
  })

  describe('Show Get started (DL-449)', () => {
    const STEPS = {
      hidden: true,
      invite_team: false,
      compile_plan: false,
      has_requirement: false,
      has_task: false,
    }
    const section = (wrapper: Wrapper) =>
      wrapper.find('[aria-labelledby=project-get-started-heading]')

    it("isn't shown while the checklist is shown, or done", async () => {
      const { wrapper } = await mountAt(
        project({ allowed_actions: ADMIN, get_started: { ...STEPS, hidden: false } }),
      )

      expect(section(wrapper).exists()).toBe(false)
    })

    it('shows the hidden checklist again, says so, and keeps focus in the section', async () => {
      const hidden = project({ allowed_actions: ADMIN, get_started: STEPS })
      const { wrapper } = await mountAt(hidden, [
        project({ ...hidden, get_started: { ...STEPS, hidden: false } }),
      ])
      const del = vi.spyOn(client, 'DELETE').mockResolvedValue(noContent())
      const before = section(wrapper).element

      await button(wrapper, 'Show Get started').trigger('click')
      await flushPromises()

      // The same section, never unmounted by the reload: its live region was there before its
      // words (UI-FRM-6).
      expect(section(wrapper).element).toBe(before)

      expect(del).toHaveBeenCalledWith('/api/projects/{key}/get-started/hidden', {
        params: { path: { key: 'ERP' } },
      })
      expect(section(wrapper).text()).toContain("Get started is shown on the project's home again.")
      expect(section(wrapper).findAll('button')).toHaveLength(0)
      expect(document.activeElement?.id).toBe('project-get-started-heading')
      await expectNoA11yViolations(wrapper)
    })

    it('says a failure in an alert, the button kept', async () => {
      const { wrapper } = await mountAt(project({ allowed_actions: ADMIN, get_started: STEPS }))
      vi.spyOn(client, 'DELETE').mockResolvedValue(
        failed(503, { code: 'network_error', message: '', details: {} }),
      )

      await button(wrapper, 'Show Get started').trigger('click')
      await flushPromises()

      expect(section(wrapper).get('[role=alert]').text()).toContain(
        "Couldn't show Get started. Try again in a moment.",
      )
      expect(button(wrapper, 'Show Get started')).toBeDefined()

      // Dismissed: focus back on the button (UI-FBK-13).
      await section(wrapper).get('[role=alert] button').trigger('click')
      await flushPromises()
      expect(section(wrapper).find('[role=alert]').exists()).toBe(false)
      expect(document.activeElement?.textContent?.trim()).toBe('Show Get started')
    })

    it('a 403 reloads, the section going with the alert; dismissed, focus goes to the h1', async () => {
      const hidden = project({ allowed_actions: ADMIN, get_started: STEPS })
      const { wrapper } = await mountAt(hidden, [
        project({ ...hidden, get_started: null, allowed_actions: ADMIN }),
      ])
      vi.spyOn(client, 'DELETE').mockResolvedValue(
        failed(403, { code: 'forbidden', message: '', details: {} }),
      )

      await button(wrapper, 'Show Get started').trigger('click')
      await flushPromises()
      const alert = section(wrapper).get('[role=alert]')
      expect(alert.text()).toContain("You can't show this project's Get started checklist.")
      expect(document.activeElement).toBe(alert.element)

      await alert.get('button').trigger('click')
      await flushPromises()

      expect(section(wrapper).exists()).toBe(false)
      expect(document.activeElement).toBe(wrapper.get('h1').element)
    })
  })
})
