import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'

import { client } from '@/api/client'
import type { components } from '@/api/schema'
import { installRouteFocus } from '@/app/routeFocus'
import { useCurrentOrgStore } from '@/stores/currentOrg'
import { useCurrentUserStore } from '@/stores/currentUser'
import { openPicker } from '@/test/picker'
import { expectNoA11yViolations } from '@/test/a11y'
import { failed, me, ok } from '@/test/api'
import { stubDialog, stubResizeObserver, stubWidth } from '@/test/overlay'
import { requirementRead } from '@/test/requirements'
import { workstream } from '@/test/tasks'
import { project } from '@/test/projects'
import { savedFiltersAsked, savedFiltersQuery } from '@/test/savedFilters'
import { withTrailRoutes } from '@/test/router'
import { trail } from '@/test/trail'

import RequirementsView from './RequirementsView.vue'

type Project = components['schemas']['ProjectRead']
type Item = components['schemas']['RequirementItem']
type Tree = components['schemas']['RequirementTree']

const Page = { template: '<h1>page</h1>' }

const id = (n: number) => `0190f0a0-0000-7000-8000-${String(n).padStart(12, '0')}`
function item(number: number, title: string): Item {
  return {
    id: id(number),
    number,
    parent_id: null,
    title,
    status: 'draft',
    priority: 'medium',
    restriction_level: null,
    restriction_categories: [],
    current_revision_id: null,
    approved_revision_id: null,
    awaiting_approval: false,
    task_count: 0,
    tasks_done: 0,
    context: false,
  }
}
const TREE: Tree = { items: [item(1, 'Invoicing'), item(2, 'Payments')], truncated: false }
const READER = project({ allowed_actions: ['project.view', 'requirement.view'] })
// Someone who sees the project but no longer its content (an export-control change).
const READER_ONLY_PROJECT = () =>
  project({ allowed_actions: ['project.view'], restriction_categories: ['export_controlled'] })
const CREATOR = project({
  allowed_actions: ['project.view', 'requirement.view', 'requirement.create'],
})
const MOVER = project({
  allowed_actions: ['project.view', 'requirement.view', 'requirement.update'],
})

/** Mounts the page at `at`; `trees`, `projects`, and `requirements` (one's read) answer the GETs
 * in turn, the last one repeating. */
// The panel's title: the heading its ID and status describe (DL-489).
const panelTitle = () => document.querySelector('h2[aria-describedby]')!

async function mountAt(
  projects: Project[],
  trees: unknown[] = [ok(TREE)],
  {
    direct = false,
    at = '/acme/projects/ERP/requirements',
    requirements = [] as unknown[],
    state = undefined as Record<string, string> | undefined,
    // The latest approval request the panel's Approval section finds, or none.
    latest = null as components['schemas']['ApprovalRequestRead'] | null,
    // The project's workstreams, for the filter bar.
    workstreams = [] as components['schemas']['WorkstreamRead'][],
    // The project members a person filter's lookup finds.
    members = [] as { user_id: string; name: string }[],
  } = {},
) {
  useCurrentUserStore().me = me()
  const answers = { project: projects.map((p) => ok(p)), tree: [...trees], requirements }
  const next = (list: unknown[]) => (list.length > 1 ? list.shift() : list[0])
  const get = vi
    .spyOn(client, 'GET')
    .mockImplementation(((path: string) =>
      Promise.resolve(
        path === '/api/projects/{key}/requirements'
          ? next(answers.tree)
          : path === '/api/projects/{key}/workstreams'
            ? ok({ items: workstreams })
            : path === '/api/projects/{key}/members'
              ? ok({ items: members, total: members.length, limit: 20, offset: 0 })
              : path === '/api/projects/{key}/requirements/{number}/approval-requests'
                ? ok({ items: latest ? [latest] : [], total: latest ? 1 : 0, limit: 1, offset: 0 })
                : path === '/api/approval-requests/{request_id}'
                  ? ok(latest)
                  : path === '/api/projects/{key}/requirements/{number}/activity'
                    ? ok({ items: [], next_cursor: null })
                    : path === '/api/projects/{key}/requirements/{number}'
                      ? next(answers.requirements)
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
        component: RequirementsView,
        meta: { settlesItself: true },
      },
      {
        path: '/:orgSlug/projects/:key/requirements/:number',
        name: 'project-requirement',
        component: Page,
      },
      { path: '/:orgSlug/projects/:key/trash', name: 'project-trash', component: Page },
    ]),
  })
  installRouteFocus(router)
  // Arrived at from another page, as a reload after an action finds it: focus then settles on the
  // page's h1 (the first page of a visit keeps the browser's own focus, UI-SHL-9).
  // `direct`: the visit's first page, opened from a link.
  await router.push(direct ? at : '/')
  const wrapper = mount(
    { template: '<main><RouterView /></main>' },
    { global: { plugins: [router, PrimeVue] }, attachTo: document.body },
  )
  await router.push(state ? { path: at, state } : at)
  await flushPromises()
  return { wrapper, get, router }
}

type Spy = { mock: { calls: unknown[][] } }
const treeCalls = (get: Spy) =>
  get.mock.calls.filter((call) => call[0] === '/api/projects/{key}/requirements')
const projectCalls = (get: Spy) =>
  get.mock.calls.filter((call) => call[0] === '/api/projects/{key}')

// The tree's Move menu button: the trail's "…" fold is a menu button too.
const moveButton = () =>
  [...document.querySelectorAll<HTMLButtonElement>('button[aria-haspopup=menu]')].find(
    (b) => !b.closest('nav') && !b.closest('[aria-label=Filters]'),
  )

async function selectRow(title: string) {
  ;[...document.querySelectorAll<HTMLElement>('tbody tr')]
    .find((r) => r.textContent!.includes(title))!
    .click()
  await flushPromises()
}

async function moveUp(title: string) {
  await selectRow(title)
  moveButton()!.click()
  await flushPromises()
  ;[...document.querySelectorAll<HTMLElement>('[role=menuitem]')]
    .find((li) => li.textContent!.trim() === 'Move up')!
    .querySelector<HTMLElement>('[data-pc-section=itemcontent]')!
    .click()
  await flushPromises()
}

// The open requirement's Actions menu (R16.8): open it, choose an item.
const panelAction = (label: string) => panelChoose('Actions', label)
// Or another of its menu buttons, by name (its status button, DL-489).
async function panelChoose(button: string, label: string) {
  document.querySelector<HTMLButtonElement>(`button[aria-label="${button}"]`)!.click()
  await flushPromises()
  ;[...document.querySelectorAll<HTMLElement>('[role=menuitem]')]
    .find((li) => li.textContent!.trim() === label)!
    .querySelector<HTMLElement>('[data-pc-section=itemcontent]')!
    .click()
  await flushPromises()
}

beforeEach(() => {
  setActivePinia(createPinia())
  stubResizeObserver()
  stubDialog()
  // The overlay, below 80rem, unless a test widens it (DL-321, DL-383).
  stubWidth(false)
})
afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('RequirementsView', () => {
  // 15 s: past the 5 s default in a 4-core machine's full suite, under 1 s alone (TD-125).
  it(
    "shows the project's requirement tree, with the move menu for those who may move",
    { timeout: 15_000 },
    async () => {
      const { wrapper } = await mountAt([MOVER])

      expect(wrapper.get('h1').text()).toBe('ERP rollout requirements')
      // Its trail (DL-327, UI-SHL-14).
      expect(trail()).toEqual({
        links: [
          ['Acme Manufacturing', '/acme/projects'],
          ['ERP rollout', '/acme/projects/ERP'],
        ],
        current: 'Requirements',
      })
      expect(document.title).toBe('ERP requirements · Waterline')
      expect(wrapper.findAll('tbody tr').map((r) => r.find('td').text().trim())).toEqual([
        'Invoicing',
        'Payments',
      ])
      expect(wrapper.find('[role=alert]').exists()).toBe(false)
      // Once a requirement is selected (S5-C0i).
      expect(moveButton()).toBeUndefined()
      await selectRow('Payments')
      expect(moveButton()!.textContent!.trim()).toBe('Move ERP-RQ-2')
      await expectNoA11yViolations(wrapper)
    },
  )

  // Payments has one under it: Expand requirement shows only then (DL-494).
  const BRANCH = {
    items: [...TREE.items, { ...item(3, 'Card payments'), parent_id: id(2) }],
    truncated: false,
  }

  it('puts Expand requirement and Move on the filter line (R15.2)', async () => {
    const { wrapper } = await mountAt([MOVER], [ok(BRANCH)])

    const target = wrapper.get('#requirement-actions')
    // Nothing there, no hint either, until a requirement is selected (S5-C0i).
    expect(target.text()).toBe('')
    await selectRow('Payments')
    expect(target.findAll('button').map((b) => b.text())).toEqual([
      'Expand requirement',
      'Move ERP-RQ-2',
    ])
    expect(target.element.previousElementSibling!.getAttribute('aria-label')).toBe('Filters')
  })

  it('has no move menu for someone who may only read, but still Expand requirement', async () => {
    const { wrapper } = await mountAt([READER], [ok(BRANCH)])

    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
    await selectRow('Payments')
    expect(moveButton()).toBeUndefined()
    expect(wrapper.findAll('button').map((b) => b.text())).toContain('Expand requirement')
  })

  it("ends Add filter with its Saved filters group, for this project's requirements list (DL-450, S4-C15)", async () => {
    await mountAt([READER])

    await savedFiltersAsked()

    expect(savedFiltersQuery()).toEqual({
      project_id: [project().id],
      list: ['requirements'],
      limit: 200,
    })
  })

  it('links Trash in its header, filtered to requirements, for anyone who reads them (DL-350)', async () => {
    const { wrapper } = await mountAt([READER])

    const header = wrapper.get('header')
    const link = header.findAll('a').find((a) => a.text() === 'Trash')!
    expect(link.attributes('href')).toBe('/acme/projects/ERP/trash?type=requirement')
  })

  it("is the 403 page, without asking for the tree, for someone who can't read an export-controlled project's content", async () => {
    const { wrapper, get } = await mountAt([
      project({ allowed_actions: ['project.view'], restriction_categories: ['export_controlled'] }),
    ])

    expect(wrapper.get('h1').text()).toBe("You can't open this page")
    expect(wrapper.text()).toContain('only its members can read it')
    expect(treeCalls(get)).toEqual([])
  })

  it('names no reason on the 403 page when the project is not export-controlled', async () => {
    const { wrapper } = await mountAt([project({ allowed_actions: ['project.view'] })])

    expect(wrapper.text()).toContain(
      "Ask one of the project's admins if you need its requirements.",
    )
    expect(wrapper.text()).not.toContain('export-controlled')
  })

  it('says so when the project has no requirements yet', async () => {
    const { wrapper } = await mountAt([READER], [ok({ items: [], truncated: false })])

    expect(wrapper.get('h3').text()).toBe('No requirements yet')
    expect(wrapper.find('table').exists()).toBe(false)
    await expectNoA11yViolations(wrapper)
  })

  describe('the match count (R15.5)', () => {
    const count = () =>
      document.querySelector('span.whitespace-nowrap.text-text-muted')?.textContent?.trim()

    it("shows '2 requirements' under the tree once loaded, a context row not counted", async () => {
      await mountAt(
        [READER],
        [ok({ items: [...TREE.items, { ...item(3, 'Tax'), context: true }], truncated: false })],
      )

      expect(count()).toBe('2 requirements')
      const shown = document.querySelector('span.whitespace-nowrap.text-text-muted')!
      expect(
        document.querySelector('table')!.compareDocumentPosition(shown) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
    })

    it("shows '1 requirement' for one", async () => {
      await mountAt([READER], [ok({ items: [item(1, 'Invoicing')], truncated: false })])

      expect(count()).toBe('1 requirement')
    })

    it('shows no count for an empty list, which says so itself', async () => {
      await mountAt([READER], [ok({ items: [], truncated: false })])

      expect(document.querySelector('h3')!.textContent).toBe('No requirements yet')
      expect(count()).toBeUndefined()
    })

    it('shows no count while loading or on error', async () => {
      await mountAt([READER], [new Promise(() => {})])
      expect(count()).toBeUndefined()
      document.body.innerHTML = ''

      await mountAt([READER], [failed(500, { code: 'x', message: '', details: {} })])
      expect(count()).toBeUndefined()
    })

    it("shows '3+ requirements' when truncated", async () => {
      const items = [1, 2, 3].map((n) => item(n, `Req ${n}`))
      await mountAt([READER], [ok({ items, truncated: true })])

      expect(count()).toBe('3+ requirements')
    })

    // RQ-3 and RQ-4 under RQ-2, closed at first (S5-C0i, TD-161).
    const NESTED = [
      item(1, 'Invoicing'),
      item(2, 'Payments'),
      { ...item(3, 'Card payments'), parent_id: id(2) },
      { ...item(4, 'Bank transfers'), parent_id: id(2) },
    ]
    const announced = () =>
      document.querySelector('main > div > p[aria-live=polite]')!.textContent!.trim()
    const pressOn = async (title: string, code: string) => {
      ;[...document.querySelectorAll<HTMLElement>('tbody tr')]
        .find((r) => r.textContent!.includes(title))!
        .dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true }))
      await flushPromises()
    }

    it('the count says how many show', async () => {
      await mountAt([READER], [ok({ items: NESTED, truncated: false })])

      expect(count()).toBe('4 requirements, 2 shown')
      // The matches alone are said, so a branch opened or closed says nothing new.
      expect(announced()).toBe('4 requirements')
      await pressOn('Payments', 'ArrowRight')
      expect(announced()).toBe('4 requirements')
      await pressOn('Payments', 'ArrowLeft')
      expect(count()).toBe('4 requirements, 2 shown')
      expect(announced()).toBe('4 requirements')
    })

    it('the count says how many show of a capped tree', async () => {
      await mountAt([READER], [ok({ items: NESTED, truncated: true })])

      expect(count()).toBe('4+ requirements, 2 shown')
    })

    it('just the count when all show', async () => {
      await mountAt([READER], [ok({ items: NESTED, truncated: false })])
      expect(count()).toBe('4 requirements, 2 shown')

      await pressOn('Payments', 'ArrowRight')

      expect(count()).toBe('4 requirements')
    })

    it('just the count of the matches when filtered, a flat list', async () => {
      await mountAt(
        [READER],
        [ok({ items: [item(1, 'Invoicing'), ...NESTED.slice(2)], truncated: false })],
        { at: '/acme/projects/ERP/requirements?status=draft' },
      )

      expect(document.querySelectorAll('tbody tr')).toHaveLength(3)
      expect(count()).toBe('3 requirements')
    })
  })

  it('notes above the tree that it shows only the first 2,000 (DL-159)', async () => {
    const { wrapper } = await mountAt([READER], [ok({ ...TREE, truncated: true })])

    expect(wrapper.text()).toContain(
      'This project has more than 2,000 requirements. The tree shows the first 2,000.',
    )
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
  })

  it('shows an error with Try again when the tree fails to load, and loads it again', async () => {
    const { wrapper, get } = await mountAt(
      [READER],
      [failed(500, { code: 'internal_error', message: '', details: {} }), ok(TREE)],
    )
    expect(wrapper.find('table').exists()).toBe(false)

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Try again')!
      .trigger('click')
    await flushPromises()

    expect(treeCalls(get)).toHaveLength(2)
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
  })

  it('is the not-found page when the tree answers 404 (UI-FBK-14)', async () => {
    const { wrapper } = await mountAt(
      [READER],
      [failed(404, { code: 'not_found', message: '', details: {} })],
    )

    expect(wrapper.get('h1').text()).toBe('Page not found')
  })

  it('reloads the tree when a move finds it out of date (TD-85)', async () => {
    vi.spyOn(client, 'POST').mockResolvedValue(
      failed(404, { code: 'not_found', message: '', details: {} }),
    )
    const { wrapper, get } = await mountAt(
      [MOVER],
      [ok(TREE), ok({ items: [item(2, 'Payments'), item(1, 'Invoicing')], truncated: false })],
    )

    await moveUp('Payments')

    expect(treeCalls(get)).toHaveLength(2)
    expect(wrapper.findAll('tbody tr').map((r) => r.find('td').text().trim())).toEqual([
      'Payments',
      'Invoicing',
    ])
    expect(wrapper.get('[role=alert]').text()).toContain('the tree has been reloaded')
  })

  it("reloads what the user may do after a 403, and the menu goes if they can't move now (TD-85)", async () => {
    vi.spyOn(client, 'POST').mockResolvedValue(
      failed(403, { code: 'forbidden', message: '', details: {} }),
    )
    const { wrapper, get } = await mountAt([MOVER, READER])

    await moveUp('Payments')

    expect(projectCalls(get)).toHaveLength(2)
    expect(moveButton()).toBeUndefined()
    expect(wrapper.get('[role=alert]').text()).toContain(
      "You don't have permission to move this requirement.",
    )
  })

  it("leaves focus on Try again when a move's reload fails, saying so aloud (UI-FBK-15)", async () => {
    vi.spyOn(client, 'POST').mockResolvedValue(
      failed(422, { code: 'validation_error', message: 'The request is invalid.', details: {} }),
    )
    const { wrapper } = await mountAt(
      [MOVER],
      [ok(TREE), failed(500, { code: 'internal_error', message: '', details: {} })],
    )

    await moveUp('Payments')

    expect(wrapper.find('table').exists()).toBe(false)
    expect(wrapper.find('[role=alert]').text()).toContain("Couldn't load the requirements")
    expect(document.activeElement!.textContent!.trim()).toBe('Try again')
  })

  it.each([
    ['gone (404)', failed(404, { code: 'not_found', message: '', details: {} }), 'Page not found'],
    ['closed to them', ok(READER_ONLY_PROJECT()), "You can't open this page"],
  ])(
    'after a 403 on a move, a project now %s replaces the page, which settles (UI-SHL-9)',
    async (_, reload, heading) => {
      vi.spyOn(client, 'POST').mockResolvedValue(
        failed(403, { code: 'forbidden', message: '', details: {} }),
      )
      const { wrapper, get } = await mountAt([MOVER])
      get.mockImplementation(((path: string) =>
        Promise.resolve(path === '/api/projects/{key}/requirements' ? ok(TREE) : reload)) as never)

      await moveUp('Payments')

      expect(wrapper.get('h1').text()).toBe(heading)
      expect(document.activeElement).toBe(wrapper.get('h1').element)
      expect(document.title).toBe(`${heading} · Waterline`)
    },
  )

  it('re-selects the reloaded project in the shell, so the sidebar follows what they may do', async () => {
    vi.spyOn(client, 'POST').mockResolvedValue(
      failed(403, { code: 'forbidden', message: '', details: {} }),
    )
    await mountAt([MOVER, READER])

    await moveUp('Payments')

    expect(useCurrentOrgStore().project!.allowed_actions).toEqual(READER.allowed_actions)
  })

  it("a stale move's 404 on the tree is the 403 page when the content closed to them (export control)", async () => {
    vi.spyOn(client, 'POST').mockResolvedValue(
      failed(404, { code: 'not_found', message: '', details: {} }),
    )
    const { wrapper } = await mountAt(
      [MOVER, READER_ONLY_PROJECT()],
      [ok(TREE), failed(404, { code: 'not_found', message: '', details: {} })],
    )

    await moveUp('Payments')

    expect(wrapper.get('h1').text()).toBe("You can't open this page")
    expect(document.activeElement).toBe(wrapper.get('h1').element)
  })

  it('moves focus to the new h1 when a reload replaces the page, on the first page of a visit too', async () => {
    vi.spyOn(client, 'POST').mockResolvedValue(
      failed(403, { code: 'forbidden', message: '', details: {} }),
    )
    const { wrapper } = await mountAt([MOVER, READER_ONLY_PROJECT()], [ok(TREE)], { direct: true })

    await moveUp('Payments')

    expect(wrapper.get('h1').text()).toBe("You can't open this page")
    expect(document.activeElement).toBe(wrapper.get('h1').element)
    expect(document.title).toBe("You can't open this page · Waterline")
  })

  describe('New requirement', () => {
    const newButton = () =>
      [...document.querySelectorAll<HTMLButtonElement>('main button')].filter(
        (b) => b.textContent!.trim() === 'New requirement',
      )

    it('is in the header for those who may create, and not for readers', async () => {
      await mountAt([CREATOR])
      expect(newButton()).toHaveLength(1)
      document.body.innerHTML = ''

      await mountAt([READER])
      expect(newButton()).toHaveLength(0)
    })

    it.each([
      ['may create', CREATOR, 'Create one with New requirement, above.'],
      ['may only read', READER, "The project's members and admins can add them."],
    ])(
      'an empty project tells someone who %s how requirements are added, with one button at most',
      async (_, shown, sentence) => {
        const { wrapper } = await mountAt([shown], [ok({ items: [], truncated: false })])

        expect(wrapper.get('section section').text()).toContain(sentence)
        expect(wrapper.get('section section').find('button').exists()).toBe(false)
      },
    )

    it('creates one and lands on its page (DL-250)', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(ok(requirementRead(7, 'Refunds')))
      const { router } = await mountAt([CREATOR])

      await create()

      expect(router.currentRoute.value.fullPath).toBe('/acme/projects/ERP/requirements/7')
      expect(document.querySelector('dialog[open]')).toBeNull()
    })

    async function create(title = 'Refunds') {
      newButton()[0]!.click()
      await flushPromises()
      const field = document.querySelector<HTMLInputElement>('#create-requirement-title')!
      field.value = title
      field.dispatchEvent(new Event('input'))
      document.querySelector<HTMLFormElement>('dialog[open] form')!.requestSubmit()
      await flushPromises()
    }

    it('a 403 reloads what the user may do, and New requirement goes (UI-FRM-7)', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(
        failed(403, { code: 'forbidden', message: '', details: {} }),
      )
      const { get } = await mountAt([CREATOR, READER])

      await create()

      expect(projectCalls(get)).toHaveLength(2)
      expect(newButton()).toHaveLength(0)
    })

    it("a 404 reloads the tree, so a parent that's gone leaves the list", async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(
        failed(404, { code: 'not_found', message: '', details: {} }),
      )
      const { get } = await mountAt([CREATOR])

      await create()

      expect(treeCalls(get)).toHaveLength(2)
    })
  })
  it('says where a requirement deleted on its page went, with a link to Trash (DL-287)', async () => {
    await mountAt([READER], [ok(TREE)], { state: { deleted: 'ERP-RQ-7' } })

    const status = await vi.waitFor(() => {
      const found = [...document.querySelectorAll('main [aria-live=polite]')].find((p) =>
        p.textContent!.includes('moved to Trash'),
      )
      expect(found).toBeDefined()
      return found!
    })
    expect(status.textContent!.trim()).toBe('ERP-RQ-7 moved to Trash.Open Trash')
    expect(status.querySelector('a')!.getAttribute('href')).toBe('/acme/projects/ERP/trash')
    expect(document.activeElement).toBe(document.querySelector('main h1'))
  })

  describe('the side panel (UI-SHL-11, DL-262)', () => {
    const PAYMENTS = {
      ...requirementRead(2, 'Payments'),
      description_md: '## Acceptance Criteria\n\n1. Pays the invoice',
    }
    const UPDATABLE = { ...PAYMENTS, allowed_actions: ['requirement.update'] }
    const panel = () => document.querySelector<HTMLDialogElement>('dialog[open]')
    const idLink = (number: number) =>
      [...document.querySelectorAll<HTMLAnchorElement>('tbody a')].find(
        (a) => a.textContent === `ERP-RQ-${number}`,
      )!
    const inPanel = (label: string) =>
      [...panel()!.querySelectorAll<HTMLElement>('button, a')].find(
        (b) => b.textContent!.trim() === label || b.getAttribute('aria-label') === label,
      )
    const requirementCalls = (get: Spy) =>
      get.mock.calls.filter((call) => call[0] === '/api/projects/{key}/requirements/{number}')
    async function openFromTree(number: number) {
      idLink(number).focus()
      idLink(number).click()
      await flushPromises()
    }
    const NOT_FOUND = failed(404, { code: 'not_found', message: '', details: {} })

    it('an ID opens its requirement in the panel over the tree, named by its title, which takes focus', async () => {
      const { router, get } = await mountAt([READER], [ok(TREE)], {
        requirements: [ok(PAYMENTS)],
      })

      await openFromTree(2)

      expect(router.currentRoute.value.fullPath).toBe('/acme/projects/ERP/requirements?open=RQ-2')
      const dialog = panel()!
      const name = document.getElementById(dialog.getAttribute('aria-labelledby')!)!
      expect(name.textContent).toBe('Payments')
      expect(document.activeElement).toBe(name)
      expect(dialog.textContent).toContain('ERP-RQ-2')
      expect(dialog.textContent).toContain('Pays the invoice')
      expect(requirementCalls(get)[0]![1]).toEqual({ params: { path: { key: 'ERP', number: 2 } } })
      // The list keeps its place under it.
      expect(document.querySelectorAll('tbody tr[role=row]')).toHaveLength(2)
      expect(document.querySelector('main h1')!.textContent).toBe('ERP rollout requirements')
      await expectNoA11yViolations(document.body)
    })

    it("links Open full page to the requirement's page", async () => {
      await mountAt([READER], [ok(TREE)], { requirements: [ok(PAYMENTS)] })

      await openFromTree(2)

      expect(inPanel('Open full page')!.getAttribute('href')).toBe(
        '/acme/projects/ERP/requirements/2',
      )
    })

    it('Back closes it, and focus goes back to the ID that opened it', async () => {
      const { router } = await mountAt([READER], [ok(TREE)], { requirements: [ok(PAYMENTS)] })
      await openFromTree(2)

      router.back()
      await flushPromises()

      expect(router.currentRoute.value.fullPath).toBe('/acme/projects/ERP/requirements')
      expect(panel()).toBeNull()
      expect(document.activeElement).toBe(idLink(2))
    })

    it('Esc after opening it here goes Back, so history gains no entry', async () => {
      const { router } = await mountAt([READER], [ok(TREE)], { requirements: [ok(PAYMENTS)] })
      await openFromTree(2)
      // The web history records the entry before; the memory history the specs use doesn't.
      vi.spyOn(router.options.history, 'state', 'get').mockReturnValue({
        back: '/acme/projects/ERP/requirements',
      })
      const back = vi.spyOn(router, 'back')
      const replace = vi.spyOn(router, 'replace')

      // Esc: the native cancel, which the panel turns into a request to its page.
      panel()!.dispatchEvent(new Event('cancel', { cancelable: true }))
      await flushPromises()

      expect(back).toHaveBeenCalledOnce()
      expect(replace).not.toHaveBeenCalled()
    })

    it("its Parent row's ID swaps the panel to the parent, and it has no trail of its own (TD-106)", async () => {
      const child = { ...PAYMENTS, ancestors: [{ number: 1, title: 'Invoicing' }] }
      const parent = { ...requirementRead(1, 'Invoicing') }
      const { router } = await mountAt([READER], [ok(TREE)], {
        direct: true,
        at: '/acme/projects/ERP/requirements?open=RQ-2',
        requirements: [ok(child), ok(parent)],
      })
      expect(panel()!.querySelector('nav[aria-label=Breadcrumb]')).toBeNull()
      const link = inPanel('ERP-RQ-1')!
      expect(link.getAttribute('href')).toBe('/acme/projects/ERP/requirements?open=RQ-1')

      link.click()
      await flushPromises()

      expect(router.currentRoute.value.fullPath).toBe('/acme/projects/ERP/requirements?open=RQ-1')
      expect(panel()!.querySelector('h2')!.textContent!.trim()).toBe('Invoicing')
    })

    it("its Parent row's ID keeps the list's filters, the panel swapping over the filtered tree", async () => {
      const child = { ...PAYMENTS, ancestors: [{ number: 1, title: 'Invoicing' }] }
      await mountAt([READER], [ok(TREE)], {
        direct: true,
        at: '/acme/projects/ERP/requirements?status=draft&open=RQ-2',
        requirements: [ok(child)],
      })

      expect(inPanel('ERP-RQ-1')!.getAttribute('href')).toBe(
        '/acme/projects/ERP/requirements?status=draft&open=RQ-1',
      )
    })

    it('Close on a shared link replaces it with the list, focus on its h1', async () => {
      const { router } = await mountAt([READER], [ok(TREE)], {
        direct: true,
        at: '/acme/projects/ERP/requirements?open=RQ-2',
        requirements: [ok(PAYMENTS)],
      })
      expect(panel()).not.toBeNull()
      const replace = vi.spyOn(router, 'replace')

      inPanel('Close')!.click()
      await flushPromises()

      expect(replace).toHaveBeenCalledOnce()
      expect(router.currentRoute.value.fullPath).toBe('/acme/projects/ERP/requirements')
      expect(panel()).toBeNull()
      expect(document.activeElement).toBe(document.querySelector('main h1'))
    })

    it.each(['RQ-x', 'TA-2', '2', 'RQ-2x'])('?open=%s opens nothing', async (open) => {
      const { get } = await mountAt([READER], [ok(TREE)], {
        at: `/acme/projects/ERP/requirements?open=${open}`,
        requirements: [ok(PAYMENTS)],
      })

      expect(panel()).toBeNull()
      expect(requirementCalls(get)).toEqual([])
    })

    it('opens nothing for someone who may not read the content', async () => {
      const { get } = await mountAt([READER_ONLY_PROJECT()], [ok(TREE)], {
        at: '/acme/projects/ERP/requirements?open=RQ-2',
        requirements: [ok(PAYMENTS)],
      })

      expect(panel()).toBeNull()
      expect(requirementCalls(get)).toEqual([])
    })

    it('keeps the open requirement when the URL is corrected (a lowercase key)', async () => {
      const { router } = await mountAt([READER], [ok(TREE)], {
        direct: true,
        at: '/acme/projects/erp/requirements?open=RQ-2',
        requirements: [ok(PAYMENTS)],
      })

      expect(router.currentRoute.value.fullPath).toBe('/acme/projects/ERP/requirements?open=RQ-2')
      expect(panel()).not.toBeNull()
    })

    // DL-489, R0j.2, R0j.5. Bug: the actions left under the title's line, in the item's own block.
    it("has the status button, Actions, then Add task on the title's line, and none while editing", async () => {
      await mountAt(
        [project({ allowed_actions: [...MOVER.allowed_actions, 'task.create'] })],
        [ok(TREE)],
        {
          requirements: [ok(UPDATABLE)],
        },
      )
      await openFromTree(2)
      expect(inPanel('Change status of ERP-RQ-2')).toBeDefined()
      const line = document.createRange()
      line.setStart(panelTitle(), 0)
      line.setEnd(inPanel('Change status of ERP-RQ-2')!, 0)
      const box = line.commonAncestorContainer as Element

      expect(box.contains(inPanel('Close')!)).toBe(false)
      expect(
        [...box.querySelectorAll('button')].map(
          (b) => b.getAttribute('aria-label') ?? b.textContent!.trim(),
        ),
      ).toEqual(['Change status of ERP-RQ-2', 'Actions', 'Add task'])
      await expectNoA11yViolations(document.body)

      await panelAction('Edit')
      expect(
        ['Change status of ERP-RQ-2', 'Actions', 'Add task'].map((name) => inPanel(name)),
      ).toEqual([undefined, undefined, undefined])
    })

    it("a change made in the panel shows in the tree's row", async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        ok({ ...UPDATABLE, title: 'Card payments', status: 'in_progress', version: 2 }),
      )
      await mountAt([MOVER], [ok(TREE)], { requirements: [ok(UPDATABLE)] })
      await openFromTree(2)

      await panelChoose('Change status of ERP-RQ-2', 'In progress')

      const row = idLink(2).closest('tr')!
      expect(row.textContent).toContain('Card payments')
      expect(row.textContent).toContain('In progress')
      expect(document.getElementById(panel()!.getAttribute('aria-labelledby')!)!.textContent).toBe(
        'Card payments',
      )
    })

    it('a request no longer pending, as the panel finds it, leaves the row\'s "Awaiting approval" (Q12b)', async () => {
      const waiting = {
        items: [item(1, 'Invoicing'), { ...item(2, 'Payments'), awaiting_approval: true }],
        truncated: false,
      }
      await mountAt([READER], [ok(waiting)], { requirements: [ok(PAYMENTS)] })
      expect(idLink(2).closest('tr')!.textContent).toContain('Awaiting approval')

      await openFromTree(2)

      // The panel's approval section finds no request pending.
      expect(idLink(2).closest('tr')!.textContent).not.toContain('Awaiting approval')
    })

    it('a pending request the panel finds gives its row "Awaiting approval" (Q12b)', async () => {
      await mountAt([READER], [ok(TREE)], {
        requirements: [ok(PAYMENTS)],
        latest: {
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
        },
      })
      expect(idLink(2).closest('tr')!.textContent).not.toContain('Awaiting approval')

      await openFromTree(2)

      expect(idLink(2).closest('tr')!.textContent).toContain('Awaiting approval')
      expect(idLink(1).closest('tr')!.textContent).not.toContain('Awaiting approval')
      // And in the panel's header, beside its status (DL-386, F13).
      const panelTop = document.getElementById(panelTitle().getAttribute('aria-describedby')!)!
      expect(panelTop.textContent).toContain('Awaiting approval')
    })

    it("a Try again that loads it sends focus to the panel's title, not the page behind (UI-FBK-15)", async () => {
      await mountAt([READER], [ok(TREE)], {
        requirements: [
          failed(503, { code: 'unavailable', message: '', details: {} }),
          ok(PAYMENTS),
        ],
      })
      await openFromTree(2)
      const tryAgain = inPanel('Try again')!
      tryAgain.focus()

      tryAgain.click()
      await flushPromises()

      expect(panel()!.textContent).toContain('Pays the invoice')
      expect(document.activeElement).toBe(
        document.getElementById(panel()!.getAttribute('aria-labelledby')!),
      )
    })

    it("Esc in its edit form is the form's, so the panel keeps what was typed", async () => {
      await mountAt([MOVER], [ok(TREE)], { requirements: [ok(UPDATABLE)] })
      await openFromTree(2)
      await panelAction('Edit')
      const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })

      document.querySelector('#edit-requirement-title')!.dispatchEvent(esc)

      // Not cancelled, the browser would close the modal panel.
      expect(esc.defaultPrevented).toBe(true)
    })

    it("shows an archived project's banner in the panel, the list's being behind it", async () => {
      await mountAt([{ ...READER, archived: true }], [ok(TREE)], { requirements: [ok(PAYMENTS)] })

      await openFromTree(2)

      expect(panel()!.textContent).toContain('This project is archived. It is read-only.')
    })

    it("says so in the panel when the requirement isn't there, and reloads the tree", async () => {
      const { get } = await mountAt([READER], [ok(TREE)], { requirements: [NOT_FOUND] })

      await openFromTree(2)

      expect(panel()!.textContent).toContain("This requirement isn't there any more")
      expect(treeCalls(get)).toHaveLength(2)
      expect(document.querySelector('main h1')!.textContent).toBe('ERP rollout requirements')
    })

    it('a 403 that closes the content to them replaces the list, panel and all, with the 403 page', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(403, { code: 'forbidden', message: '', details: {} }),
      )
      const { wrapper } = await mountAt([MOVER, READER_ONLY_PROJECT()], [ok(TREE)], {
        requirements: [ok(UPDATABLE)],
      })
      await openFromTree(2)

      await panelChoose('Change status of ERP-RQ-2', 'In progress')

      expect(panel()).toBeNull()
      expect(wrapper.get('h1').text()).toBe("You can't open this page")
      expect(document.activeElement).toBe(wrapper.get('h1').element)
    })

    it('a delete in the panel closes it onto the reloaded tree, focus on the h1 (DL-287)', async () => {
      vi.spyOn(client, 'DELETE').mockResolvedValue(ok(undefined))
      const { router, get } = await mountAt(
        [READER],
        [ok(TREE), ok({ items: [item(1, 'Invoicing')], truncated: false })],
        { requirements: [ok({ ...PAYMENTS, allowed_actions: ['requirement.delete'] })] },
      )
      await openFromTree(2)

      await panelAction('Delete…')
      // The delete dialog, over the panel.
      const confirm = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1)!
      // The panel's opener doesn't take focus on the way, to be read out and then removed.
      const openerFocused = vi.fn()
      idLink(2).addEventListener('focus', openerFocused)
      confirm.querySelector('form')!.requestSubmit()
      await flushPromises()

      expect(openerFocused).not.toHaveBeenCalled()

      expect(document.querySelector('dialog[open]')).toBeNull()
      expect(router.currentRoute.value.fullPath).toBe('/acme/projects/ERP/requirements')
      expect(treeCalls(get)).toHaveLength(2)
      expect(document.querySelectorAll('tbody tr[role=row]')).toHaveLength(1)
      expect(document.activeElement).toBe(document.querySelector('main h1'))
      await vi.waitFor(() =>
        expect(document.querySelector('main')!.textContent).toContain('ERP-RQ-2 moved to Trash.'),
      )
      expect(document.activeElement).toBe(document.querySelector('main h1'))
    })
  })
})

describe('RequirementsView: the split pane, swapping, and unsaved edits (DL-321 to DL-324)', () => {
  const PAYMENTS = { ...requirementRead(2, 'Payments'), allowed_actions: ['requirement.update'] }
  const INVOICING = { ...requirementRead(1, 'Invoicing'), allowed_actions: ['requirement.update'] }
  const region = () => document.querySelector<HTMLElement>('aside[aria-label^="Requirement "]')
  const idLink = (number: number) =>
    [...document.querySelectorAll<HTMLAnchorElement>('tbody a')].find(
      (a) => a.textContent === `ERP-RQ-${number}`,
    )!
  const row = (number: number) => idLink(number).closest('tr')!
  const title = () => document.querySelector<HTMLElement>('main h2[tabindex="-1"]')
  const named = (label: string) =>
    [...document.querySelectorAll<HTMLElement>('button, a')].find(
      (b) => b.textContent!.trim() === label || b.getAttribute('aria-label') === label,
    )!
  const confirmation = () =>
    [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].find((d) =>
      d.textContent!.includes('Discard your changes?'),
    )
  async function openFromTree(number: number) {
    idLink(number).focus()
    idLink(number).click()
    await flushPromises()
  }
  async function typeInto(selector: string, text: string) {
    const field = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!
    field.value = text
    field.dispatchEvent(new Event('input'))
    await flushPromises()
  }
  async function pick(selector: string) {
    document.querySelector<HTMLInputElement>(selector)!.click()
    await flushPromises()
  }
  async function editTitle(text: string) {
    await panelAction('Edit')
    const field = document.querySelector<HTMLInputElement>('#edit-requirement-title')!
    field.value = text
    field.dispatchEvent(new Event('input'))
    await flushPromises()
  }

  it('opens beside the tree at 80rem and wider: a named region, the tree still usable', async () => {
    stubWidth(true)
    await mountAt([READER], [ok(TREE)], { requirements: [ok(PAYMENTS)] })

    await openFromTree(2)

    expect(region()!.getAttribute('aria-label')).toBe('Requirement ERP-RQ-2')
    expect(document.querySelector('dialog[open]')).toBeNull()
    expect(document.activeElement).toBe(title())
    expect(title()!.textContent!.trim()).toBe('Payments')
    expect(region()!.textContent).toContain('ERP-RQ-2')
    // Not a modal: the tree's controls aren't inert behind it.
    expect(document.querySelector('main [inert]')).toBeNull()
    await expectNoA11yViolations(document.body)
  })

  it("marks the open requirement's row by more than color: bold, and an Open label", async () => {
    stubWidth(true)
    await mountAt([READER], [ok(TREE)], { requirements: [ok(PAYMENTS)] })

    await openFromTree(2)

    expect(row(2).classList).toContain('bg-selected')
    expect(row(2).querySelector('.font-semibold')!.textContent).toBe('Payments')
    expect(row(2).textContent).toContain('Open')
    expect(idLink(2).getAttribute('aria-current')).toBe('true')
    expect(idLink(1).hasAttribute('aria-current')).toBe(false)
    expect(row(1).classList).not.toContain('bg-selected')
    expect(row(1).textContent).not.toContain('Open')
  })

  it('another ID swaps what it shows and the URL, focus on the new title', async () => {
    stubWidth(true)
    const { router } = await mountAt([READER], [ok(TREE)], {
      requirements: [ok(PAYMENTS), ok(INVOICING)],
    })
    await openFromTree(2)

    await openFromTree(1)

    expect(router.currentRoute.value.query.open).toBe('RQ-1')
    expect(region()!.getAttribute('aria-label')).toBe('Requirement ERP-RQ-1')
    expect(title()!.textContent!.trim()).toBe('Invoicing')
    expect(document.activeElement).toBe(title())
    expect(row(1).textContent).toContain('Open')
    expect(row(2).textContent).not.toContain('Open')
  })

  it('Close after a swap returns focus to the ID that opened what it shows', async () => {
    stubWidth(true)
    await mountAt([READER], [ok(TREE)], { requirements: [ok(PAYMENTS), ok(INVOICING)] })
    await openFromTree(2)
    await openFromTree(1)

    named('Close').click()
    await flushPromises()

    expect(region()).toBeNull()
    expect(document.activeElement).toBe(idLink(1))
  })

  it('Esc from inside closes it, back on the ID', async () => {
    stubWidth(true)
    await mountAt([READER], [ok(TREE)], { requirements: [ok(PAYMENTS)] })
    await openFromTree(2)

    title()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()

    expect(region()).toBeNull()
    expect(document.activeElement).toBe(idLink(2))
  })

  it('an edit with nothing changed closes without asking', async () => {
    await mountAt([MOVER], [ok(TREE)], { requirements: [ok(PAYMENTS)] })
    await openFromTree(2)
    await panelAction('Edit')

    named('Close').click()
    await flushPromises()

    expect(confirmation()).toBeUndefined()
    expect(document.querySelector('dialog[open]')).toBeNull()
  })

  it('Close with unsaved edits asks first, on Keep editing, naming the item and what happens', async () => {
    const { router } = await mountAt([MOVER], [ok(TREE)], { requirements: [ok(PAYMENTS)] })
    await openFromTree(2)
    await editTitle('Card payments')

    named('Close').click()
    await flushPromises()

    const asked = confirmation()!
    expect(asked.textContent).toContain(
      "Your edits to ERP-RQ-2 aren't saved. Closing the panel discards them.",
    )
    expect(document.activeElement!.textContent!.trim()).toBe('Keep editing')
    expect(named('Discard changes').className).toContain('danger')
    await expectNoA11yViolations(asked)
    expect(router.currentRoute.value.query.open).toBe('RQ-2')
  })

  // Each field the form keeps counts: a change to any one alone asks (DL-323).
  it.each([
    ['the title', () => typeInto('#edit-requirement-title', 'Card payments')],
    ['the description', () => typeInto('#edit-requirement-description', 'Pays by card.')],
    ['the priority', () => pick('input[name=edit-requirement-priority][value=high]')],
    ['the change note', () => typeInto('#edit-requirement-change-note', 'Why')],
  ])('a change to %s alone asks before Close', async (_, change) => {
    await mountAt([MOVER], [ok(TREE)], { requirements: [ok(PAYMENTS)] })
    await openFromTree(2)
    await panelAction('Edit')
    await change()

    named('Close').click()
    await flushPromises()

    expect(confirmation()).toBeDefined()
  })

  // F17: the title is in its field, so the panel's heading doesn't repeat it (DL-395).
  it('heads the panel "Editing <ID>" while editing, its title again afterwards', async () => {
    await mountAt([MOVER], [ok(TREE)], { requirements: [ok(PAYMENTS)] })
    await openFromTree(2)
    const heading = () => panelTitle().textContent!.trim()
    const title = heading()

    await panelAction('Edit')
    expect(heading()).toBe('Editing ERP-RQ-2')
    ;[
      ...document.querySelectorAll<HTMLButtonElement>(
        'form[aria-label="Edit the requirement"] button',
      ),
    ]
      .find((b) => b.textContent!.trim() === 'Cancel')!
      .click()
    await flushPromises()

    expect(heading()).toBe(title)
    expect(title).not.toBe('Editing ERP-RQ-2')
  })

  it('Keep editing keeps the panel and what was typed', async () => {
    const { router } = await mountAt([MOVER], [ok(TREE)], { requirements: [ok(PAYMENTS)] })
    await openFromTree(2)
    await editTitle('Card payments')
    named('Close').click()
    await flushPromises()

    named('Keep editing').click()
    await flushPromises()

    expect(confirmation()).toBeUndefined()
    expect(router.currentRoute.value.query.open).toBe('RQ-2')
    expect(document.querySelector<HTMLInputElement>('#edit-requirement-title')!.value).toBe(
      'Card payments',
    )
  })

  it('Discard changes closes it, and saves nothing', async () => {
    const patch = vi.spyOn(client, 'PATCH')
    const { router } = await mountAt([MOVER], [ok(TREE)], { requirements: [ok(PAYMENTS)] })
    await openFromTree(2)
    await editTitle('Card payments')
    named('Close').click()
    await flushPromises()

    named('Discard changes').click()
    await flushPromises()

    expect(router.currentRoute.value.query.open).toBeUndefined()
    expect(document.querySelector('dialog[open]')).toBeNull()
    expect(patch).not.toHaveBeenCalled()
  })

  it.each([
    ['another ID', () => openFromTree(1), 'Opening ERP-RQ-1 discards them.'],
    ['Open full page', () => named('Open full page').click(), 'Leaving this page discards them.'],
    ['Back', (router: Router) => router.back(), 'Closing the panel discards them.'],
  ])('%s with unsaved edits asks first, saying what happens', async (_, act, happens) => {
    const { router } = await mountAt([MOVER], [ok(TREE)], {
      requirements: [ok(PAYMENTS), ok(INVOICING)],
    })
    await openFromTree(2)
    await editTitle('Card payments')

    await act(router)
    await flushPromises()

    expect(confirmation()!.textContent).toContain(happens)
    expect(router.currentRoute.value.query.open).toBe('RQ-2')
  })

  describe('filters (DL-351, DL-441, DL-442)', () => {
    const FILTERED = '/acme/projects/ERP/requirements'
    // RQ-2 matches; RQ-1 is its ancestor, shown for context.
    const MATCHES: Tree = {
      items: [
        { ...item(1, 'Invoicing'), context: true },
        { ...item(2, 'Payments'), parent_id: id(1) },
      ],
      truncated: false,
    }
    const query = (get: Spy) =>
      (treeCalls(get).at(-1)![1] as { params: { query: unknown } }).params.query
    const chips = () =>
      [...document.querySelectorAll('[aria-label=Filters] button[aria-haspopup=dialog]')].map((b) =>
        b.textContent!.trim(),
      )

    it('has a filter bar with no search, and asks for the whole tree with nothing set', async () => {
      const { get } = await mountAt([READER])

      expect(document.querySelector('[aria-label=Filters]')).not.toBeNull()
      expect(document.querySelector('[aria-label=Filters] input[type=search]')).toBeNull()
      expect(query(get)).toEqual({})
    })

    it("sends the URL's filters, dropping a value the tree doesn't know, with a chip for each", async () => {
      const { get } = await mountAt([READER], [ok(MATCHES)], {
        at: `${FILTERED}?status=draft&status=bogus&priority=constructor&approval=awaiting&reporter=me&workstream__is_null=true`,
      })

      expect(query(get)).toEqual({ status: ['draft'], approval: ['awaiting'], reporter: ['me'] })
      expect(chips()).toEqual(['Status: Draft', 'Reporter: Me', 'Approval: Awaiting approval'])
    })

    it("drops an old link's none-of and Has tasks: no operator, no Has tasks filter (DL-442)", async () => {
      const { get } = await mountAt([READER], [ok(MATCHES)], {
        at: `${FILTERED}?priority=high&status__not=draft&reporter__not=me&has_tasks=true`,
      })

      expect(query(get)).toEqual({ priority: ['high'] })
      expect(chips()).toEqual(['Priority: High'])
    })

    it('shows the matches as a flat list with their parent paths, no move menu, and says how many match', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      const { wrapper } = await mountAt([MOVER], [ok(MATCHES)], { at: `${FILTERED}?status=draft` })

      const rowsShown = wrapper.findAll('tbody tr')
      expect(rowsShown).toHaveLength(1)
      expect(rowsShown[0]!.find('td').text()).toBe('Payments Under ERP-RQ-1 Invoicing')
      await selectRow('Payments')
      expect(moveButton()).toBeUndefined()
      expect(document.body.textContent).toContain('Moving is off while the tree is filtered')
      expect(document.querySelector('main > div > p[aria-live=polite]')!.textContent!.trim()).toBe(
        '1 requirement matches',
      )
      vi.useRealTimers()
      await expectNoA11yViolations(wrapper)
    })

    it('says no requirement matches, and Clear filters asks for the whole tree again', async () => {
      const { wrapper, get, router } = await mountAt(
        [READER],
        [ok({ items: [], truncated: false }), ok(TREE)],
        { at: `${FILTERED}?priority=high` },
      )

      expect(wrapper.text()).toContain('No requirements match these filters')
      ;[...document.querySelectorAll<HTMLButtonElement>('main button')]
        .find((b) => b.textContent!.trim() === 'Clear filters')!
        .click()
      await flushPromises()

      expect(router.currentRoute.value.fullPath).toBe(FILTERED)
      expect(query(get)).toEqual({})
      expect(wrapper.findAll('tbody tr')).toHaveLength(2)
      // The restored count is said (UI-FBK-8).
      expect(document.querySelector('main > div > p[aria-live=polite]')!.textContent!.trim()).toBe(
        '2 requirements',
      )
    })

    it('exports the matches: its link carries the filters (S3-C14)', async () => {
      await mountAt([READER], [ok(MATCHES)], { at: `${FILTERED}?status=draft&priority=high` })

      const link = [...document.querySelectorAll('a')].find((a) => a.textContent === 'Export CSV')!
      expect(link.getAttribute('href')).toBe(
        '/api/projects/ERP/requirements/export.csv?status=draft&priority=high',
      )
      expect(link.hasAttribute('download')).toBe(true)
    })

    it('says the cap was reached among the matches', async () => {
      const { wrapper } = await mountAt([READER], [ok({ ...MATCHES, truncated: true })], {
        at: `${FILTERED}?status=draft`,
      })

      expect(wrapper.text()).toContain(
        'More than 2,000 requirements match. The tree shows the first 2,000: narrow it with a filter.',
      )
    })

    it('offers the workstream filter to those who may read workstreams, naming each', async () => {
      const reader = project({
        allowed_actions: ['project.view', 'requirement.view', 'workstream.view'],
      })
      const { get } = await mountAt([reader], [ok(MATCHES)], {
        at: `${FILTERED}?workstream=${id(9)}`,
        workstreams: [workstream(9, 'Finance', true)],
      })

      expect(query(get)).toEqual({ workstream: [id(9)] })
      expect(chips()).toEqual(['Workstream: Finance (archived)'])
    })

    it('names the reporter a link filters by, looked up among the members', async () => {
      const { get } = await mountAt([READER], [ok(MATCHES)], {
        at: `${FILTERED}?reporter=${id(8)}`,
        members: [{ user_id: id(8), name: 'Dana Diaz' }],
      })

      expect(query(get)).toEqual({ reporter: [id(8)] })
      expect(chips()).toEqual(['Reporter: Dana Diaz'])
    })

    it("drops a workstream filter for someone who can't read workstreams, with no chip", async () => {
      const { get } = await mountAt([READER], [ok(MATCHES)], {
        at: `${FILTERED}?workstream=${id(9)}`,
      })

      expect(query(get)).toEqual({})
      expect(chips()).toEqual([])
      expect(get.mock.calls.some((call) => call[0] === '/api/projects/{key}/workstreams')).toBe(
        false,
      )
    })

    it('New requirement on a filtered tree offers every requirement as a parent, not only the matches', async () => {
      const whole: Tree = {
        items: [item(1, 'Invoicing'), item(2, 'Payments'), item(3, 'Reporting')],
        truncated: false,
      }
      const { get } = await mountAt([CREATOR], [ok(MATCHES), ok(whole)], {
        at: `${FILTERED}?status=draft`,
      })

      ;[...document.querySelectorAll<HTMLButtonElement>('main button')]
        .find((b) => b.textContent!.trim() === 'New requirement')!
        .click()
      await flushPromises()

      expect(query(get)).toBeUndefined()
      expect(await openPicker('create-requirement-parent')).toContain('ERP-RQ-3 Reporting')
    })

    it("says so when a filtered tree's parents can't load, and opens no dialog", async () => {
      await mountAt(
        [CREATOR],
        [ok(MATCHES), failed(500, { code: 'internal', message: '', details: {} })],
        { at: `${FILTERED}?status=draft` },
      )

      ;[...document.querySelectorAll<HTMLButtonElement>('main button')]
        .find((b) => b.textContent!.trim() === 'New requirement')!
        .click()
      await flushPromises()

      expect(document.querySelector('dialog[open]')).toBeNull()
      expect(document.body.textContent).toContain('the requirements to choose a parent from')
    })

    it("drops the parents' failure once the tree isn't filtered, so filtering again doesn't bring it back", async () => {
      const { router } = await mountAt(
        [CREATOR],
        [
          ok(MATCHES),
          failed(500, { code: 'internal', message: '', details: {} }),
          ok(TREE),
          ok(MATCHES),
        ],
        { at: `${FILTERED}?status=draft` },
      )
      ;[...document.querySelectorAll<HTMLButtonElement>('main button')]
        .find((b) => b.textContent!.trim() === 'New requirement')!
        .click()
      await flushPromises()
      expect(document.body.textContent).toContain('the requirements to choose a parent from')

      await router.replace(FILTERED)
      await flushPromises()
      expect(document.body.textContent).not.toContain('the requirements to choose a parent from')

      await router.replace(`${FILTERED}?priority=high`)
      await flushPromises()
      expect(document.body.textContent).not.toContain('the requirements to choose a parent from')
    })

    it('after a Try again that loads the parents, the closed dialog returns focus to New requirement', async () => {
      const whole: Tree = { items: [item(1, 'Invoicing')], truncated: false }
      await mountAt(
        [CREATOR],
        [ok(MATCHES), failed(500, { code: 'internal', message: '', details: {} }), ok(whole)],
        { at: `${FILTERED}?status=draft` },
      )
      ;[...document.querySelectorAll<HTMLButtonElement>('main button')]
        .find((b) => b.textContent!.trim() === 'New requirement')!
        .click()
      await flushPromises()

      ;[...document.querySelectorAll<HTMLButtonElement>('main button')]
        .find((b) => b.textContent!.trim() === 'Try again')!
        .click()
      await flushPromises()
      expect(document.querySelector('dialog[open]')).not.toBeNull()
      ;[...document.querySelectorAll<HTMLButtonElement>('dialog[open] button')]
        .find((b) => b.textContent!.trim() === 'Cancel')!
        .click()
      await flushPromises()

      expect(document.activeElement!.textContent!.trim()).toBe('New requirement')
    })

    it('offers Tasks, not Has tasks, in Add filter (DL-442, DL-443)', async () => {
      await mountAt([READER], [ok(MATCHES)])

      await savedFiltersAsked()

      // The filters, before the separator and the Saved filters group (S4-C15).
      const filters = document.querySelector('[role=separator]')!
      expect(
        [...document.querySelectorAll<HTMLElement>('[role=menuitem]')]
          .filter((li) => li.compareDocumentPosition(filters) & Node.DOCUMENT_POSITION_FOLLOWING)
          .map((li) => li.textContent!.trim()),
      ).toEqual(['Status', 'Priority', 'Reporter', 'Approval', 'Tasks'])
    })

    it('keeps Move off after Clear until the whole tree has loaded (DL-351)', async () => {
      let answer: (value: unknown) => void = () => {}
      const whole = new Promise((resolve) => (answer = resolve))
      const { router } = await mountAt([MOVER], [ok(MATCHES), whole], {
        at: `${FILTERED}?status=draft`,
      })

      await selectRow('Payments')
      await router.replace(FILTERED)
      await flushPromises()
      expect(moveButton()).toBeUndefined()

      // The match selected stays selected in the whole tree (DL-443), so Move is back.
      answer(ok(TREE))
      await flushPromises()
      expect(moveButton()).toBeDefined()
    })

    it("sends None for a workstream as the API's true, leaving out the values beside it", async () => {
      const reader = project({
        allowed_actions: ['project.view', 'requirement.view', 'workstream.view'],
      })
      const { get } = await mountAt([reader], [ok(MATCHES)], {
        at: `${FILTERED}?workstream=${id(9)}&workstream__is_null=true`,
      })

      expect(query(get)).toEqual({ workstream__is_null: true })
      expect(chips()).toEqual(['Workstream: None'])
    })

    it("sends the Tasks filter's None as has_tasks=false, with its chip, and exports it (DL-443)", async () => {
      const { get } = await mountAt([READER], [ok(MATCHES)], {
        at: `${FILTERED}?tasks__is_null=true&tasks=x`,
      })

      expect(query(get)).toEqual({ has_tasks: false })
      expect(chips()).toEqual(['Tasks: None'])
      const link = [...document.querySelectorAll('a')].find((a) => a.textContent === 'Export CSV')!
      expect(link.getAttribute('href')).toBe(
        '/api/projects/ERP/requirements/export.csv?has_tasks=false',
      )
    })

    it('opens a match over the filtered tree: its ID keeps the filters', async () => {
      await mountAt([READER], [ok(MATCHES)], { at: `${FILTERED}?status=draft` })

      const link = [...document.querySelectorAll('tbody a')].find(
        (a) => a.textContent === 'ERP-RQ-2',
      )!
      expect(link.getAttribute('href')).toBe(`${FILTERED}?status=draft&open=RQ-2`)
    })

    it('exports the whole tree with no filter set', async () => {
      await mountAt([READER])

      const link = [...document.querySelectorAll('a')].find((a) => a.textContent === 'Export CSV')!
      expect(link.getAttribute('href')).toBe('/api/projects/ERP/requirements/export.csv')
    })
  })
})
