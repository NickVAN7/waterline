import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { client } from '@/api/client'
import type { components } from '@/api/schema'
import { installRouteFocus } from '@/app/routeFocus'
import { ANNOUNCE_DELAY_MS } from '@/composables/useAnnouncer'
import { useCurrentUserStore } from '@/stores/currentUser'
import { choosePerson } from '@/test/picker'
import { expectNoA11yViolations } from '@/test/a11y'
import { taskRead } from '@/test/tasks'
import { failed, me, ok } from '@/test/api'
import { stubDialog, stubResizeObserver } from '@/test/overlay'
import { project } from '@/test/projects'
import { requirementItem, requirementRead } from '@/test/requirements'
import { withTrailRoutes } from '@/test/router'

import RequirementDetail from './RequirementDetail.vue'
import RequirementView from './RequirementView.vue'

type Project = components['schemas']['ProjectRead']
type Requirement = components['schemas']['RequirementRead']
type Action = components['schemas']['Action']

const Page = { template: '<h1>page</h1>' }

const READER = project({ allowed_actions: ['project.view', 'requirement.view'] })
const REFUNDS: Requirement = {
  ...requirementRead(7, 'Refunds'),
  description_md: '## Context\n\nCustomers ask for refunds.\n\n## Acceptance Criteria\n\n1. Works',
  priority: 'high',
  reporter_name: 'Ben Ortiz',
  allowed_actions: ['requirement.view'],
}
const PENDING: components['schemas']['ApprovalRequestRead'] = {
  id: 'req-1',
  status: 'pending',
  requirement_revision_id: 'rev-1',
  revision_number: 1,
  note: null,
  requested_by_id: 'u-ada',
  requested_by_name: 'Ada Admin',
  requested_by_is_active: true,
  created_at: '2026-11-03T14:30:00Z',
  completed_at: null,
  newer_revision_exists: false,
  flagged: false,
  approvals: [],
  allowed_actions: [],
}
const withActions = (...actions: Action[]): Requirement => ({
  ...REFUNDS,
  allowed_actions: ['requirement.view', ...actions],
})

/** Mounts the page, arrived at from another; `projects` and `items` answer the GETs in turn. */
async function mountAt(
  projects: Project[],
  items: unknown[],
  path = '/acme/projects/ERP/requirements/7',
  // The visit's first page, opened from a link: focus moves only when the page says so.
  // `pending`: the latest approval request is pending (the header's badge, DL-386).
  { direct = false, pending = false } = {},
) {
  useCurrentUserStore().me = me()
  const answers = { project: projects.map((p) => ok(p)), item: [...items] }
  const next = (list: unknown[]) => (list.length > 1 ? list.shift() : list[0])
  const get = vi.spyOn(client, 'GET').mockImplementation(((path: string) =>
    Promise.resolve(
      path === '/api/projects/{key}/requirements/{number}/approval-requests'
        ? ok({ items: pending ? [PENDING] : [], total: pending ? 1 : 0, limit: 1, offset: 0 })
        : path === '/api/approval-requests/{request_id}'
          ? ok(PENDING)
          : path === '/api/projects/{key}/requirements/{number}/activity' ||
              path === '/api/projects/{key}/requirements/{number}/revisions'
            ? ok({ items: [], next_cursor: null })
            : path === '/api/projects/{key}/task-person-candidates'
              ? ok({
                  items: [
                    { user_id: 'u-ana', name: 'Ana Ruiz', email: 'ana@acme.test', username: 'ana' },
                  ],
                  total: 1,
                  limit: 20,
                  offset: 0,
                })
              : path === '/api/projects/{key}/requirements/{number}/tasks'
                ? ok({ items: [taskRead(4, 'Load vendors', { status: 'done' })], truncated: false })
                : path === '/api/projects/{key}/requirements/{number}'
                  ? next(answers.item)
                  : next(answers.project),
    )) as never)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: withTrailRoutes([
      { path: '/', name: 'my-work', component: Page },
      { path: '/status', name: 'status', component: Page },
      {
        path: '/:orgSlug/projects/:key/requirements',
        name: 'project-requirements',
        component: Page,
      },
      {
        path: '/:orgSlug/projects/:key/requirements/:number',
        name: 'project-requirement',
        component: RequirementView,
        meta: { settlesItself: true },
      },
      // Where the Tasks tab's links go (DL-440).
      { path: '/:orgSlug/projects/:key/tasks/:number', name: 'project-task', component: Page },
    ]),
  })
  installRouteFocus(router)
  await router.push(direct ? path : '/')
  const wrapper = mount(
    { template: '<main><RouterView /></main>' },
    { global: { plugins: [router, PrimeVue] }, attachTo: document.body },
  )
  await router.push(path)
  await flushPromises()
  return { wrapper, get, router }
}

const itemCalls = (get: { mock: { calls: unknown[][] } }) =>
  get.mock.calls.filter((call) => call[0] === '/api/projects/{key}/requirements/{number}')
// The page's own polite region, the last: the restriction dialog's comes before it.
const live = () =>
  [...document.querySelectorAll('main [aria-live=polite]')].at(-1)!.textContent!.trim()
const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('main button')].find(
    (b) => b.textContent!.trim() === name,
  )
// A term's value in the definition list (DL-325, DL-326).
const definition = (term: string) =>
  [...document.querySelectorAll('main dt')]
    .find((dt) => dt.textContent!.trim() === term)!
    .nextElementSibling!.textContent!.replace(/\s+/g, ' ')
    .trim()
// The Actions menu (R16.8): absent when it would be empty, else its items' labels.
const moreButton = () =>
  document.querySelector<HTMLButtonElement>('main button[aria-label="Actions"]')
const statusButton = () =>
  document.querySelector<HTMLButtonElement>('main button[aria-label="Change status of ERP-RQ-7"]')
const moreItems = () => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')]
async function moreLabels(): Promise<string[]> {
  if (!moreButton()) return []
  moreButton()!.click()
  await flushPromises()
  const labels = moreItems().map((li) => li.textContent!.trim())
  moreButton()!.click()
  await flushPromises()
  return labels
}
async function more(label: string) {
  moreButton()!.click()
  await flushPromises()
  moreItems()
    .find((li) => li.textContent!.trim() === label)!
    .querySelector<HTMLElement>('[data-pc-section=itemcontent]')!
    .click()
  await flushPromises()
}

beforeEach(() => {
  setActivePinia(createPinia())
  stubResizeObserver()
  stubDialog()
})
afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})
enableAutoUnmount(afterEach)

describe('RequirementView', () => {
  // Proves R16.11 (TD-118).
  it("caps a full page's width, not the panel's", async () => {
    const { router } = await mountAt([READER], [ok(REFUNDS)])

    expect(document.querySelector('main .\\@container')!.classList).toContain(
      'max-w-(--content-prose)',
    )
    const panel = mount(RequirementDetail, {
      props: {
        project: READER,
        number: 7,
        inPanel: true,
        reloadProject: () => Promise.resolve(true),
        focusHeading: () => {},
      },
      global: { plugins: [router, PrimeVue] },
    })
    await flushPromises()
    expect(panel.get('.\\@container').classes()).not.toContain('max-w-(--content-prose)')
  })

  it('shows the requirement: its title, ID, status, priority, reporter, and description', async () => {
    const { wrapper } = await mountAt([READER], [ok(REFUNDS)])

    expect(wrapper.get('h1').text()).toBe('Refunds')
    expect(document.title).toBe('ERP-RQ-7 · Waterline')
    expect(document.activeElement).toBe(wrapper.get('h1').element)
    expect(wrapper.text()).toContain('ERP-RQ-7')
    expect(wrapper.text()).toContain('Status: Draft')
    expect(definition('Priority')).toBe('High')
    expect(definition('Reporter')).toBe('Ben Ortiz')
    expect(definition('Restriction')).toBe('None')
    // Under the Description h2, the description's top heading, a ##, is an h3, never skipping a
    // level (UI-MD-1, DL-382, UI-SHL-8).
    expect(wrapper.find('.markdown h3').text()).toBe('Context')
    expect(wrapper.findAll('.markdown h2, .markdown h4')).toHaveLength(0)
    await expectNoA11yViolations(wrapper)
  })

  // Proves R16.2.
  it('shows Priority and Reporter in the summary, Parent and Restriction in More details', async () => {
    await mountAt([READER], [ok(REFUNDS)])

    const terms = (root: Element) => [...root.querySelectorAll('dt')].map((dt) => dt.textContent)
    expect(terms(document.querySelector('main section > dl')!)).toEqual(['Priority', 'Reporter'])
    const more = document.querySelector('main details')!
    expect(more.querySelector('summary')!.textContent!.trim()).toBe('More details')
    expect(terms(more)).toEqual(['Parent', 'Restriction'])
  })

  // R0j.6, DL-491 (6). Bug: a pair left stacked, or the edit form losing its spacing.
  it('puts each term in More details beside its value; the edit form keeps them stacked', async () => {
    await mountAt([READER], [ok(withActions('requirement.update'))])
    const look = (root: string) =>
      [...document.querySelectorAll(`${root} dl > div`)].map((pair) => [
        pair.querySelector('dt')!.textContent,
        pair.classList.contains('flex-col'),
        pair.classList.contains('gap-2') &&
          ['min-w-28', 'shrink-0'].every((c) => pair.querySelector('dt')!.classList.contains(c)),
      ])

    expect(look('main details')).toEqual([
      ['Parent', false, true],
      ['Restriction', false, true],
    ])
    await more('Edit')
    expect(look('main form')).toContainEqual(['Restriction', true, false])
  })

  it('has its trail above the h1: the org, the project, Requirements, its ancestors, then itself (DL-327, DL-328)', async () => {
    const nested = {
      ...REFUNDS,
      ancestors: [
        { number: 1, title: 'Finance' },
        { number: 3, title: 'Order to cash' },
      ],
    }
    const { wrapper } = await mountAt([READER], [ok(nested)])

    const trail = wrapper.get('nav[aria-label=Breadcrumb]')
    expect(trail.findAll('a').map((a) => [a.text(), a.attributes('href')])).toEqual([
      ['Acme Manufacturing', '/acme/projects'],
      ['ERP rollout', '/acme/projects/ERP'],
      ['Requirements', '/acme/projects/ERP/requirements'],
      ['ERP-RQ-1', '/acme/projects/ERP/requirements/1'],
      ['ERP-RQ-3', '/acme/projects/ERP/requirements/3'],
    ])
    expect(trail.get('[aria-current=page]').text()).toBe('ERP-RQ-7')
    // Above the h1, in document order.
    expect(trail.element.compareDocumentPosition(wrapper.get('h1').element)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    await expectNoA11yViolations(wrapper)
  })

  it("shows its parent's ID, linked to its page, then its title; None at the top level (TD-106)", async () => {
    const nested = {
      ...REFUNDS,
      ancestors: [
        { number: 1, title: 'Finance' },
        { number: 3, title: 'Order to cash' },
      ],
    }
    const { wrapper } = await mountAt([READER], [ok(nested)])

    expect(definition('Parent')).toBe('ERP-RQ-3 Order to cash')
    const link = wrapper.get('dd a[href="/acme/projects/ERP/requirements/3"]')
    expect(link.text()).toBe('ERP-RQ-3')
  })

  it('says None for the Parent of a top-level requirement (TD-106)', async () => {
    await mountAt([READER], [ok(REFUNDS)])

    expect(definition('Parent')).toBe('None')
  })

  it('has a History tab below the description, open, with its entries (DL-268, DL-269)', async () => {
    const { wrapper } = await mountAt([READER], [ok(REFUNDS)])

    const tab = wrapper.get('[role=tab]')
    expect(tab.text()).toBe('History')
    expect(tab.attributes('aria-selected')).toBe('true')
    const panel = wrapper.get('[role=tabpanel]')
    expect(panel.text()).toContain('No history yet')
    // After the description, in document order.
    const description = wrapper.get('.markdown').element
    expect(description.compareDocumentPosition(panel.element)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    await expectNoA11yViolations(wrapper)
  })

  it('has a Revisions tab beside History, loaded only once it is opened (DL-267)', async () => {
    const { wrapper, get } = await mountAt([READER], [ok(REFUNDS)])
    const revisionCalls = () =>
      get.mock.calls.filter(
        (call) => call[0] === '/api/projects/{key}/requirements/{number}/revisions',
      )
    // The requirement's own tabs: not the create-task dialog's editor's, closed in the page.
    const tabs = () => wrapper.findAll('[role=tab]').filter((t) => !t.element.closest('dialog'))
    expect(tabs().map((t) => t.text())).toEqual(['History', 'Revisions'])
    expect(revisionCalls()).toHaveLength(0)

    await tabs()[1]!.trigger('click')
    await flushPromises()

    expect(revisionCalls()).toHaveLength(1)
    const open = wrapper.findAll('[role=tabpanel]').find((p) => p.isVisible())!
    expect(open.text()).toContain('All revisions')
    // Back to History and again: Revisions is kept, not loaded again.
    await wrapper.findAll('[role=tab]')[0]!.trigger('click')
    await wrapper.findAll('[role=tab]')[1]!.trigger('click')
    await flushPromises()
    expect(revisionCalls()).toHaveLength(1)
    await expectNoA11yViolations(wrapper)
  })

  it('has a Tasks tab for those who may read tasks, loaded only once opened (DL-440)', async () => {
    const { wrapper, get } = await mountAt(
      [READER],
      [ok({ ...REFUNDS, allowed_actions: ['requirement.view', 'task.view'] })],
    )
    const taskCalls = () =>
      get.mock.calls.filter((call) => call[0] === '/api/projects/{key}/requirements/{number}/tasks')
    const tabs = () => wrapper.findAll('[role=tab]').filter((t) => !t.element.closest('dialog'))
    expect(tabs().map((t) => t.text())).toEqual(['History', 'Revisions', 'Tasks'])
    expect(taskCalls()).toHaveLength(0)

    await tabs()[2]!.trigger('click')
    await flushPromises()

    expect(taskCalls()).toHaveLength(1)
    const open = wrapper.findAll('[role=tabpanel]').find((p) => p.isVisible())!
    expect(open.text()).toContain('ERP-TA-4')
    expect(open.text()).toContain('1 of 1 done')
    await expectNoA11yViolations(wrapper)
  })

  // Bug: a bar (even a transparent one, drawn in forced colors, TD-112) on every tab, or the
  // others bolder than the current one (Aura's weight).
  it('marks the current bottom tab with the accent bar, and only it', async () => {
    const { wrapper } = await mountAt([READER], [ok(REFUNDS)])
    const tabs = () => wrapper.findAll('[role=tab]').filter((t) => !t.element.closest('dialog'))
    const bars = () => tabs().map((t) => t.classes().includes('border-b-3'))

    expect(bars()).toEqual([true, false])
    expect(tabs()[0]!.classes()).toEqual(expect.arrayContaining(['border-accent', 'font-medium']))
    // Every tab in the strips' text (UI-SHL-16, R0j.3): told apart by the bar, never by weight.
    expect(tabs()[1]!.classes()).toEqual(expect.arrayContaining(['font-medium', 'text-lg']))
    expect(tabs()[1]!.classes()).not.toContain('font-normal')
    expect(tabs()[1]!.classes()).not.toContain('border-transparent')
    await tabs()[1]!.trigger('click')
    expect(bars()).toEqual([false, true])
  })

  it('has no Tasks tab for one who may not read tasks', async () => {
    const { wrapper } = await mountAt(
      [READER],
      [ok({ ...REFUNDS, allowed_actions: ['requirement.view'] })],
    )

    const tabs = wrapper.findAll('[role=tab]').filter((t) => !t.element.closest('dialog'))
    expect(tabs.map((t) => t.text())).toEqual(['History', 'Revisions'])
  })

  it('shows "Approved · modified" for an approved requirement edited since (design-doc §6.1)', async () => {
    const { wrapper } = await mountAt(
      [READER],
      [
        ok({
          ...REFUNDS,
          status: 'approved',
          approved_revision_id: 'r1',
          current_revision_id: 'r2',
        }),
      ],
    )

    expect(wrapper.text()).toContain('Status: Approved · modified')
  })

  it.each([
    ['"Approved · modified"', 'approved', 'r1', '1'],
    ['approved, not edited since', 'approved', 'r3', '2'],
    ['approved before, now in progress', 'in_progress', 'r1', '2'],
  ] as const)(
    'Revisions compares from the approved revision only while %s',
    async (_case, status, approved, from) => {
      const { wrapper, get } = await mountAt(
        [READER],
        [
          ok({
            ...REFUNDS,
            status,
            approved_revision_id: approved,
            approved_revision_number: Number(approved.slice(1)),
            current_revision_id: 'r3',
          }),
        ],
      )
      const answer = get.getMockImplementation() as (...args: unknown[]) => unknown
      const revision = (n: number) => ({
        id: `r${n}`,
        revision_number: n,
        title: 'Refunds',
        change_note: null,
        created_by_id: 'u-ben',
        created_by_name: 'Ben Ortiz',
        created_by_is_active: true,
        created_at: '2026-11-03T14:30:00Z',
      })
      get.mockImplementation(((path: string, options: never) =>
        path === '/api/projects/{key}/requirements/{number}/revisions'
          ? Promise.resolve(
              ok({ items: [revision(3), revision(2), revision(1)], next_cursor: null }),
            )
          : path === '/api/projects/{key}/requirements/{number}/revisions/{revision_number}'
            ? Promise.resolve(ok({ ...revision(1), description_md: '' }))
            : answer(path, options)) as never)

      await wrapper.findAll('[role=tab]')[1]!.trigger('click')
      await flushPromises()
      await wrapper
        .findAll('button')
        .find((b) => b.text() === 'Compare revisions')!
        .trigger('click')
      await flushPromises()

      const label = wrapper.findAll('label').find((l) => l.text() === 'From')!
      expect((document.getElementById(label.attributes('for')!) as HTMLSelectElement).value).toBe(
        from,
      )
    },
  )

  it('marks a deactivated reporter (TD-77)', async () => {
    await mountAt([READER], [ok({ ...REFUNDS, reporter_is_active: false })])

    expect(definition('Reporter')).toBe('Ben Ortiz Deactivated')
  })

  it.each([
    ['## Context\n\nNo criteria here.', true],
    ['# ACCEPTANCE CRITERIA\n\n1. Works', false],
    ['#### acceptance criteria ##\n\n1. Works', false],
    ['Acceptance Criteria are below.', true],
    ['## Context\r\n\r\n## Acceptance Criteria\r\n\r\n1. Works', false],
    ['Acceptance Criteria\n===\n\n1. Works', false],
    ['Acceptance criteria\r\n---\r\n\r\n1. Works', false],
  ])(
    'notes a description without an Acceptance Criteria heading (DL-149): %j',
    async (md, noted) => {
      const { wrapper } = await mountAt([READER], [ok({ ...REFUNDS, description_md: md })])

      expect(wrapper.text().includes('No acceptance criteria')).toBe(noted)
    },
  )

  // F15: quiet, under the description; the warning is at approval (DL-384). Bug: a warning or
  // info alert above the description, the loudest thing on the page.
  it('notes missing criteria as quiet text under the description, not an alert', async () => {
    await mountAt([READER], [ok({ ...REFUNDS, description_md: 'Just text.' })])

    const notes = [...document.querySelectorAll('main p')].filter((p) =>
      p.textContent!.includes('No acceptance criteria'),
    )
    expect(notes).toHaveLength(1)
    expect(notes[0]!.closest('[role=alert], [role=status], .border')).toBeNull()
    expect(notes[0]!.className).toContain('text-text-muted')
    const markdown = [...document.querySelectorAll('main p')].find(
      (p) => p.textContent === 'Just text.',
    )!
    expect(
      markdown.compareDocumentPosition(notes[0]!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  // DL-386 (F13). Bug: the header says only "Draft" while the tree says it's awaiting approval.
  it.each([
    [true, true],
    [false, false],
  ])(
    'shows Awaiting approval beside the status while a request is pending: %s',
    async (pending, shown) => {
      await mountAt([READER], [ok(REFUNDS)], undefined, { pending })

      const header = document.querySelector('main header')!
      expect(header.textContent!.includes('Awaiting approval')).toBe(shown)
    },
  )

  // One note, never two (S3-C0n, F11). Bug: "No description." under a criteria note too.
  it('says so in one note when there is no description', async () => {
    const { wrapper } = await mountAt([READER], [ok({ ...REFUNDS, description_md: '' })])

    expect(wrapper.text()).toContain('No description: the requirement has no acceptance criteria.')
    expect(wrapper.text()).not.toContain('No acceptance criteria')
    expect(wrapper.text()).not.toContain('No description.')
  })

  it('renders the description without running what it holds (UI-MD-1)', async () => {
    const { wrapper } = await mountAt(
      [READER],
      [ok({ ...REFUNDS, description_md: '<img src=x onerror=alert(1)><script>alert(2)</script>' })],
    )

    expect(wrapper.find('.markdown img').exists()).toBe(false)
    expect(wrapper.find('.markdown script').exists()).toBe(false)
  })

  it("is the 403 page, without asking for the requirement, for someone who can't read the content", async () => {
    const { wrapper, get } = await mountAt(
      [project({ allowed_actions: ['project.view'] })],
      [ok(REFUNDS)],
    )

    expect(wrapper.get('h1').text()).toBe("You can't open this page")
    expect(itemCalls(get)).toEqual([])
  })

  it('is the not-found page for a requirement missing or hidden (UI-FBK-14)', async () => {
    const { wrapper } = await mountAt(
      [READER],
      [failed(404, { code: 'not_found', message: '', details: {} })],
    )

    expect(wrapper.get('h1').text()).toBe('Page not found')
  })

  it('shows an error with Try again when the requirement fails to load, and loads it again', async () => {
    const { wrapper, get } = await mountAt(
      [READER],
      [failed(500, { code: 'internal_error', message: '', details: {} }), ok(REFUNDS)],
    )

    button('Try again')!.click()
    await flushPromises()

    expect(itemCalls(get)).toHaveLength(2)
    expect(wrapper.get('h1').text()).toBe('Refunds')
  })

  it('settles on the error state when the requirement fails to load (UI-SHL-9)', async () => {
    const { wrapper } = await mountAt(
      [READER],
      [failed(500, { code: 'internal_error', message: '', details: {} })],
    )

    expect(wrapper.get('h1').text()).toBe('ERP-RQ-7')
    expect(document.title).toBe('ERP-RQ-7 · Waterline')
    expect(document.activeElement).toBe(wrapper.get('h1').element)
  })

  it("keeps the requirement's number when it corrects the address's key", async () => {
    const { router } = await mountAt([READER], [ok(REFUNDS)], '/acme/projects/erp/requirements/7')

    expect(router.currentRoute.value.fullPath).toBe('/acme/projects/ERP/requirements/7')
  })

  it("says an archived project's requirement is read-only (UI-FBK-6)", async () => {
    const { wrapper } = await mountAt([{ ...READER, archived: true }], [ok(REFUNDS)])

    expect(wrapper.text()).toContain('This project is archived. It is read-only.')
  })

  // S2-C20's review: the Approval section's approval reaches the page's own status. Bug: the
  // section's `changed` not wired to the requirement shown.
  it('shows Approved once the Approval section approves it by hand', async () => {
    vi.spyOn(client, 'POST').mockResolvedValue(
      ok({ ...withActions('requirement.approve_manually'), status: 'approved', version: 2 }),
    )
    const { wrapper } = await mountAt([READER], [ok(withActions('requirement.approve_manually'))])

    const approve = [...document.querySelectorAll('button')].find(
      (b) => !b.closest('dialog') && b.textContent!.trim() === 'Approve by hand',
    )!
    approve.focus()
    approve.click()
    await flushPromises()
    ;[...document.querySelector('dialog[open]')!.querySelectorAll('button')]
      .find((b) => b.textContent!.trim() === 'Approve')!
      .click()
    await flushPromises()

    expect(wrapper.text()).toContain('Status: Approved')
  })

  describe('the Actions menu (R16.8)', () => {
    it('offers Edit and the other actions in one Actions menu, the statuses not among them (DL-489)', async () => {
      await mountAt([READER], [ok(withActions('requirement.update', 'requirement.delete'))])

      expect(document.querySelectorAll('main button[aria-label="Actions"]')).toHaveLength(1)
      expect(document.querySelector('main button[aria-label^="More actions"]')).toBeNull()
      expect(await moreLabels()).toEqual(['Edit', 'Delete…'])
    })

    it('hides Actions and the status button while editing', async () => {
      await mountAt([READER], [ok(withActions('requirement.update'))])
      expect(statusButton()).not.toBeNull()
      await more('Edit')

      expect(moreButton()).toBeNull()
      expect(statusButton()).toBeNull()
    })

    it('focuses Actions after Edit is closed', async () => {
      await mountAt([READER], [ok(withActions('requirement.update'))])
      await more('Edit')
      button('Cancel')!.click()
      await flushPromises()

      expect(document.activeElement).toBe(moreButton())
    })
  })

  describe('the status menu (DL-148, DL-489)', () => {
    const menuButton = statusButton
    const items = moreItems
    async function choose(label: string) {
      menuButton()!.click()
      await flushPromises()
      items()
        .find((li) => li.textContent!.trim() === label)!
        .querySelector<HTMLElement>('[data-pc-section=itemcontent]')!
        .click()
      await flushPromises()
    }

    it('is only for those who may update the requirement', async () => {
      await mountAt([READER], [ok(REFUNDS)])

      expect(menuButton()).toBeNull()
    })

    it('offers every status but Approved, the current one marked, and says why (DL-388)', async () => {
      await mountAt([READER], [ok(withActions('requirement.update'))])

      menuButton()!.click()
      await flushPromises()

      expect(items().map((li) => li.textContent!.trim())).toEqual([
        'Draft (current)',
        'In progress',
        'Done',
        'Rejected',
        'Deferred',
      ])
      // The note is under the list, which it describes (DL-395).
      const list = document.querySelector('[role=menu]')!
      expect(document.getElementById(list.getAttribute('aria-describedby')!)!.textContent).toBe(
        'Approved is set by an approval.',
      )
      // Marked three ways (DL-395): the check, "(current)", and `aria-disabled`; the rest plain.
      expect(items().map((li) => li.getAttribute('aria-disabled'))).toEqual([
        'true',
        null,
        null,
        null,
        null,
      ])
      expect(items().map((li) => li.querySelector('svg') !== null)).toEqual([
        true,
        false,
        false,
        false,
        false,
      ])
      await expectNoA11yViolations(document.body)
    })

    it('lists Approved only as the current status, never as a choice', async () => {
      await mountAt([READER], [ok({ ...withActions('requirement.update'), status: 'approved' })])

      menuButton()!.click()
      await flushPromises()

      expect(items().map((li) => li.textContent!.trim())).toEqual([
        'Draft',
        'Approved (current)',
        'In progress',
        'Done',
        'Rejected',
        'Deferred',
      ])
    })

    it('sends nothing when the current status is chosen, and keeps the menu button focused', async () => {
      const patch = vi.spyOn(client, 'PATCH')
      await mountAt([READER], [ok(withActions('requirement.update'))])

      await choose('Draft (current)')

      expect(patch).not.toHaveBeenCalled()
      expect(document.activeElement).toBe(menuButton())
    })

    it('status is changed from its own button', async () => {
      const patch = vi
        .spyOn(client, 'PATCH')
        .mockResolvedValue(
          ok({ ...withActions('requirement.update'), status: 'deferred', version: 2 }),
        )
      const { wrapper } = await mountAt(
        [project({ allowed_actions: ['project.view', 'requirement.view', 'task.create'] })],
        [ok(withActions('requirement.update'))],
      )
      // Beside the title, in this order (R0j.2, R0j.5).
      expect(
        [...wrapper.get('h1').element.closest('header')!.querySelectorAll('button')]
          .filter((b) => !b.closest('nav'))
          .map((b) => b.getAttribute('aria-label') ?? b.textContent!.trim()),
      ).toEqual(['Change status of ERP-RQ-7', 'Actions', 'Add task'])

      await choose('Deferred')

      // With the version read.
      expect(patch).toHaveBeenCalledWith('/api/projects/{key}/requirements/{number}', {
        params: { path: { key: 'ERP', number: 7 } },
        body: { version: 1, status: 'deferred' },
      })
      expect(wrapper.text()).toContain('Status: Deferred')
      expect(document.activeElement).toBe(menuButton())
      // Said, not only shown (WCAG 4.1.3).
      await vi.waitFor(() => expect(live()).toBe('Status: Deferred'))
    })

    it('reloads History after a change, so it shows there', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        ok({ ...withActions('requirement.update'), status: 'deferred', version: 2 }),
      )
      const { get } = await mountAt([READER], [ok(withActions('requirement.update'))])
      const historyCalls = () =>
        get.mock.calls.filter(
          (call) => call[0] === '/api/projects/{key}/requirements/{number}/activity',
        )
      expect(historyCalls()).toHaveLength(1)

      await choose('Deferred')
      await flushPromises()

      expect(historyCalls()).toHaveLength(2)
    })

    it('a change under way shows on the button (UI-FRM-8)', async () => {
      vi.spyOn(client, 'PATCH').mockReturnValue(new Promise(() => {}) as never)
      await mountAt([READER], [ok(withActions('requirement.update'))])

      await choose('Deferred')

      const pending = [...document.querySelectorAll('main button:not([aria-label])')].find(
        (b) => b.textContent!.trim() === 'Changing…',
      )!
      expect(pending.getAttribute('aria-disabled')).toBe('true')
      expect(moreButton()!.getAttribute('aria-disabled')).toBeNull()
    })

    it('reloads History after a restriction change, which leaves the version as it was (DL-168)', async () => {
      vi.spyOn(client, 'PUT').mockResolvedValue(
        ok({
          ...withActions('requirement.raise_restriction'),
          restriction_level: 'confidential',
          effective_restriction_level: 'confidential',
        }),
      )
      const { get } = await mountAt([READER], [ok(withActions('requirement.raise_restriction'))])
      const historyCalls = () =>
        get.mock.calls.filter(
          (call) => call[0] === '/api/projects/{key}/requirements/{number}/activity',
        )
      expect(historyCalls()).toHaveLength(1)

      await more('Change restriction…')
      const dialog = document.querySelector('dialog[open]')!
      dialog.querySelector<HTMLInputElement>('input[type=radio][value=confidential]')!.click()
      dialog.querySelector('form')!.requestSubmit()
      await flushPromises()

      expect(historyCalls()).toHaveLength(2)
    })

    it('a 409 says someone changed it, and shows the latest', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(409, { code: 'conflict', message: '', details: {} }),
      )
      const { wrapper, get } = await mountAt(
        [READER],
        [
          ok(withActions('requirement.update')),
          ok({ ...withActions('requirement.update'), status: 'done', version: 3 }),
        ],
      )

      await choose('Deferred')

      expect(itemCalls(get)).toHaveLength(2)
      expect(wrapper.get('[role=alert]').text()).toContain('Someone changed this requirement')
      expect(wrapper.text()).toContain('Status: Done')
    })

    it("a 409 whose reload fails doesn't claim to show the latest", async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(409, { code: 'conflict', message: '', details: {} }),
      )
      const { wrapper } = await mountAt(
        [READER],
        [
          ok(withActions('requirement.update')),
          failed(500, { code: 'internal_error', message: '', details: {} }),
        ],
      )

      await choose('Deferred')

      expect(wrapper.get('[role=alert]').text()).toContain("Couldn't change the status")
    })

    it('a 403 says so and reloads what the user may do', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(403, { code: 'forbidden', message: '', details: {} }),
      )
      const { wrapper, get } = await mountAt(
        [READER],
        [ok(withActions('requirement.update')), ok(REFUNDS)],
      )

      await choose('Deferred')

      expect(get.mock.calls.filter((c) => c[0] === '/api/projects/{key}')).toHaveLength(2)
      expect(wrapper.get('[role=alert]').text()).toContain("You don't have permission")
      expect(menuButton()).toBeNull()
      // The menu that held focus went with the permission: the alert has it (UI-FRM-7).
      expect(document.activeElement).toBe(wrapper.get('[role=alert]').element)
      // A failure faster than the announcement's delay doesn't leave "Changing…" said after it.
      await new Promise((resolve) => setTimeout(resolve, ANNOUNCE_DELAY_MS * 2))
      expect(live()).toBe('')
    })

    // Bug: the dismissal unsaid, or focus left where the alert was (UI-FBK-13, DL-448).
    it('dismissing the failure says so and returns focus to the status button', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(500, { code: 'internal_error', message: '', details: {} }),
      )
      const { wrapper } = await mountAt([READER], [ok(withActions('requirement.update'))])
      await choose('Deferred')

      await wrapper.get('[role=alert] button[aria-label="Dismiss alert"]').trigger('click')
      await flushPromises()

      expect(wrapper.find('[role=alert]').exists()).toBe(false)
      expect(document.activeElement).toBe(menuButton())
      await vi.waitFor(() => expect(live()).toBe('Alert dismissed'))
    })

    // Bug: focus sent to the status button that went with the permission, so it's lost.
    it('dismissing it returns focus to Actions once the status button is gone', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(403, { code: 'forbidden', message: '', details: {} }),
      )
      const { wrapper } = await mountAt(
        [READER],
        [ok(withActions('requirement.update')), ok(withActions('requirement.delete'))],
      )
      await choose('Deferred')
      expect(menuButton()).toBeNull()

      await wrapper.get('[role=alert] button[aria-label="Dismiss alert"]').trigger('click')
      await flushPromises()

      expect(document.activeElement).toBe(moreButton())
    })

    // Bug: focus sent to a menu that, with nothing to show, has no button, so it's lost.
    it('dismissing it returns focus to the heading once Actions has nothing to show', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(403, { code: 'forbidden', message: '', details: {} }),
      )
      const { wrapper } = await mountAt(
        [READER],
        [ok(withActions('requirement.update')), ok(REFUNDS)],
      )
      await choose('Deferred')
      expect(menuButton()).toBeNull()

      await wrapper.get('[role=alert] button[aria-label="Dismiss alert"]').trigger('click')
      await flushPromises()

      expect(document.activeElement).toBe(wrapper.get('h1').element)
    })
  })

  describe('the restriction (DL-251)', () => {
    it.each<Action[]>([[], ['requirement.raise_restriction'], ['requirement.lower_restriction']])(
      'offers Change restriction only to those who may raise or lower it: %j',
      async (...actions) => {
        await mountAt([READER], [ok(withActions(...actions))])

        expect((await moreLabels()).includes('Change restriction…')).toBe(actions.length > 0)
      },
    )

    it("shows the restriction that applies, its own with the project's (DL-265)", async () => {
      const { wrapper } = await mountAt(
        [READER],
        [
          ok({
            ...REFUNDS,
            effective_restriction_level: 'confidential',
            effective_restriction_categories: ['financial'],
          }),
        ],
      )

      expect(wrapper.text()).toContain('Restriction: Confidential')
      // A category that restricts nothing isn't shown (R0k.1, DL-485).
      expect(wrapper.text()).not.toContain('Financial')
    })

    // R0k.1. Bug: the fact left empty, its badge hiding itself while the page counts categories.
    it('reads "None" with only hidden categories', async () => {
      const { wrapper } = await mountAt(
        [READER],
        [ok({ ...REFUNDS, effective_restriction_categories: ['financial', 'pii'] })],
      )

      const fact = wrapper.findAll('dl > div').find((d) => d.get('dt').text() === 'Restriction')!
      expect(fact.get('dd').text()).toBe('None')
    })

    it.each([
      ['confidential', 'Same as the project (Confidential)'],
      [null, 'Same as the project (no level)'],
    ] as const)("words None as the project's level, %s (DL-265)", async (level, words) => {
      await mountAt(
        [{ ...READER, restriction_level: level }],
        [ok(withActions('requirement.raise_restriction'))],
      )

      await more('Change restriction…')

      expect(document.querySelector('dialog[open] fieldset')!.textContent).toContain(words)
    })

    it('saves a raised restriction, and says so', async () => {
      const put = vi.spyOn(client, 'PUT').mockResolvedValue(
        ok({
          ...withActions('requirement.raise_restriction'),
          restriction_level: 'confidential',
          effective_restriction_level: 'confidential',
          effective_restriction_categories: ['financial'],
        }),
      )
      const { wrapper } = await mountAt(
        [READER],
        [
          ok({
            ...withActions('requirement.raise_restriction'),
            restriction_level: 'internal',
            effective_restriction_level: 'internal',
          }),
        ],
      )
      expect(wrapper.text()).toContain('Restriction: Internal')

      await more('Change restriction…')
      const dialog = document.querySelector('dialog[open]')!
      expect(dialog.querySelector('h2')!.textContent).toBe('Restriction of ERP-RQ-7')
      await expectNoA11yViolations(dialog as HTMLElement)
      dialog.querySelector<HTMLInputElement>('input[type=radio][value=confidential]')!.click()
      dialog.querySelector('form')!.requestSubmit()
      await flushPromises()

      expect(put).toHaveBeenCalledWith('/api/projects/{key}/requirements/{number}/restriction', {
        params: { path: { key: 'ERP', number: 7 } },
        body: { level: 'confidential', categories: [] },
      })
      expect(document.querySelector('dialog[open]')).toBeNull()
      expect(wrapper.text()).toContain('Restriction: Confidential')
      expect(wrapper.text()).not.toContain('Financial')
      await vi.waitFor(() => expect(live()).toBe('Restriction saved.'))
    })

    // R0k.1, DL-485. Bugs: the group left in the dialog; or a save that clears what it holds unseen.
    it('saving a level sends the stored categories back', async () => {
      const stored = {
        ...withActions('requirement.raise_restriction'),
        restriction_categories: ['financial' as const, 'pii' as const],
      }
      const put = vi
        .spyOn(client, 'PUT')
        .mockResolvedValue(ok({ ...stored, restriction_level: 'confidential' }))
      await mountAt([READER], [ok(stored)])

      await more('Change restriction…')
      const dialog = document.querySelector('dialog[open]')!
      expect([...dialog.querySelectorAll('legend')].map((l) => l.textContent)).toEqual([
        'Restriction',
      ])
      dialog.querySelector<HTMLInputElement>('input[type=radio][value=confidential]')!.click()
      dialog.querySelector('form')!.requestSubmit()
      await flushPromises()

      expect(put).toHaveBeenCalledWith('/api/projects/{key}/requirements/{number}/restriction', {
        params: { path: { key: 'ERP', number: 7 } },
        body: { level: 'confidential', categories: ['financial', 'pii'] },
      })
    })

    // UI-FRM-7, DL-485. Bug: the categories kept from when the dialog opened, so one added since is
    // refused as a lowering on every try.
    it("after a refused save, sends the categories the page's reload returned", async () => {
      const stored = {
        ...withActions('requirement.raise_restriction'),
        restriction_categories: ['financial' as const],
      }
      const reloaded = { ...stored, restriction_categories: ['financial' as const, 'pii' as const] }
      const put = vi
        .spyOn(client, 'PUT')
        .mockResolvedValueOnce(failed(403, { code: 'forbidden', message: '', details: {} }))
        .mockResolvedValueOnce(ok({ ...reloaded, restriction_level: 'confidential' }))
      await mountAt([READER], [ok(stored), ok(reloaded)])

      await more('Change restriction…')
      document
        .querySelector<HTMLInputElement>('dialog[open] input[type=radio][value=confidential]')!
        .click()
      document.querySelector<HTMLFormElement>('dialog[open] form')!.requestSubmit()
      await flushPromises()
      document.querySelector<HTMLFormElement>('dialog[open] form')!.requestSubmit()
      await flushPromises()

      expect(put).toHaveBeenCalledTimes(2)
      expect(put).toHaveBeenLastCalledWith(
        '/api/projects/{key}/requirements/{number}/restriction',
        {
          params: { path: { key: 'ERP', number: 7 } },
          body: { level: 'confidential', categories: ['financial', 'pii'] },
        },
      )
    })

    it('a 403 reloads what the user may do, and the control goes (UI-FRM-7)', async () => {
      vi.spyOn(client, 'PUT').mockResolvedValue(
        failed(403, { code: 'forbidden', message: '', details: {} }),
      )
      const { get } = await mountAt(
        [READER],
        [ok(withActions('requirement.raise_restriction')), ok(REFUNDS)],
      )

      await more('Change restriction…')
      document.querySelector<HTMLFormElement>('dialog[open] form')!.requestSubmit()
      await flushPromises()

      expect(get.mock.calls.filter((c) => c[0] === '/api/projects/{key}')).toHaveLength(2)
      expect(itemCalls(get)).toHaveLength(2)
      expect(await moreLabels()).not.toContain('Change restriction…')
    })

    it("shows the server's 422 on the level, with focus there", async () => {
      vi.spyOn(client, 'PUT').mockResolvedValue(
        failed(422, {
          code: 'validation_error',
          message: 'The request is invalid.',
          details: {
            fields: [
              {
                loc: ['body', 'level'],
                message: "A requirement's restriction can't be below its project's.",
                type: 'below_project',
              },
            ],
          },
        }),
      )
      await mountAt([READER], [ok(withActions('requirement.lower_restriction'))])

      await more('Change restriction…')
      document.querySelector<HTMLFormElement>('dialog[open] form')!.requestSubmit()
      await flushPromises()

      const level = document.getElementById('requirement-restriction-level')!
      expect(level.getAttribute('aria-invalid')).toBe('true')
      expect(document.activeElement).toBe(level)
      expect(document.querySelector('dialog[open]')!.textContent).toContain(
        "can't be below its project's",
      )
    })
  })

  describe('editing (DL-263)', () => {
    const EDITOR = withActions('requirement.update')
    const title = () => document.querySelector<HTMLInputElement>('#edit-requirement-title')!
    const description = () =>
      document.querySelector<HTMLTextAreaElement>('#edit-requirement-description')!
    const note = () => document.querySelector<HTMLInputElement>('#edit-requirement-change-note')!
    async function type(field: HTMLInputElement | HTMLTextAreaElement, value: string) {
      field.value = value
      field.dispatchEvent(new Event('input'))
      await flushPromises()
    }
    async function choosePriority(value: string) {
      document
        .querySelector<HTMLInputElement>(`input[name=edit-requirement-priority][value=${value}]`)!
        .click()
      await flushPromises()
    }
    async function edit() {
      await more('Edit')
    }
    async function save() {
      document
        .querySelector<HTMLFormElement>('form[aria-label="Edit the requirement"]')!
        .requestSubmit()
      await flushPromises()
    }
    const conflict = () => failed(409, { code: 'conflict', message: '', details: {} })

    it('is only for those who may update the requirement', async () => {
      await mountAt([READER], [ok(REFUNDS)])
      expect(await moreLabels()).not.toContain('Edit')
      document.body.innerHTML = ''

      await mountAt([READER], [ok(EDITOR)])
      expect(await moreLabels()).toContain('Edit')
    })

    // F17 (DL-395). Bug: the actions left in edit mode, the heading repeating the title field,
    // or the details reshuffled below the form.
    it('hides the actions, heads the page "Editing <ID>", and keeps the details groups in place', async () => {
      await mountAt([READER], [ok(withActions('requirement.update', 'requirement.delete'))])
      const order = () =>
        [...document.querySelectorAll('main section > h3, main dt, main legend')].map((t) =>
          t.textContent!.replace(/\s+/g, ' ').replace('*', '').trim(),
        )
      const before = order()
      expect(moreButton()).not.toBeNull()

      await edit()

      expect(document.querySelector('h1')!.textContent!.trim()).toBe('Editing ERP-RQ-7')
      expect(moreButton()).toBeNull()
      // Priority, now a field, in its cell, then the same values in the groups (DL-451); a
      // requirement has no Planning. View mode has the summary line first, its Reporter there (R16.2).
      const groups = ['Overview', 'Priority', 'Parent', 'Restriction', 'People', 'Reporter']
      expect(before.slice(0, 5)).toEqual([
        'Priority',
        'Reporter',
        'Overview',
        'Parent',
        'Restriction',
      ])
      expect(order().slice(0, 6)).toEqual(groups)
      const grid = document.querySelector('form fieldset')!.parentElement!
      expect(grid.className).toContain('grid')
      expect(grid.parentElement!.querySelector('h3')!.textContent).toBe('Overview')
      expect(definition('Reporter')).toBe('Ben Ortiz')
    })

    it('turns the title, description, and priority into a form, focus on the title', async () => {
      const { wrapper } = await mountAt([READER], [ok(EDITOR)])

      await edit()

      expect(title().value).toBe('Refunds')
      expect(description().value).toBe(REFUNDS.description_md)
      expect(
        document.querySelector<HTMLInputElement>('input[name=edit-requirement-priority]:checked')!
          .value,
      ).toBe('high')
      expect(note().value).toBe('')
      expect(document.activeElement).toBe(title())
      // The status menu waits: its change would make the save a 409.
      expect(moreButton()).toBeNull()
      expect(wrapper.find('#description-heading').exists()).toBe(false)
      await expectNoA11yViolations(wrapper)
    })

    it('sends only what changed, with the version it started from and the note, then shows it and says so', async () => {
      const saved = { ...EDITOR, title: 'Refunds and returns', version: 2 }
      const patch = vi.spyOn(client, 'PATCH').mockResolvedValue(ok(saved))
      const { wrapper } = await mountAt([READER], [ok(EDITOR)])
      await edit()
      await type(title(), 'Refunds and returns')
      await type(note(), 'Returns too')

      await save()

      expect(patch).toHaveBeenCalledWith('/api/projects/{key}/requirements/{number}', {
        params: { path: { key: 'ERP', number: 7 } },
        body: { version: 1, title: 'Refunds and returns', change_note: 'Returns too' },
      })
      expect(wrapper.get('h1').text()).toBe('Refunds and returns')
      expect(document.title).toBe('ERP-RQ-7 · Waterline')
      expect(document.querySelector('#edit-requirement-title')).toBeNull()
      expect(document.activeElement).toBe(moreButton())
      await new Promise((resolve) => setTimeout(resolve, ANNOUNCE_DELAY_MS * 2))
      expect(live()).toBe('Requirement saved.')
    })

    // TD-144. Bug: the reporter not editable for those the API lets change it, or the picker
    // shown to those it would refuse.
    it('lets someone with requirement.reassign_reporter change the reporter', async () => {
      const editor = withActions('requirement.update', 'requirement.reassign_reporter')
      const patch = vi
        .spyOn(client, 'PATCH')
        .mockResolvedValue(ok({ ...editor, reporter_id: 'u-ana', reporter_name: 'Ana Ruiz' }))
      await mountAt([READER], [ok(editor)])
      await edit()
      expect(document.querySelector<HTMLInputElement>('#edit-requirement-reporter_id')!.value).toBe(
        'Ben Ortiz',
      )

      await choosePerson('edit-requirement-reporter_id', 'Ana')
      await save()

      expect(patch).toHaveBeenCalledWith('/api/projects/{key}/requirements/{number}', {
        params: { path: { key: 'ERP', number: 7 } },
        body: { version: 1, reporter_id: 'u-ana' },
      })
      expect(definition('Reporter')).toBe('Ana Ruiz')
    })

    // Bug: an emptied Reporter sent as `reporter_id: null`, met by the API's 422, not the form's own.
    it('refuses an empty Reporter before sending', async () => {
      const patch = vi.spyOn(client, 'PATCH')
      await mountAt(
        [READER],
        [ok(withActions('requirement.update', 'requirement.reassign_reporter'))],
      )
      await edit()
      const reporter = document.querySelector<HTMLInputElement>('#edit-requirement-reporter_id')!
      reporter.focus()
      reporter.value = ''
      reporter.dispatchEvent(new Event('input'))
      await flushPromises()

      await save()

      expect(patch).not.toHaveBeenCalled()
      expect(reporter.getAttribute('aria-invalid')).toBe('true')
      expect(document.activeElement).toBe(reporter)
    })

    it('shows the reporter read-only without it', async () => {
      await mountAt([READER], [ok(EDITOR)])
      await edit()

      expect(document.querySelector('#edit-requirement-reporter_id')).toBeNull()
      expect(definition('Reporter')).toBe('Ben Ortiz')
    })

    it.each([
      ['a saved title, a new revision, reloads it', 'r2', 2],
      ['a priority change, no new revision, leaves it', 'r1', 1],
    ] as const)('Revisions: %s', async (_case, current, loads) => {
      const before = { ...EDITOR, current_revision_id: 'r1' }
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        ok({ ...before, current_revision_id: current, version: 2 }),
      )
      const { wrapper, get } = await mountAt([READER], [ok(before)])
      const revisionCalls = () =>
        get.mock.calls.filter(
          (call) => call[0] === '/api/projects/{key}/requirements/{number}/revisions',
        )
      await wrapper.findAll('[role=tab]')[1]!.trigger('click')
      await flushPromises()
      expect(revisionCalls()).toHaveLength(1)

      await edit()
      await type(title(), 'Refunds and returns')
      await save()

      expect(revisionCalls()).toHaveLength(loads)
    })

    it('sends a description change, and a priority change without the note (design-doc §6.1)', async () => {
      const patch = vi.spyOn(client, 'PATCH').mockResolvedValue(ok(EDITOR))
      await mountAt([READER], [ok(EDITOR)])
      await edit()
      await type(description(), 'Shorter')
      await save()
      await edit()
      await choosePriority('low')
      await type(note(), 'Not a revision')
      await save()

      expect(patch.mock.calls.map((call) => (call[1] as { body: unknown }).body)).toEqual([
        { version: 1, description_md: 'Shorter' },
        { version: 1, priority: 'low' },
      ])
    })

    it('saving with nothing changed closes the form without a request', async () => {
      const patch = vi.spyOn(client, 'PATCH')
      await mountAt([READER], [ok(EDITOR)])
      await edit()

      await save()

      expect(patch).not.toHaveBeenCalled()
      expect(document.querySelector('#edit-requirement-title')).toBeNull()
      expect(document.activeElement).toBe(moreButton())
    })

    it('Cancel drops what was typed, focus back on Actions', async () => {
      const patch = vi.spyOn(client, 'PATCH')
      const { wrapper } = await mountAt([READER], [ok(EDITOR)])
      await edit()
      await type(title(), 'Something else')

      button('Cancel')!.click()
      await flushPromises()

      expect(patch).not.toHaveBeenCalled()
      expect(wrapper.get('h1').text()).toBe('Refunds')
      expect(document.activeElement).toBe(moreButton())
      await edit()
      expect(title().value).toBe('Refunds')
    })

    it('asks for a title before sending anything', async () => {
      const patch = vi.spyOn(client, 'PATCH')
      await mountAt([READER], [ok(EDITOR)])
      await edit()
      await type(title(), '  ')

      await save()

      expect(patch).not.toHaveBeenCalled()
      expect(title().getAttribute('aria-invalid')).toBe('true')
      expect(document.activeElement).toBe(title())
    })

    it("shows the server's 422 on the change note, with focus there", async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(422, {
          code: 'validation_error',
          message: 'The request is invalid.',
          details: {
            fields: [
              {
                loc: ['body', 'change_note'],
                message: 'At most 500 characters.',
                type: 'string_too_long',
              },
            ],
          },
        }),
      )
      await mountAt([READER], [ok(EDITOR)])
      await edit()
      await type(title(), 'Refunds and returns')
      await type(note(), 'x'.repeat(501))

      await save()

      expect(note().getAttribute('aria-invalid')).toBe('true')
      expect(document.activeElement).toBe(note())
    })

    // F17 put Priority above the description: a 422 on both focuses the one first on screen
    // (UI-FRM-6). Bug: the old order, focus skipping past Priority to the description.
    it('a 422 on the description and the priority focuses the priority, first on screen', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(422, {
          code: 'validation_error',
          message: 'The request is invalid.',
          details: {
            fields: [
              { loc: ['body', 'description_md'], message: 'Too long.', type: 'string_too_long' },
              { loc: ['body', 'priority'], message: 'Not a priority.', type: 'enum' },
            ],
          },
        }),
      )
      await mountAt([READER], [ok(EDITOR)])
      await edit()
      await choosePriority('low')
      await type(description(), 'Changed')

      await save()

      expect(
        document.activeElement!.closest('fieldset')!.querySelector('legend')!.textContent,
      ).toContain('Priority')
    })

    it('a 409 says someone else changed it, with Reload, and keeps what was typed (UI-FRM-7)', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(conflict())
      const { wrapper } = await mountAt([READER], [ok(EDITOR)])
      await edit()
      await type(title(), 'Refunds and returns')

      await save()

      const alert = wrapper.get('form[aria-label="Edit the requirement"] [role=alert]')
      expect(alert.text()).toContain('Someone else changed this while you were editing.')
      expect(alert.text()).toContain('Reload')
      expect(alert.element.contains(document.activeElement)).toBe(true)
      expect(title().value).toBe('Refunds and returns')
    })

    it('after a 403 it keeps the form and the version it started from while they still may edit', async () => {
      const patch = vi
        .spyOn(client, 'PATCH')
        .mockResolvedValueOnce(failed(403, { code: 'forbidden', message: '', details: {} }))
        .mockResolvedValue(conflict())
      const { get } = await mountAt(
        [READER],
        [ok(EDITOR), ok({ ...EDITOR, title: 'Changed meanwhile', version: 3 })],
      )
      await edit()
      await type(title(), 'Refunds and returns')

      await save()
      await save()

      expect(get.mock.calls.filter((c) => c[0] === '/api/projects/{key}')).toHaveLength(2)
      expect(title().value).toBe('Refunds and returns')
      // Someone else's save in between is still a conflict, not overwritten.
      expect((patch.mock.calls[1]![1] as { body: { version: number } }).body.version).toBe(1)
    })

    it('after a 403 that takes the permission, the form goes and the alert says why, with focus', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(403, { code: 'forbidden', message: '', details: {} }),
      )
      const { wrapper } = await mountAt([READER], [ok(EDITOR), ok(REFUNDS)])
      await edit()
      await type(title(), 'Refunds and returns')

      await save()

      expect(document.querySelector('#edit-requirement-title')).toBeNull()
      expect(moreButton()).toBeNull()
      const alert = wrapper.get('[role=alert]')
      expect(alert.text()).toContain("You don't have permission to edit this requirement.")
      expect(document.activeElement).toBe(alert.element)
    })

    it('a 404 means it was deleted since: the not-found page, settled', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(404, { code: 'not_found', message: '', details: {} }),
      )
      const { wrapper } = await mountAt(
        [READER],
        [ok(EDITOR), failed(404, { code: 'not_found', message: '', details: {} })],
      )
      await edit()
      await type(title(), 'Refunds and returns')

      await save()

      expect(document.querySelector('#edit-requirement-title')).toBeNull()
      expect(wrapper.get('h1').text()).not.toBe('Refunds')
      expect(document.activeElement).toBe(wrapper.get('h1').element)
    })

    it("a 404 on a visit's first page moves focus to the not-found h1 too (TD-90's sibling)", async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(404, { code: 'not_found', message: '', details: {} }),
      )
      const { wrapper } = await mountAt(
        [READER],
        [ok(EDITOR), failed(404, { code: 'not_found', message: '', details: {} })],
        undefined,
        { direct: true },
      )
      await edit()
      await type(title(), 'Refunds and returns')

      await save()

      expect(wrapper.get('h1').text()).toBe('Page not found')
      expect(document.activeElement).toBe(wrapper.get('h1').element)
      expect(document.title).toBe('Page not found · Waterline')
    })
  })

  describe('deleting (DL-287 to DL-289)', () => {
    const deletable = (extra: Partial<Requirement> = {}): Requirement => ({
      ...withActions('requirement.delete'),
      ...extra,
    })
    const dialog = () => document.querySelector<HTMLDialogElement>('dialog[open]')!
    const deleteCall = (del: { mock: { calls: unknown[][] } }) => del.mock.calls[0]

    it.each<Action[]>([[], ['requirement.delete']])(
      'offers Delete only to those who may delete it: %j',
      async (...actions) => {
        await mountAt([READER], [ok(withActions(...actions))])

        expect((await moreLabels()).includes('Delete…')).toBe(actions.length > 0)
      },
    )

    it('confirms, starting on Cancel, and lands on the tree saying where it went', async () => {
      const del = vi.spyOn(client, 'DELETE').mockResolvedValue(ok(undefined))
      const { router } = await mountAt([READER], [ok(deletable())])

      await more('Delete…')
      expect(dialog().querySelector('h2')!.textContent).toBe('Delete ERP-RQ-7?')
      expect(document.activeElement!.textContent!.trim()).toBe('Cancel')
      // No children: nothing to ask about them.
      expect(dialog().querySelector('fieldset')).toBeNull()
      expect(dialog().textContent).toContain("“Refunds” moves to the project's Trash")
      expect(dialog().textContent).toContain('Any pending approval request on it is cancelled.')
      await expectNoA11yViolations(dialog())
      dialog().querySelector('form')!.requestSubmit()
      await flushPromises()

      expect(deleteCall(del)).toEqual([
        '/api/projects/{key}/requirements/{number}',
        {
          params: {
            path: { key: 'ERP', number: 7 },
            query: { children: 'promote', tasks: 'detach' },
          },
        },
      ])
      expect(router.currentRoute.value.fullPath).toBe('/acme/projects/ERP/requirements')
      expect(router.options.history.state.deleted).toBe('ERP-RQ-7')
    })

    it('asks about its children when it has some, and deletes them too when chosen', async () => {
      const del = vi.spyOn(client, 'DELETE').mockResolvedValue(ok(undefined))
      await mountAt([READER], [ok(deletable({ has_children: true, can_delete_children: true }))])

      await more('Delete…')
      const promote = dialog().querySelector<HTMLInputElement>('input[value=promote]')!
      expect(promote.checked).toBe(true)
      expect(dialog().querySelector('legend')!.textContent).toBe('Its children')
      dialog().querySelector<HTMLInputElement>('input[value=delete]')!.click()
      await flushPromises()
      expect(dialog().textContent).toContain(
        'Any pending approval request on it and on its children is cancelled.',
      )
      await expectNoA11yViolations(dialog())
      dialog().querySelector('form')!.requestSubmit()
      await flushPromises()

      expect(deleteCall(del)![1]).toEqual({
        params: { path: { key: 'ERP', number: 7 }, query: { children: 'delete', tasks: 'detach' } },
      })
    })

    it("offers only promoting the children when the server says they can't all go (DL-222)", async () => {
      const del = vi.spyOn(client, 'DELETE').mockResolvedValue(ok(undefined))
      await mountAt([READER], [ok(deletable({ has_children: true, can_delete_children: false }))])

      await more('Delete…')
      expect(dialog().querySelector('input[type=radio]')).toBeNull()
      expect(dialog().textContent).toContain(
        "Its children move up to its parent. They can't be deleted with it",
      )
      dialog().querySelector('form')!.requestSubmit()
      await flushPromises()

      expect(deleteCall(del)![1]).toEqual({
        params: {
          path: { key: 'ERP', number: 7 },
          query: { children: 'promote', tasks: 'detach' },
        },
      })
    })

    it('asks about its tasks only when the delete touches some, the count following the children (DL-440)', async () => {
      const del = vi.spyOn(client, 'DELETE').mockResolvedValue(ok(undefined))
      await mountAt(
        [READER],
        [
          ok(
            deletable({
              has_children: true,
              can_delete_children: true,
              linked_task_count: 0,
              subtree_linked_task_count: 3,
              can_delete_tasks: true,
            }),
          ),
        ],
      )

      await more('Delete…')
      // None on it: nothing to ask while its children stay.
      expect(dialog().querySelector('input[name=delete-tasks]')).toBeNull()
      dialog().querySelector<HTMLInputElement>('input[name=delete-children][value=delete]')!.click()
      await flushPromises()
      const legends = [...dialog().querySelectorAll('legend')].map((l) =>
        l.textContent!.replace(/\s+/g, ' ').trim(),
      )
      expect(legends).toEqual(['Its children', 'Its tasks and its children’s (3)'])
      const keep = dialog().querySelector<HTMLInputElement>(
        'input[name=delete-tasks][value=detach]',
      )!
      expect(keep.checked).toBe(true)
      expect(keep.closest('label')!.textContent!.trim()).toBe('Keep them, without a requirement')
      dialog().querySelector<HTMLInputElement>('input[name=delete-tasks][value=delete]')!.click()
      await flushPromises()
      await expectNoA11yViolations(dialog())
      dialog().querySelector('form')!.requestSubmit()
      await flushPromises()

      expect(deleteCall(del)![1]).toEqual({
        params: { path: { key: 'ERP', number: 7 }, query: { children: 'delete', tasks: 'delete' } },
      })
    })

    it("says its tasks stay when the server says they can't go with it (design-doc §9)", async () => {
      const del = vi.spyOn(client, 'DELETE').mockResolvedValue(ok(undefined))
      await mountAt(
        [READER],
        [
          ok(
            deletable({
              linked_task_count: 2,
              subtree_linked_task_count: 2,
              can_delete_tasks: false,
            }),
          ),
        ],
      )

      await more('Delete…')
      expect(dialog().querySelector('input[name=delete-tasks]')).toBeNull()
      expect(dialog().textContent!.replace(/\s+/g, ' ')).toContain(
        "Its 2 tasks stay, without a requirement. They can't be deleted with it: you can't delete every task linked to it and its children yourself.",
      )
      dialog().querySelector('form')!.requestSubmit()
      await flushPromises()

      expect(deleteCall(del)![1]).toEqual({
        params: {
          path: { key: 'ERP', number: 7 },
          query: { children: 'promote', tasks: 'detach' },
        },
      })
    })

    it('puts Keep back each time it opens: a cancelled Delete them too never carries over', async () => {
      const del = vi.spyOn(client, 'DELETE').mockResolvedValue(ok(undefined))
      await mountAt(
        [READER],
        [
          ok(
            deletable({
              linked_task_count: 1,
              subtree_linked_task_count: 1,
              can_delete_tasks: true,
            }),
          ),
        ],
      )

      await more('Delete…')
      dialog().querySelector<HTMLInputElement>('input[name=delete-tasks][value=delete]')!.click()
      await flushPromises()
      ;[...dialog().querySelectorAll('button')]
        .find((b) => b.textContent!.trim() === 'Cancel')!
        .click()
      await flushPromises()
      await more('Delete…')

      expect(
        dialog().querySelector<HTMLInputElement>('input[name=delete-tasks][value=detach]')!.checked,
      ).toBe(true)
      dialog().querySelector('form')!.requestSubmit()
      await flushPromises()
      expect(deleteCall(del)![1]).toEqual({
        params: {
          path: { key: 'ERP', number: 7 },
          query: { children: 'promote', tasks: 'detach' },
        },
      })
    })

    it('says a single task stays when it may not go', async () => {
      await mountAt(
        [READER],
        [
          ok(
            deletable({
              linked_task_count: 1,
              subtree_linked_task_count: 1,
              can_delete_tasks: false,
            }),
          ),
        ],
      )

      await more('Delete…')

      expect(dialog().textContent!.replace(/\s+/g, ' ')).toContain(
        "Its task stays, without a requirement. It can't be deleted with it",
      )
    })

    it('ties the Trash note to the choice (UI-FRM-3)', async () => {
      await mountAt(
        [READER],
        [
          ok(
            deletable({
              linked_task_count: 2,
              subtree_linked_task_count: 2,
              can_delete_tasks: true,
            }),
          ),
        ],
      )

      await more('Delete…')

      const group = dialog().querySelector<HTMLElement>('fieldset[aria-describedby]')!
      expect(
        document.getElementById(group.getAttribute('aria-describedby')!)!.textContent,
      ).toContain("Restoring the requirement doesn't bring them back")
    })

    it('asks nothing about tasks once the children stay again, when only they have some', async () => {
      const del = vi.spyOn(client, 'DELETE').mockResolvedValue(ok(undefined))
      await mountAt(
        [READER],
        [
          ok(
            deletable({
              has_children: true,
              can_delete_children: true,
              linked_task_count: 0,
              subtree_linked_task_count: 2,
              can_delete_tasks: true,
            }),
          ),
        ],
      )

      await more('Delete…')
      dialog().querySelector<HTMLInputElement>('input[name=delete-children][value=delete]')!.click()
      await flushPromises()
      dialog().querySelector<HTMLInputElement>('input[name=delete-tasks][value=delete]')!.click()
      await flushPromises()
      dialog()
        .querySelector<HTMLInputElement>('input[name=delete-children][value=promote]')!
        .click()
      await flushPromises()

      expect(dialog().querySelector('input[name=delete-tasks]')).toBeNull()
      dialog().querySelector('form')!.requestSubmit()
      await flushPromises()
      expect(deleteCall(del)![1]).toEqual({
        params: {
          path: { key: 'ERP', number: 7 },
          query: { children: 'promote', tasks: 'detach' },
        },
      })
    })

    it('Cancel deletes nothing and returns focus to More actions', async () => {
      const del = vi.spyOn(client, 'DELETE')
      await mountAt([READER], [ok(deletable())])

      await more('Delete…')
      ;(document.activeElement as HTMLButtonElement).click()
      await flushPromises()

      expect(del).not.toHaveBeenCalled()
      expect(document.querySelector('dialog[open]')).toBeNull()
      expect(document.activeElement).toBe(moreButton())
    })

    it('a 403 says so in the dialog and reloads what the user may do (UI-FRM-7)', async () => {
      vi.spyOn(client, 'DELETE').mockResolvedValue(
        failed(403, { code: 'forbidden', message: '', details: {} }),
      )
      const { get, router } = await mountAt([READER], [ok(deletable()), ok(REFUNDS)])

      await more('Delete…')
      dialog().querySelector('form')!.requestSubmit()
      await flushPromises()

      expect(dialog().querySelector('[role=alert]')!.textContent).toContain(
        "You don't have permission to do that.",
      )
      expect(get.mock.calls.filter((c) => c[0] === '/api/projects/{key}')).toHaveLength(2)
      expect(itemCalls(get)).toHaveLength(2)
      expect(await moreLabels()).not.toContain('Delete…')
      expect(router.currentRoute.value.name).toBe('project-requirement')
    })

    it('a 404 (deleted since it loaded) closes the dialog onto the not-found page', async () => {
      vi.spyOn(client, 'DELETE').mockResolvedValue(
        failed(404, { code: 'not_found', message: '', details: {} }),
      )
      const { wrapper } = await mountAt(
        [READER],
        [ok(deletable()), failed(404, { code: 'not_found', message: '', details: {} })],
      )

      await more('Delete…')
      dialog().querySelector('form')!.requestSubmit()
      await flushPromises()

      expect(document.querySelector('dialog[open]')).toBeNull()
      expect(wrapper.get('h1').text()).toBe('Page not found')
      // Settled as a navigation: the Delete button that took focus back is gone (UI-SHL-9).
      expect(document.activeElement).toBe(wrapper.get('h1').element)
      expect(document.title).toBe('Page not found · Waterline')
    })
  })

  describe('Add task (DL-434)', () => {
    const TASKER = project({
      allowed_actions: ['project.view', 'requirement.view', 'task.view', 'task.create'],
    })
    const addTask = () =>
      [...document.querySelectorAll<HTMLButtonElement>('main button')].find(
        (b) => b.textContent!.trim() === 'Add task',
      )

    it('is in the header for those who may create tasks, and no one else', async () => {
      await mountAt([TASKER], [ok(REFUNDS)])
      expect(addTask()).toBeDefined()
      document.body.innerHTML = ''
      vi.restoreAllMocks()

      await mountAt([READER], [ok(REFUNDS)])
      expect(addTask()).toBeUndefined()
    })

    it('keeps the dialog while it says the requirement is gone, then shows the page gone once it closes', async () => {
      const gone = failed(404, { code: 'not_found', message: '', details: {} })
      const { wrapper, get } = await mountAt([TASKER], [ok(REFUNDS), gone])
      const others = get.getMockImplementation()!
      get.mockImplementation(((path: string, ...rest: unknown[]) =>
        path === '/api/projects/{key}/requirements'
          ? Promise.resolve(ok({ items: [requirementItem(7, 'Refunds')], truncated: false }))
          : (others as (...a: unknown[]) => unknown)(path, ...rest)) as never)
      vi.spyOn(client, 'POST').mockResolvedValue(gone)
      addTask()!.click()
      await flushPromises()
      const title = document.querySelector<HTMLInputElement>('#create-task-title')!
      title.value = 'Refund by card'
      title.dispatchEvent(new Event('input'))

      document.querySelector<HTMLFormElement>('dialog[open] form')!.requestSubmit()
      await flushPromises()
      // Still open, saying so at its field, focus there.
      expect(document.querySelector('dialog[open]')!.textContent).toContain(
        "The requirement you chose isn't there any more.",
      )
      expect(document.activeElement).toBe(document.querySelector('#create-task-requirement'))

      ;[...document.querySelectorAll<HTMLButtonElement>('dialog[open] button')]
        .find((b) => b.textContent!.trim() === 'Cancel')!
        .click()
      await flushPromises()

      expect(wrapper.get('h1').text()).toBe('Page not found')
      expect(document.activeElement).toBe(wrapper.get('h1').element)
    })

    it('creates a task for this requirement, landing on the backlog with it open', async () => {
      const { get, router } = await mountAt([TASKER], [ok(REFUNDS)])
      const others = get.getMockImplementation()!
      get.mockImplementation(((path: string, ...rest: unknown[]) =>
        path === '/api/projects/{key}/requirements'
          ? Promise.resolve(ok({ items: [requirementItem(7, 'Refunds')], truncated: false }))
          : (others as (...a: unknown[]) => unknown)(path, ...rest)) as never)
      const post = vi
        .spyOn(client, 'POST')
        .mockResolvedValue(ok({ number: 12 } as components['schemas']['TaskRead']))

      addTask()!.click()
      await flushPromises()
      expect(document.querySelector<HTMLInputElement>('#create-task-requirement')!.value).toBe(
        'ERP-RQ-7 Refunds',
      )
      const title = document.querySelector<HTMLInputElement>('#create-task-title')!
      title.value = 'Refund by card'
      title.dispatchEvent(new Event('input'))
      document.querySelector<HTMLFormElement>('dialog[open] form')!.requestSubmit()
      await flushPromises()

      expect(
        (post.mock.calls[0]![1] as { body: { requirement_id: string } }).body.requirement_id,
      ).toBe(REFUNDS.id)
      expect(router.currentRoute.value.fullPath).toBe('/acme/projects/ERP/tasks/backlog?open=TA-12')
    })
  })
})
