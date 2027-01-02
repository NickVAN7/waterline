import { Kanban } from '@svar-ui/vue-kanban'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { client } from '@/api/client'
import type { components } from '@/api/schema'
import { installRouteFocus } from '@/app/routeFocus'
import { useCurrentUserStore } from '@/stores/currentUser'
import { listSetting } from '@/test/listSettings'
import { expectNoA11yViolations } from '@/test/a11y'
import { failed, me, ok } from '@/test/api'
import { project } from '@/test/projects'
import { savedFiltersAsked, savedFiltersQuery } from '@/test/savedFilters'
import { requirementId, requirementItem } from '@/test/requirements'
import { stubDialog, stubResizeObserver, stubWidth } from '@/test/overlay'
import { withTrailRoutes } from '@/test/router'
import { trail } from '@/test/trail'
import { phase, taskRead as read, workstream } from '@/test/tasks'

import TasksView from './TasksView.vue'

type Project = components['schemas']['ProjectRead']
type TaskItem = components['schemas']['TaskItem']

const Page = { template: '<h1>page</h1>' }
const id = (n: number) => `0190f0a0-0000-7000-8000-${String(n).padStart(12, '0')}`
function item(number: number, title: string, extra: Partial<TaskItem> = {}): TaskItem {
  return {
    id: id(number),
    number,
    title,
    type: 'feature',
    status: 'todo',
    priority: 'medium',
    severity: null,
    assignee_id: null,
    assignee_name: null,
    assignee_is_active: null,
    reviewer_id: null,
    reviewer_name: null,
    reviewer_is_active: null,
    requirement_id: null,
    phase_id: null,
    workstream_id: null,
    due_date: null,
    restriction_level: null,
    restriction_categories: [],
    ...extra,
  }
}
const LIST = { items: [item(1, 'Invoice run'), item(2, 'Tax codes')], truncated: false }
const READER = project({ allowed_actions: ['project.view', 'task.view'] })
const MOVER = project({ allowed_actions: ['project.view', 'task.view', 'task.update'] })
const NO_TASKS = project({ allowed_actions: ['project.view'] })

async function mountAt(
  at: string,
  projects: Project[] = [MOVER],
  {
    lists = [ok(LIST)] as unknown[],
    tasks = [] as unknown[],
    others = {} as Record<string, unknown>,
    state = undefined as Record<string, string> | undefined,
  } = {},
) {
  useCurrentUserStore().me = me()
  const next = (list: unknown[]) => (list.length > 1 ? list.shift() : list[0])
  const answers = { project: projects.map((p) => ok(p)), lists: [...lists], tasks: [...tasks] }
  // The open task's subtasks and History (S3-C24), empty unless a spec says otherwise.
  others = {
    '/api/projects/{key}/tasks/{number}/subtasks': ok({ items: [], truncated: false }),
    '/api/projects/{key}/tasks/{number}/activity': ok({ items: [], next_cursor: null }),
    ...others,
  }
  const get = vi
    .spyOn(client, 'GET')
    .mockImplementation(((path: string) =>
      Promise.resolve(
        path in others
          ? others[path]
          : path === '/api/projects/{key}/tasks'
            ? next(answers.lists)
            : path === '/api/projects/{key}/tasks/{number}'
              ? next(answers.tasks)
              : next(answers.project),
      )) as never)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: withTrailRoutes([
      { path: '/', name: 'my-work', component: Page },
      { path: '/status', name: 'status', component: Page },
      {
        path: '/:orgSlug/projects/:key/tasks/backlog',
        name: 'project-backlog',
        component: TasksView,
        meta: { settlesItself: true },
      },
      {
        path: '/:orgSlug/projects/:key/tasks/board',
        name: 'project-board',
        component: TasksView,
        meta: { settlesItself: true },
      },
      { path: '/:orgSlug/projects/:key/trash', name: 'project-trash', component: Page },
      { path: '/:orgSlug/projects/:key/tasks/:number', name: 'project-task', component: Page },
    ]),
  })
  installRouteFocus(router)
  await router.push('/')
  const wrapper = mount(
    { template: '<main><RouterView /></main>' },
    { global: { plugins: [router, PrimeVue] }, attachTo: document.body },
  )
  await router.push(state ? { path: at, state } : at)
  await flushPromises()
  return { wrapper, get, router }
}

type Spy = { mock: { calls: unknown[][] } }
// The list requests' queries, in order.
const listQueries = (get: Spy) =>
  get.mock.calls
    .filter((call) => call[0] === '/api/projects/{key}/tasks')
    .map((call) => (call[1] as { params: { query: unknown } }).params.query)
const ids = () =>
  [...document.querySelectorAll('tbody tr[data-task-row]')].map(
    (row) => row.querySelector('a')!.textContent,
  )
const moveButton = () =>
  [...document.querySelectorAll<HTMLButtonElement>('button[aria-haspopup=menu]')].find((b) =>
    b.textContent!.trim().startsWith('Move'),
  )
// Move shows only once a task is selected (DL-466).
async function selectFirstRow() {
  document.querySelector<HTMLElement>('tbody tr[data-task-row]')?.click()
  await flushPromises()
}
// The count's region is the page's last; the deleted message's (SuccessStatus) comes before it.
const live = () =>
  [...document.querySelectorAll('main > div > p[aria-live=polite]')].at(-1)?.textContent?.trim()
const BACKLOG = '/acme/projects/ERP/tasks/backlog'
// The open task's Actions menu (R16.8): open it, choose an item.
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
const chip = (text: string) =>
  [...document.querySelectorAll('button[aria-haspopup=dialog]')].find(
    (b) => b.textContent!.trim() === text,
  )
// Everything a member reads, the references included (DL-428).
const CONTENT = project({
  allowed_actions: [
    'project.view',
    'task.view',
    'task.update',
    'workstream.view',
    'phase.view',
    'requirement.view',
  ],
})
const REFERENCE_LISTS = {
  '/api/projects/{key}/workstreams': ok({
    items: [workstream(21, 'Finance'), workstream(22, 'Legacy', true)],
    truncated: false,
  }),
  '/api/projects/{key}/phases': ok({
    items: [phase(31, 'Build')],
    truncated: false,
  }),
  '/api/projects/{key}/requirements': ok({
    items: [requirementItem(3, 'Vendor master')],
    truncated: false,
  }),
}

beforeEach(() => {
  setActivePinia(createPinia())
  stubResizeObserver()
  stubDialog()
  stubWidth(false)
  // jsdom lays nothing out: the backlog's virtual scroller would draw no rows (traps.md).
  vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockReturnValue(document.body)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(480)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(960)
})
afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('TasksView: the backlog', () => {
  it("lists the project's open tasks in its order, Done and Cancelled left out (DL-346)", async () => {
    const { wrapper, get } = await mountAt(BACKLOG)

    expect(wrapper.get('h1').text()).toBe('ERP rollout tasks')
    expect(document.title).toBe('ERP tasks · Waterline')
    expect(trail()).toEqual({
      links: [
        ['Acme Manufacturing', '/acme/projects'],
        ['ERP rollout', '/acme/projects/ERP'],
      ],
      current: 'Tasks',
    })
    expect(listQueries(get)).toEqual([{ status__not: ['done', 'cancelled'] }])
    expect(ids()).toEqual(['ERP-TA-1', 'ERP-TA-2'])
    expect(live()).toBe('2 tasks')
    await expectNoA11yViolations(wrapper)
  })

  it("ends Add filter with its Saved filters group, for this project's tasks list (DL-450, S4-C15)", async () => {
    await mountAt(BACKLOG)

    await savedFiltersAsked()

    expect(savedFiltersQuery()).toEqual({ project_id: [project().id], list: ['tasks'], limit: 200 })
  })

  it('has the Backlog view current in the task views', async () => {
    await mountAt(BACKLOG)

    const views = document.querySelector('nav[aria-label="Task views"]')!
    const current = views.querySelector('a[aria-current=page]')!
    expect(current.textContent).toBe('Backlog')
    expect(current.getAttribute('href')).toBe(BACKLOG)
  })

  // R0f.1: `PageTabs`, whose strip wraps at 320 px; it stays pulled up to the header.
  it('has its views on a strip that wraps', async () => {
    await mountAt(BACKLOG)

    const views = document.querySelector('nav[aria-label="Task views"]')!
    expect([...views.classList]).toEqual(expect.arrayContaining(['-mt-3', 'flex-wrap']))
  })

  it('has the move menu for those who may update tasks, and not for readers', async () => {
    await mountAt(BACKLOG, [MOVER])
    await selectFirstRow()
    expect(moveButton()).toBeDefined()
    document.body.innerHTML = ''

    await mountAt(BACKLOG, [READER])
    await selectFirstRow()

    expect(ids()).toEqual(['ERP-TA-1', 'ERP-TA-2'])
    expect(moveButton()).toBeUndefined()
  })

  it("is the 403 page, without asking for the tasks, for someone who can't read them", async () => {
    const { wrapper, get } = await mountAt(BACKLOG, [NO_TASKS])

    expect(wrapper.get('h1').text()).toBe("You can't open this page")
    expect(listQueries(get)).toEqual([])
  })

  it('has no Trash link', async () => {
    await mountAt(BACKLOG, [READER])

    const trash = [...document.querySelectorAll('a')].filter((a) => a.textContent === 'Trash')
    expect(trash).toEqual([])
  })

  it('links Export CSV to the file of what the list shows (S3-C14)', async () => {
    await mountAt(`${BACKLOG}?q=ledger&priority=high&sort=priority`)

    const file = [...document.querySelectorAll('a')].find((a) => a.textContent === 'Export CSV')!
    expect(file.hasAttribute('download')).toBe(true)
    expect(file.getAttribute('href')).toBe(
      '/api/projects/ERP/tasks/export.csv?priority=high&status__not=done&status__not=cancelled&q=ledger&sort=priority',
    )
  })

  describe('the filter bar (DL-419, DL-425)', () => {
    it('searches the title', async () => {
      const { get } = await mountAt(`${BACKLOG}?q=ledger`)

      expect(listQueries(get)).toEqual([{ status__not: ['done', 'cancelled'], q: 'ledger' }])
      expect(document.querySelector<HTMLInputElement>('input[type=search]')!.value).toBe('ledger')
    })

    it('Show done and cancelled sends no status, and is checked in List settings', async () => {
      const { wrapper, get } = await mountAt(`${BACKLOG}?closed=true`)

      expect(listQueries(get)).toEqual([{}])
      expect(await listSetting(wrapper)).toEqual({
        label: 'Show done and cancelled',
        checked: true,
      })
    })

    it('a Status filter decides the statuses itself, Done included', async () => {
      const { get } = await mountAt(`${BACKLOG}?status=done`)

      expect(listQueries(get)).toEqual([{ status: ['done'] }])
    })

    it("drops an old link's none-of, still leaving out Done and Cancelled (DL-442)", async () => {
      const { get } = await mountAt(`${BACKLOG}?status__not=blocked&type__not=bug&priority=high`)

      expect(listQueries(get)).toEqual([{ priority: ['high'], status__not: ['done', 'cancelled'] }])
    })

    it("drops an old link's unknown values, and a type the project doesn't offer", async () => {
      const { get } = await mountAt(
        `${BACKLOG}?priority=urgent&priority=constructor&status=toString&type=config&type=bug`,
        [
          project({
            type: 'software',
            task_types: ['feature', 'bug', 'chore', 'spike'],
            allowed_actions: ['project.view', 'task.view'],
          }),
        ],
      )

      expect(listQueries(get)).toEqual([{ type: ['bug'], status__not: ['done', 'cancelled'] }])
    })

    it('says when nothing matches, with Clear filters', async () => {
      await mountAt(`${BACKLOG}?q=nothing`, [MOVER], {
        lists: [ok({ items: [], truncated: false })],
      })

      expect(document.querySelector('h3')!.textContent).toBe('No tasks match “nothing”')
      expect(
        [...document.querySelectorAll('button')].some((b) => b.textContent === 'Clear filters'),
      ).toBe(true)
      expect(live()).toBe('0 tasks')
    })
  })

  it('says so when the project has no open tasks, pointing to the toggle', async () => {
    await mountAt(BACKLOG, [MOVER], { lists: [ok({ items: [], truncated: false })] })

    expect(document.querySelector('h3')!.textContent).toBe('No open tasks')
    expect(document.body.textContent).toContain(
      'Done and cancelled tasks are hidden: turn on Show done and cancelled in List settings to see them.',
    )
  })

  it('notes above the list that it shows only the first 2,000 (DL-159)', async () => {
    await mountAt(BACKLOG, [MOVER], { lists: [ok({ ...LIST, truncated: true })] })

    expect(document.body.textContent).toContain(
      'More than 2,000 tasks match. The backlog shows the first 2,000: narrow it with a search or a filter.',
    )
  })

  describe.each([
    ['backlog', BACKLOG],
    ['board', '/acme/projects/ERP/tasks/board'],
  ])('the match count on the %s (R15.5)', (name, at) => {
    const count = () =>
      document.querySelector('span.whitespace-nowrap.text-text-muted')?.textContent?.trim()
    const three = { items: [1, 2, 3].map((n) => item(n, `Task ${n}`)), truncated: false }

    it("shows '3 tasks' once loaded: under the backlog, beside the board's bar", async () => {
      await mountAt(at, [MOVER], { lists: [ok(three)] })

      expect(count()).toBe('3 tasks')
      const shown = document.querySelector('span.whitespace-nowrap.text-text-muted')!
      const beside = shown.previousElementSibling!.getAttribute('aria-label') === 'Filters'
      expect(beside).toBe(name === 'board')
    })

    it("shows '1 task' for one", async () => {
      await mountAt(at, [MOVER], { lists: [ok({ items: [item(1, 'Only')], truncated: false })] })

      expect(count()).toBe('1 task')
    })

    it('for an empty list, shows no count under the backlog', async () => {
      await mountAt(at, [MOVER], { lists: [ok({ items: [], truncated: false })] })

      expect(count()).toBe(name === 'board' ? '0 tasks' : undefined)
    })

    it('shows no count while loading or on error', async () => {
      await mountAt(at, [MOVER], { lists: [new Promise(() => {})] })
      expect(count()).toBeUndefined()
      document.body.innerHTML = ''

      await mountAt(at, [MOVER], {
        lists: [failed(500, { code: 'x', message: '', details: {} })],
      })
      expect(count()).toBeUndefined()
    })

    it("shows '3+ tasks' when truncated", async () => {
      await mountAt(at, [MOVER], { lists: [ok({ ...three, truncated: true })] })

      expect(count()).toBe('3+ tasks')
    })
  })

  describe('the person and reference filters (DL-428)', () => {
    const PERSON = id(51)
    const members = (...people: [string, string][]) =>
      ok({
        items: people.map(([user_id, name]) => ({ user_id, name, email: `${name}@acme.example` })),
        total: people.length,
      })
    const memberQueries = (get: Spy) =>
      get.mock.calls
        .filter((call) => call[0] === '/api/projects/{key}/members')
        .map((call) => (call[1] as { params: { query: unknown } }).params.query)

    it('sends Me, a person, None, and references as the API takes them, dropping a none-of', async () => {
      const { get } = await mountAt(
        `${BACKLOG}?assignee=me&assignee=${PERSON}&reviewer__is_null=true` +
          `&workstream__not=${id(21)}&phase__is_null=true&requirement=${requirementId(3)}` +
          `&reviewer__not=${PERSON}`,
        [CONTENT],
        { others: { ...REFERENCE_LISTS, '/api/projects/{key}/members': members() } },
      )

      expect(listQueries(get)).toEqual([
        {
          assignee: ['me', PERSON],
          requirement: [requirementId(3)],
          reviewer__is_null: true,
          phase__is_null: true,
          status__not: ['done', 'cancelled'],
        },
      ])
    })

    it('takes a link with both values and None as None, as its chip says', async () => {
      const { get } = await mountAt(`${BACKLOG}?assignee=me&assignee__is_null=true`, [CONTENT], {
        others: REFERENCE_LISTS,
      })

      expect(listQueries(get)).toEqual([
        { assignee__is_null: true, status__not: ['done', 'cancelled'] },
      ])
      expect(chip('Assignee: None')).toBeDefined()
    })

    it("drops an old link's values that aren't ids, and Me on a reference", async () => {
      const { get } = await mountAt(
        `${BACKLOG}?assignee=bob&reviewer__is_null=yes&phase=me&workstream=${id(21)}`,
        [CONTENT],
        { others: REFERENCE_LISTS },
      )

      expect(listQueries(get)).toEqual([
        { workstream: [id(21)], status__not: ['done', 'cancelled'] },
      ])
    })

    it('names the people in the URL from the members list, an unknown one "Unknown person"', async () => {
      const gone = id(52)
      const { get } = await mountAt(
        `${BACKLOG}?assignee=me&assignee=${PERSON}&reviewer=${gone}`,
        [CONTENT],
        {
          others: {
            ...REFERENCE_LISTS,
            '/api/projects/{key}/members': members([PERSON, 'Bob Baker']),
          },
        },
      )

      expect(memberQueries(get)).toEqual([{ user_id: [PERSON, gone], limit: 2 }])
      expect(chip('Assignee: Me, Bob Baker')).toBeDefined()
      expect(chip('Reviewer: Unknown person')).toBeDefined()
    })

    it('names someone the members list leaves out from the tasks they hold', async () => {
      await mountAt(`${BACKLOG}?assignee=${PERSON}`, [CONTENT], {
        lists: [
          ok({
            items: [item(1, 'Invoice run', { assignee_id: PERSON, assignee_name: 'Gus Gone' })],
            truncated: false,
          }),
        ],
        others: { ...REFERENCE_LISTS, '/api/projects/{key}/members': members() },
      })

      expect(chip('Assignee: Gus Gone')).toBeDefined()
    })

    it('says "…" for the names and references until they load, not "Unknown"', async () => {
      const never = new Promise(() => {})
      await mountAt(`${BACKLOG}?assignee=${PERSON}&phase=${id(31)}`, [CONTENT], {
        others: {
          ...REFERENCE_LISTS,
          '/api/projects/{key}/members': never,
          '/api/projects/{key}/phases': never,
        },
      })

      expect(chip('Assignee: …')).toBeDefined()
      expect(chip('Phase: …')).toBeDefined()
    })

    it('names the references from their project lists, archived workstreams too', async () => {
      const { get } = await mountAt(
        `${BACKLOG}?workstream=${id(22)}&phase=${id(31)}&requirement=${requirementId(3)}`,
        [CONTENT],
        { others: REFERENCE_LISTS },
      )

      const workstreams = get.mock.calls.find((c) => c[0] === '/api/projects/{key}/workstreams')!
      expect((workstreams[1] as { params: { query: unknown } }).params.query).toEqual({
        include_archived: true,
      })
      expect(chip('Workstream: Legacy (archived)')).toBeDefined()
      expect(chip('Phase: Build')).toBeDefined()
      expect(chip('Requirement: ERP-RQ-3 Vendor master')).toBeDefined()
    })

    it("leaves out a reference filter, and its URL value, for someone who can't read that list", async () => {
      const { get } = await mountAt(`${BACKLOG}?phase=${id(31)}&assignee=me`, [MOVER], {
        others: REFERENCE_LISTS,
      })

      expect(listQueries(get)).toEqual([{ assignee: ['me'], status__not: ['done', 'cancelled'] }])
      expect(get.mock.calls.some((c) => String(c[0]).endsWith('/phases'))).toBe(false)
      expect(chip('Assignee: Me')).toBeDefined()
      expect(document.body.textContent).not.toContain('Phase')
    })

    it('says when the references fail to load, and loads them again with Try again', async () => {
      const { get } = await mountAt(`${BACKLOG}?phase=${id(31)}`, [CONTENT], {
        others: {
          ...REFERENCE_LISTS,
          '/api/projects/{key}/phases': failed(500, { code: 'x', message: '', details: {} }),
        },
      })

      expect(document.body.textContent).toContain(
        "Couldn't load the workstreams, phases, and requirements to filter by",
      )
      // The chip stays: the filter still applies.
      expect(chip('Phase: Unknown')).toBeDefined()
      const before = get.mock.calls.filter((c) => String(c[0]).endsWith('/phases')).length
      ;[...document.querySelectorAll('button')]
        .find((b) => b.textContent!.trim() === 'Try again')!
        .click()
      await flushPromises()

      expect(get.mock.calls.filter((c) => String(c[0]).endsWith('/phases'))).toHaveLength(
        before + 1,
      )
    })
  })

  describe('the sort (design-doc §6, S4-C15)', () => {
    const header = (name: string) =>
      [...document.querySelectorAll<HTMLButtonElement>('th button')].find(
        (b) => b.textContent!.trim() === name,
      )!
    const sortChip = () =>
      [...document.querySelectorAll('button')].find((b) => b.textContent!.startsWith('Sort:'))

    it('is Manual at first: no sort chip, no header sorted, no sort sent', async () => {
      const { get } = await mountAt(BACKLOG)

      expect(sortChip()).toBeUndefined()
      expect(
        [...document.querySelectorAll('th[aria-sort]')].map((th) => th.getAttribute('aria-sort')),
      ).toEqual(['none', 'none', 'none', 'none', 'none'])
      expect(document.querySelector('#backlog-order')).toBeNull()
      expect(listQueries(get)[0]).not.toHaveProperty('sort')
    })

    it('a display sort sends it, shows its chip, and turns moving off with a note saying how to move', async () => {
      const { get } = await mountAt(`${BACKLOG}?sort=-updated_at`)

      expect(listQueries(get)).toEqual([
        { status__not: ['done', 'cancelled'], sort: '-updated_at' },
      ])
      expect(sortChip()!.textContent!.trim()).toBe('Sort: Last updated, newest first')
      await selectFirstRow()
      expect(moveButton()).toBeUndefined()
      expect(document.body.textContent).toContain(
        'Sorted by Last updated, newest first: remove the sort to move tasks.',
      )
    })

    it("choosing one from Add filter's Sort by group puts it in the URL", async () => {
      const { router } = await mountAt(BACKLOG)
      await savedFiltersAsked()
      expect(
        [...document.querySelectorAll('[data-pc-section=submenulabel]')].map((label) =>
          label.textContent!.trim(),
        ),
      ).toEqual(['Filters', 'Sort by', 'Saved filters'])

      const item = document.querySelector('[role=menuitem][aria-label="Sort by Priority"]')
      expect(item).not.toBeNull()
      item!.querySelector<HTMLElement>('[data-pc-section=itemcontent]')!.click()
      await flushPromises()

      expect(router.currentRoute.value.query.sort).toBe('priority')
    })

    it('a column header sorts one way, then the other, then back to Manual, keeping focus', async () => {
      const { router } = await mountAt(BACKLOG, [MOVER])

      header('ID').click()
      await flushPromises()
      expect(router.currentRoute.value.query.sort).toBe('number')
      expect(header('ID').closest('th')!.getAttribute('aria-sort')).toBe('ascending')
      expect(document.activeElement).toBe(header('ID'))

      header('ID').click()
      await flushPromises()
      expect(router.currentRoute.value.query.sort).toBe('-number')
      expect(header('ID').closest('th')!.getAttribute('aria-sort')).toBe('descending')

      header('ID').click()
      await flushPromises()
      expect(router.currentRoute.value.query.sort).toBeUndefined()
      expect(header('ID').closest('th')!.getAttribute('aria-sort')).toBe('none')
      expect(document.activeElement).toBe(header('ID'))
    })

    it('Clear resets the sort with the filters (the owner, S4-C15)', async () => {
      const { router } = await mountAt(`${BACKLOG}?q=tax&sort=title`)

      ;[...document.querySelectorAll('button')]
        .find((b) => b.textContent!.trim() === 'Clear')!
        .click()
      await flushPromises()

      expect(router.currentRoute.value.query).toEqual({})
    })

    it("an old link's unknown order is Manual, not sent", async () => {
      const { get } = await mountAt(`${BACKLOG}?sort=rank;drop`)

      expect(listQueries(get)[0]).not.toHaveProperty('sort')
      await selectFirstRow()
      expect(moveButton()).toBeDefined()
    })
  })

  it('shows an error with Try again when the list fails to load, and loads it again', async () => {
    const { get } = await mountAt(BACKLOG, [MOVER], {
      lists: [failed(500, { code: 'x', message: '', details: {} }), ok(LIST)],
    })
    expect(ids()).toEqual([])

    ;[...document.querySelectorAll('button')]
      .find((b) => b.textContent!.trim() === 'Try again')!
      .click()
    await flushPromises()

    expect(listQueries(get)).toHaveLength(2)
    expect(ids()).toEqual(['ERP-TA-1', 'ERP-TA-2'])
  })

  it('reloads the list when a move finds it out of date (TD-85)', async () => {
    const { get } = await mountAt(BACKLOG)
    vi.spyOn(client, 'POST').mockResolvedValue(
      failed(404, { code: 'not_found', message: '', details: {} }),
    )
    ;(document.querySelector('tbody tr[data-task-row]') as HTMLElement).click()
    await flushPromises()
    moveButton()!.click()
    await flushPromises()
    ;[...document.querySelectorAll<HTMLElement>('[role=menuitem]')]
      .find((li) => li.textContent!.trim() === 'Move down')!
      .querySelector<HTMLElement>('[data-pc-section=itemcontent]')!
      .click()
    await flushPromises()

    expect(listQueries(get)).toHaveLength(2)
  })

  it('names a filter-only miss "these filters"', async () => {
    await mountAt(`${BACKLOG}?priority=low`, [MOVER], {
      lists: [ok({ items: [], truncated: false })],
    })

    expect(document.querySelector('h3')!.textContent).toBe('No tasks match these filters')
  })

  it('is the not-found page when the list answers 404 (UI-FBK-14)', async () => {
    const { wrapper } = await mountAt(BACKLOG, [MOVER], {
      lists: [failed(404, { code: 'not_found', message: '', details: {} })],
    })

    expect(wrapper.get('h1').text()).toBe('Page not found')
  })

  it("reloads what the user may do after a refused move's 403, and Move goes (TD-85)", async () => {
    const { get } = await mountAt(BACKLOG, [MOVER, READER])
    vi.spyOn(client, 'POST').mockResolvedValue(
      failed(403, { code: 'forbidden', message: '', details: {} }),
    )
    ;(document.querySelector('tbody tr[data-task-row]') as HTMLElement).click()
    await flushPromises()
    moveButton()!.click()
    await flushPromises()
    ;[...document.querySelectorAll<HTMLElement>('[role=menuitem]')]
      .find((li) => li.textContent!.trim() === 'Move down')!
      .querySelector<HTMLElement>('[data-pc-section=itemcontent]')!
      .click()
    await flushPromises()

    expect(get.mock.calls.filter((call) => call[0] === '/api/projects/{key}')).toHaveLength(2)
    expect(document.querySelector('tbody tr[data-task-row]')!.getAttribute('aria-selected')).toBe(
      'true',
    )
    expect(moveButton()).toBeUndefined()
    expect(document.body.textContent).toContain("You don't have permission to move this task.")
  })

  describe('the board (DL-346, DL-430, DL-431)', () => {
    const BOARD = '/acme/projects/ERP/tasks/board'
    const addFilterItems = async () => {
      // Opening it loads the Saved filters group (S4-C15), answered with none.
      await savedFiltersAsked()
      return [...document.querySelectorAll('[role=menuitem]')].map((li) => li.textContent!.trim())
    }

    it('shows every task but Cancelled in its columns, with no Status filter, Order, or toggle', async () => {
      const { get } = await mountAt(`${BOARD}?status=done&sort=priority&closed=true`)

      expect(listQueries(get)).toEqual([{ status__not: ['cancelled'] }])
      expect(document.querySelector('[role=region][aria-label="Task board"]')).not.toBeNull()
      expect(document.querySelector('#backlog-order')).toBeNull()
      expect(document.body.textContent).not.toContain('Show done and cancelled')
      expect(await addFilterItems()).not.toContain('Status')
      await expectNoA11yViolations(document.body)
    })

    it('has the Board tab current, and each tab carries the filters the two share', async () => {
      await mountAt(`${BOARD}?q=tax&assignee=me&status=done&sort=priority&closed=true`)

      const tabs = [...document.querySelectorAll('nav[aria-label="Task views"] a')]
      expect(tabs.map((a) => [a.textContent, a.getAttribute('aria-current')])).toEqual([
        ['Backlog', null],
        ['Board', 'page'],
      ])
      expect(tabs[0]!.getAttribute('href')).toBe(
        '/acme/projects/ERP/tasks/backlog?q=tax&assignee=me',
      )
    })

    it('sends the shared filters as the backlog does', async () => {
      const { get } = await mountAt(`${BOARD}?q=tax&assignee__is_null=true&type=bug`)

      expect(listQueries(get)).toEqual([
        { type: ['bug'], assignee__is_null: true, status__not: ['cancelled'], q: 'tax' },
      ])
    })

    it("names each card's phase from the project's phases (R18.5)", async () => {
      await mountAt(BOARD, [CONTENT], {
        lists: [ok({ items: [item(1, 'Invoice run', { phase_id: id(31) })], truncated: false })],
        others: REFERENCE_LISTS,
      })

      const card = document.querySelector('article[role=button]')!
      expect(card.querySelector('p')!.textContent!.replace(/\s+/g, ' ').trim()).toBe(
        'Build · ERP-TA-1',
      )
    })

    it('opens the selected card in the side panel with Open', async () => {
      const { router } = await mountAt(BOARD, [MOVER], { tasks: [ok(read(2, 'Tax codes'))] })
      const card = [...document.querySelectorAll<HTMLElement>('article[role=button]')].find((c) =>
        c.getAttribute('aria-label')!.startsWith('ERP-TA-2 '),
      )!
      card.click()
      await flushPromises()

      ;[...document.querySelectorAll('button')]
        .find((b) => b.textContent!.trim() === 'Open ERP-TA-2')!
        .click()
      await flushPromises()

      expect(router.currentRoute.value.fullPath).toBe(`${BOARD}?open=TA-2`)
      expect(document.querySelector('dialog[open] h2')!.textContent!.trim()).toBe('Tax codes')
    })

    const boardCard = (displayId: string) =>
      [...document.querySelectorAll<HTMLElement>('article[role=button]')].find((c) =>
        c.getAttribute('aria-label')!.startsWith(`${displayId} `),
      )!
    // What SVAR's drag ends in: its own `move-card`, to another column.
    async function dropOnColumn(wrapper: VueWrapper, column: string) {
      const kanban = wrapper.findComponent(Kanban).vm as unknown as {
        exec: (action: string, data: object) => void
      }
      kanban.exec('move-card', { id: boardCard('ERP-TA-1').dataset.id!.slice(1), column })
      await flushPromises()
    }

    it('reloads the board when a move finds it out of date (TD-85)', async () => {
      const { wrapper, get } = await mountAt(BOARD)
      vi.spyOn(client, 'POST').mockResolvedValue(
        failed(404, { code: 'not_found', message: '', details: {} }),
      )

      await dropOnColumn(wrapper, 'in_progress')

      expect(listQueries(get)).toHaveLength(2)
    })

    it("reloads what the user may do after a refused move's 403, and the drag is refused (TD-85)", async () => {
      const { wrapper, get } = await mountAt(BOARD, [MOVER, READER])
      vi.spyOn(client, 'POST').mockResolvedValue(
        failed(403, { code: 'forbidden', message: '', details: {} }),
      )

      await dropOnColumn(wrapper, 'in_progress')

      expect(get.mock.calls.filter((call) => call[0] === '/api/projects/{key}')).toHaveLength(2)
      expect(document.body.textContent).toContain("You can't move ERP-TA-1 to In progress.")
    })

    it("says so when the board has no tasks, without the backlog's toggle", async () => {
      await mountAt(BOARD, [MOVER], { lists: [ok({ items: [], truncated: false })] })

      expect(document.querySelector('h3')!.textContent).toBe('No tasks on the board')
      expect(document.body.textContent).toContain('cancelled ones are left off')
      expect(document.body.textContent).not.toContain('Show done and cancelled')
    })

    it('notes above the board that it shows only the first 2,000 (DL-159)', async () => {
      await mountAt(BOARD, [MOVER], { lists: [ok({ ...LIST, truncated: true })] })

      expect(document.body.textContent).toContain('The board shows the first 2,000')
    })

    it('has its own page title, after the tab that tells it apart (UI-SHL-9)', async () => {
      await mountAt(BOARD)

      expect(document.querySelector('h1')!.textContent!.trim()).toBe('ERP rollout task board')
      expect(document.title).toBe('ERP task board · Waterline')
    })

    it('focuses the panel title when Open names the task already open', async () => {
      await mountAt(`${BOARD}?open=TA-2`, [MOVER], { tasks: [ok(read(2, 'Tax codes'))] })
      boardCard('ERP-TA-2').click()
      await flushPromises()
      const open = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
        (b) => b.textContent!.trim() === 'Open ERP-TA-2',
      )!
      open.focus()

      open.click()
      await flushPromises()

      expect(document.activeElement).toBe(document.querySelector('dialog[open] h2'))
    })

    it('exports what the board shows', async () => {
      await mountAt(`${BOARD}?type=bug`)

      const link = [...document.querySelectorAll('a')].find((a) => a.textContent === 'Export CSV')!
      expect(link.getAttribute('href')).toBe(
        '/api/projects/ERP/tasks/export.csv?type=bug&status__not=cancelled',
      )
    })
  })

  describe('selecting a task opens it, at split widths (DL-432)', () => {
    const row = (displayId: string) =>
      [...document.querySelectorAll<HTMLElement>('tbody tr[data-task-row]')].find(
        (r) => r.querySelector('a')!.textContent === displayId,
      )!

    it('opens the backlog row selected, and swaps in the next in place', async () => {
      stubWidth(true)
      const { router } = await mountAt(BACKLOG, [MOVER], {
        tasks: [ok(read(1, 'Invoice run')), ok(read(2, 'Tax codes'))],
      })
      const replace = vi.spyOn(router, 'replace')

      row('ERP-TA-1').click()
      await flushPromises()
      expect(router.currentRoute.value.fullPath).toBe(`${BACKLOG}?open=TA-1`)
      expect(replace).not.toHaveBeenCalled()
      row('ERP-TA-2').click()
      await flushPromises()

      expect(router.currentRoute.value.fullPath).toBe(`${BACKLOG}?open=TA-2`)
      expect(replace).toHaveBeenCalledTimes(1)
      // The split pane, beside the list: not a dialog.
      expect([...document.querySelectorAll('h2')].map((h) => h.textContent!.trim())).toContain(
        'Tax codes',
      )
    })

    it('keeps focus on the selected row as it opens, so a keyboard user browses (DL-435)', async () => {
      stubWidth(true)
      await mountAt(BACKLOG, [MOVER], { tasks: [ok(read(1, 'Invoice run'))] })
      row('ERP-TA-1').focus()

      row('ERP-TA-1').click()
      await flushPromises()

      expect([...document.querySelectorAll('h2')].map((h) => h.textContent!.trim())).toContain(
        'Invoice run',
      )
      expect(document.activeElement).toBe(row('ERP-TA-1'))
    })

    it('keeps focus on the list when a selection swaps another task in (DL-435)', async () => {
      stubWidth(true)
      await mountAt(`${BACKLOG}?open=TA-2`, [MOVER], {
        tasks: [ok(read(2, 'Tax codes')), ok(read(1, 'Invoice run'))],
      })
      row('ERP-TA-1').focus()

      row('ERP-TA-1').click()
      await flushPromises()

      expect([...document.querySelectorAll('h2')].map((h) => h.textContent!.trim())).toContain(
        'Invoice run',
      )
      expect(document.activeElement).toBe(row('ERP-TA-1'))
    })

    it("an Esc in the panel's edit form keeps the panel and what was typed", async () => {
      stubWidth(true)
      const editable = read(2, 'Tax codes', { allowed_actions: ['task.view', 'task.update'] })
      const { router } = await mountAt(`${BACKLOG}?open=TA-2`, [MOVER], { tasks: [ok(editable)] })
      await panelAction('Edit')
      const title = document.querySelector<HTMLInputElement>('#edit-task-title')!
      title.value = 'Tax codes, changed'
      title.dispatchEvent(new Event('input'))

      title.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      )
      await flushPromises()

      expect(router.currentRoute.value.query.open).toBe('TA-2')
      expect(document.querySelector<HTMLInputElement>('#edit-task-title')!.value).toBe(
        'Tax codes, changed',
      )
      expect(document.body.textContent).not.toContain('Discard your changes?')
    })

    // Over unsaved edits in TA-2's panel, the user selects TA-1's row (DL-323, DL-435).
    async function selectOverEdits(answer: 'Discard changes' | 'Keep editing') {
      stubWidth(true)
      const editable = read(2, 'Tax codes', { allowed_actions: ['task.view', 'task.update'] })
      const mounted = await mountAt(`${BACKLOG}?open=TA-2`, [MOVER], {
        tasks: [ok(editable), ok(read(1, 'Invoice run'))],
      })
      await panelAction('Edit')
      const title = document.querySelector<HTMLInputElement>('#edit-task-title')!
      title.value = 'Tax codes, changed'
      title.dispatchEvent(new Event('input'))
      row('ERP-TA-1').focus()
      row('ERP-TA-1').click()
      await flushPromises()
      ;[...document.querySelectorAll<HTMLButtonElement>('dialog[open] button')]
        .find((b) => b.textContent!.trim() === answer)!
        .click()
      await flushPromises()
      return mounted
    }

    it('asks before dropping a subtask title typed in the panel (DL-323, S3-C24)', async () => {
      stubWidth(true)
      const managed = read(2, 'Tax codes', { allowed_actions: ['task.view', 'subtask.manage'] })
      await mountAt(`${BACKLOG}?open=TA-2`, [MOVER], {
        tasks: [ok(managed), ok(read(1, 'Invoice run'))],
      })
      const field = [...document.querySelectorAll<HTMLInputElement>('input[type=text]')].find(
        (input) =>
          document.querySelector(`label[for="${input.id}"]`)?.textContent === 'New subtask',
      )!
      field.value = 'Sign off'
      field.dispatchEvent(new Event('input'))

      row('ERP-TA-1').click()
      await flushPromises()

      expect(document.querySelector('dialog[open]')!.textContent).toContain('Discard your changes?')
    })

    it('a discard confirmed after selecting another row swaps it in, focus back on that row', async () => {
      const { router } = await selectOverEdits('Discard changes')

      expect(router.currentRoute.value.query.open).toBe('TA-1')
      expect([...document.querySelectorAll('h2')].map((h) => h.textContent!.trim())).toContain(
        'Invoice run',
      )
      expect(document.activeElement).toBe(row('ERP-TA-1'))
    })

    it('after Keep editing, an opening by its ID moves focus to the title again (DL-435)', async () => {
      const { router } = await selectOverEdits('Keep editing')

      void router.push(`${BACKLOG}?open=TA-1`)
      await flushPromises()
      ;[...document.querySelectorAll<HTMLButtonElement>('dialog[open] button')]
        .find((b) => b.textContent!.trim() === 'Discard changes')!
        .click()
      await flushPromises()

      expect(router.currentRoute.value.query.open).toBe('TA-1')
      expect(document.activeElement!.textContent!.trim()).toBe('Invoice run')
      expect(document.activeElement!.tagName).toBe('H2')
    })

    it('Keep editing after selecting another row keeps the open task the selected one', async () => {
      const { router } = await selectOverEdits('Keep editing')

      expect(router.currentRoute.value.query.open).toBe('TA-2')
      expect(row('ERP-TA-2').getAttribute('aria-selected')).toBe('true')
      expect(row('ERP-TA-1').getAttribute('aria-selected')).toBe('false')
      expect(document.querySelector<HTMLInputElement>('#edit-task-title')!.value).toBe(
        'Tax codes, changed',
      )
    })

    it("puts the backlog's Move on the filters' line (DL-435)", async () => {
      await mountAt(BACKLOG, [MOVER])
      await selectFirstRow()

      const actions = document.getElementById('task-actions')!
      expect(
        [...actions.querySelectorAll('button')].map((b) => b.textContent!.trim().split(' ')[0]),
      ).toEqual(['Move'])
    })

    it('only selects below 80rem, where the panel covers the list', async () => {
      const { router } = await mountAt(BACKLOG)

      row('ERP-TA-1').click()
      await flushPromises()

      expect(router.currentRoute.value.fullPath).toBe(BACKLOG)
      expect(row('ERP-TA-1').getAttribute('aria-selected')).toBe('true')
    })

    it("opens the board card selected, with no Change status, Move or Open on the filters' line (DL-433)", async () => {
      stubWidth(true)
      const { router } = await mountAt('/acme/projects/ERP/tasks/board', [MOVER], {
        tasks: [ok(read(2, 'Tax codes'))],
      })
      const actions = document.getElementById('task-actions')!
      // In the filter bar's row, beside it, in the box at its right end.
      expect(
        actions.parentElement!.parentElement!.querySelector('[role=group][aria-label=Filters]'),
      ).not.toBeNull()
      expect(actions.querySelectorAll('button')).toHaveLength(0)

      ;[...document.querySelectorAll<HTMLElement>('article[role=button]')]
        .find((c) => c.getAttribute('aria-label')!.startsWith('ERP-TA-2 '))!
        .click()
      await flushPromises()

      expect(router.currentRoute.value.fullPath).toBe('/acme/projects/ERP/tasks/board?open=TA-2')
      await expectNoA11yViolations(document.body)
    })

    it("puts focus on the board's selected card when the panel closes after Open went (crossing 80rem)", async () => {
      const width = stubWidth(false)
      const { router } = await mountAt('/acme/projects/ERP/tasks/board', [MOVER], {
        tasks: [ok(read(2, 'Tax codes'))],
      })
      const card = () =>
        [...document.querySelectorAll<HTMLElement>('article[role=button]')].find((c) =>
          c.getAttribute('aria-label')!.startsWith('ERP-TA-2 '),
        )!
      card().click()
      await flushPromises()
      // Focused first, as a real click does (jsdom's doesn't): the panel's opener.
      const open = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
        (b) => b.textContent!.trim() === 'Open ERP-TA-2',
      )!
      open.focus()
      open.click()
      await flushPromises()

      width.resize(true)
      await flushPromises()
      // Now the split pane, beside the board: its Close.
      document.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click()
      await flushPromises()

      expect(router.currentRoute.value.query).toEqual({})
      expect(document.activeElement).toBe(card())
    })

    it('keeps the task selected when the panel closes', async () => {
      stubWidth(true)
      const { router } = await mountAt(`${BACKLOG}?open=TA-2`, [MOVER], {
        tasks: [ok(read(2, 'Tax codes'))],
      })
      expect(row('ERP-TA-2').getAttribute('aria-selected')).toBe('true')

      await router.push(BACKLOG)
      await flushPromises()

      expect(row('ERP-TA-2').getAttribute('aria-selected')).toBe('true')
      expect(document.querySelector('dialog[open]')).toBeNull()
    })
  })

  describe('New task (DL-434)', () => {
    const CREATOR = project({
      allowed_actions: ['project.view', 'task.view', 'task.update', 'task.create'],
    })
    const newTask = () =>
      [...document.querySelectorAll('header button')].find((b) => b.textContent === 'New task')

    it('is in the header for those who may create tasks, on both tabs, and no one else', async () => {
      await mountAt(BACKLOG, [CREATOR])
      expect(newTask()).toBeDefined()
      document.body.innerHTML = ''
      vi.restoreAllMocks()

      await mountAt('/acme/projects/ERP/tasks/board', [CREATOR])
      expect(newTask()).toBeDefined()
      document.body.innerHTML = ''
      vi.restoreAllMocks()

      await mountAt(BACKLOG, [MOVER])
      expect(newTask()).toBeUndefined()
    })

    it('becomes the not-found page when a create finds the project gone (UI-FBK-14)', async () => {
      const gone = failed(404, { code: 'not_found', message: '', details: {} })
      const { wrapper } = await mountAt(BACKLOG, [CREATOR, CREATOR], { lists: [ok(LIST), gone] })
      vi.spyOn(client, 'POST').mockResolvedValue(gone)
      ;(newTask() as HTMLButtonElement).click()
      await flushPromises()
      const title = document.querySelector<HTMLInputElement>('#create-task-title')!
      title.value = 'Post the ledger'
      title.dispatchEvent(new Event('input'))

      document.querySelector<HTMLFormElement>('dialog[open] form')!.requestSubmit()
      await flushPromises()

      expect(wrapper.get('h1').text()).toBe('Page not found')
    })

    it('creates a task, reloads the list, and opens it, selected', async () => {
      const { get, router } = await mountAt(BACKLOG, [CREATOR], {
        lists: [
          ok(LIST),
          ok({ items: [...LIST.items, item(7, 'Post the ledger')], truncated: false }),
        ],
        tasks: [ok(read(7, 'Post the ledger'))],
      })
      vi.spyOn(client, 'POST').mockResolvedValue(ok(read(7, 'Post the ledger')))
      ;(newTask() as HTMLButtonElement).click()
      await flushPromises()
      const title = document.querySelector<HTMLInputElement>('#create-task-title')!
      title.value = 'Post the ledger'
      title.dispatchEvent(new Event('input'))

      document.querySelector<HTMLFormElement>('dialog[open] form')!.requestSubmit()
      await flushPromises()

      expect(listQueries(get)).toHaveLength(2)
      expect(router.currentRoute.value.fullPath).toBe(`${BACKLOG}?open=TA-7`)
      const row = [...document.querySelectorAll('tbody tr[data-task-row]')].find(
        (r) => r.querySelector('a')!.textContent === 'ERP-TA-7',
      )!
      expect(row.getAttribute('aria-selected')).toBe('true')
    })
  })

  describe('the side panel (UI-SHL-11, DL-425)', () => {
    it('opens a task in the panel with every fact, named by its title, its ID and status above (DL-436)', async () => {
      const { wrapper } = await mountAt(`${BACKLOG}?open=TA-2`, [MOVER], {
        tasks: [
          ok(
            read(2, 'Tax codes', {
              type: 'bug',
              status: 'in_review',
              priority: 'high',
              severity: 's2',
              assignee_name: 'Ana Ruiz',
              assignee_is_active: false,
              description_md: '# Rates\n\nThe **VAT** codes.',
            }),
          ),
        ],
      })

      const dialog = document.querySelector('dialog[open]')!
      expect(dialog.querySelector('h2')!.textContent!.trim()).toBe('Tax codes')
      expect(dialog.textContent).toContain('ERP-TA-2')
      expect(dialog.textContent).toContain('Status: In review')
      const facts = [...dialog.querySelectorAll('dl > div')].map((d) =>
        [...d.children].map((c) => c.textContent!.replace(/\s+/g, ' ').trim()),
      )
      // A bug is a Defect on an ERP project (design-doc §1.1).
      expect(facts).toEqual([
        ['Type', 'Defect'],
        ['Priority', 'High'],
        // The badge, as anywhere outside a people list (UI-FBK-6).
        ['Assignee', 'Ana Ruiz Deactivated'],
        ['Phase', 'None'],
        ['Severity', 'S2'],
        // Flagged, not blocked (design-doc §6).
        ['Requirement', 'No requirement'],
        ['Restriction', 'None'],
        ['Reviewer', 'None'],
        ['Reporter', 'Rita Reporter'],
        ['Workstream', 'None'],
        ['Start date', 'None'],
        ['Due date', 'None'],
        ['Estimate', 'None'],
        ['Time taken', 'None'],
      ])
      expect([...dialog.querySelectorAll('h3')].map((h) => h.textContent)).toContain('Rates')
      expect(dialog.querySelector('a[aria-label="Open full page"]')!.getAttribute('href')).toBe(
        '/acme/projects/ERP/tasks/2',
      )
      expect(dialog.querySelector('button[aria-label="Copy link"]')).not.toBeNull()
      await expectNoA11yViolations(wrapper)
    })

    // DL-489, R0j.2, R0j.5. Bug: the actions left under the title's line, in the item's own block.
    it("has the status button, then Actions, on the title's line, and neither while editing", async () => {
      await mountAt(`${BACKLOG}?open=TA-2`, [MOVER], {
        tasks: [ok(read(2, 'Tax codes', { allowed_actions: ['task.view', 'task.update'] }))],
      })
      const panel = document.querySelector('dialog[open]')!
      const named = (name: string) => panel.querySelector(`button[aria-label="${name}"]`)
      expect(named('Change status of ERP-TA-2')).not.toBeNull()
      const line = document.createRange()
      line.setStart(panel.querySelector('h2')!, 0)
      line.setEnd(named('Change status of ERP-TA-2')!, 0)
      const box = line.commonAncestorContainer as Element

      expect(box.contains(named('Close'))).toBe(false)
      expect([...box.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))).toEqual([
        'Change status of ERP-TA-2',
        'Actions',
      ])
      await expectNoA11yViolations(document.body)

      await panelAction('Edit')
      expect(named('Change status of ERP-TA-2')).toBeNull()
      expect(named('Actions')).toBeNull()
    })

    it('reloads the list after a change made in the panel, not on its first load', async () => {
      const editable = read(2, 'Tax codes', {
        allowed_actions: ['task.view', 'task.update'],
        allowed_transitions: ['blocked'],
      })
      const { get } = await mountAt(`${BACKLOG}?open=TA-2`, [MOVER], { tasks: [ok(editable)] })
      expect(listQueries(get)).toHaveLength(1)
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        ok({ ...editable, status: 'blocked', version: 2 }),
      )
      await panelChoose('Change status of ERP-TA-2', 'Blocked')

      expect(listQueries(get)).toHaveLength(2)
    })

    describe('deleting (R17.2, DL-287)', () => {
      const deletable = read(2, 'Tax codes', { allowed_actions: ['task.view', 'task.delete'] })
      const menu = async () => {
        document.querySelector<HTMLButtonElement>('button[aria-label="Actions"]')!.click()
        await flushPromises()
        return [...document.querySelectorAll('[role=menuitem]')].map((li) => li.textContent!.trim())
      }

      it('offers Delete… only with task.delete', async () => {
        await mountAt(`${BACKLOG}?open=TA-2`, [MOVER], {
          tasks: [ok(read(2, 'Tax codes', { allowed_actions: ['task.view', 'task.update'] }))],
        })
        expect(await menu()).not.toContain('Delete…')

        document.body.innerHTML = ''
        await mountAt(`${BACKLOG}?open=TA-2`, [MOVER], { tasks: [ok(deletable)] })
        expect((await menu()).at(-1)).toBe('Delete…')
      })

      it('closes the panel, reloads the list, says where the task went, and focuses the heading', async () => {
        const del = vi.spyOn(client, 'DELETE').mockResolvedValue(ok(undefined))
        const { get, router } = await mountAt(`${BACKLOG}?open=TA-2`, [MOVER], {
          tasks: [ok(deletable)],
        })

        await panelAction('Delete…')
        ;[...document.querySelectorAll<HTMLFormElement>('dialog[open] form')]
          .at(-1)!
          .requestSubmit()
        await flushPromises()

        expect(del).toHaveBeenCalledWith('/api/projects/{key}/tasks/{number}', {
          params: { path: { key: 'ERP', number: 2 } },
        })
        expect(listQueries(get)).toHaveLength(2)
        expect(document.querySelector('dialog[open]')).toBeNull()
        const status = await vi.waitFor(() => {
          const found = [...document.querySelectorAll('main [aria-live=polite]')].find((p) =>
            p.textContent!.includes('moved to Trash'),
          )
          expect(found).toBeDefined()
          return found!
        })
        expect(status.textContent!.trim()).toBe('ERP-TA-2 moved to Trash.Open Trash')
        expect(status.querySelector('a')!.getAttribute('href')).toBe(
          '/acme/projects/ERP/trash?type=task',
        )
        expect(document.activeElement).toBe(document.querySelector('h1'))
        expect(router.currentRoute.value.query.open).toBeUndefined()
      })

      it('a 404: the task was already deleted, so the panel says so and the list reloads', async () => {
        vi.spyOn(client, 'DELETE').mockResolvedValue(
          failed(404, { code: 'not_found', message: '', details: {} }),
        )
        const { get } = await mountAt(`${BACKLOG}?open=TA-2`, [MOVER], {
          tasks: [ok(deletable), failed(404, { code: 'not_found', message: '', details: {} })],
        })

        await panelAction('Delete…')
        ;[...document.querySelectorAll<HTMLFormElement>('dialog[open] form')]
          .at(-1)!
          .requestSubmit()
        await flushPromises()

        expect(listQueries(get)).toHaveLength(2)
        expect(document.body.textContent).toContain("This task isn't there any more")
        expect(document.body.textContent).not.toContain('moved to Trash')
      })

      it('says a task deleted on its page once, from the entry state', async () => {
        await mountAt(BACKLOG, [MOVER], { state: { deleted: 'ERP-TA-7' } })

        const status = await vi.waitFor(() => {
          const found = [...document.querySelectorAll('main [aria-live=polite]')].find((p) =>
            p.textContent!.includes('moved to Trash'),
          )
          expect(found).toBeDefined()
          return found!
        })
        expect(status.textContent!.trim()).toBe('ERP-TA-7 moved to Trash.Open Trash')
        expect(window.history.state?.deleted).toBeUndefined()
      })
    })

    it('asks before closing the panel over unsaved edits (DL-323)', async () => {
      const editable = read(2, 'Tax codes', { allowed_actions: ['task.view', 'task.update'] })
      const { router } = await mountAt(`${BACKLOG}?open=TA-2`, [MOVER], { tasks: [ok(editable)] })
      await panelAction('Edit')
      expect(document.querySelector('dialog[open] h2')!.textContent!.trim()).toBe(
        'Editing ERP-TA-2',
      )
      const title = document.querySelector<HTMLInputElement>('#edit-task-title')!
      title.value = 'Tax codes, changed'
      title.dispatchEvent(new Event('input'))

      document.querySelector<HTMLButtonElement>('dialog[open] button[aria-label="Close"]')!.click()
      await flushPromises()

      expect(document.body.textContent).toContain('Discard your changes?')
      expect(document.body.textContent).toContain(
        "Your edits to ERP-TA-2 aren't saved. Closing the panel discards them.",
      )
      expect(router.currentRoute.value.query.open).toBe('TA-2')
    })

    it('names the tab when switching to the board would discard the edits', async () => {
      const editable = read(2, 'Tax codes', { allowed_actions: ['task.view', 'task.update'] })
      const { router } = await mountAt(`${BACKLOG}?open=TA-2`, [MOVER], { tasks: [ok(editable)] })
      await panelAction('Edit')
      const title = document.querySelector<HTMLInputElement>('#edit-task-title')!
      title.value = 'Tax codes, changed'
      title.dispatchEvent(new Event('input'))

      void router.push({ name: 'project-board', params: { orgSlug: 'acme', key: 'ERP' } })
      await flushPromises()

      expect(document.body.textContent).toContain(
        "Your edits to ERP-TA-2 aren't saved. Switching to the board discards them.",
      )
      expect(router.currentRoute.value.name).toBe('project-backlog')
    })

    it("doesn't reload the list as a task opens and closes (the board keeps its selection)", async () => {
      const { get, router } = await mountAt(BACKLOG, [MOVER], { tasks: [ok(read(2, 'Tax codes'))] })

      await router.push(`${BACKLOG}?open=TA-2`)
      await flushPromises()
      await router.push(BACKLOG)
      await flushPromises()

      expect(listQueries(get)).toHaveLength(1)
    })

    it("marks the open task's row", async () => {
      await mountAt(`${BACKLOG}?open=TA-2`, [MOVER], { tasks: [ok(read(2, 'Tax codes'))] })

      const link = [...document.querySelectorAll('tbody a')].find(
        (a) => a.textContent === 'ERP-TA-2',
      )!
      expect(link.getAttribute('aria-current')).toBe('true')
    })

    it('an ID opens it, keeping the filters in the URL', async () => {
      const { router } = await mountAt(`${BACKLOG}?q=tax`, [MOVER], {
        tasks: [ok(read(2, 'Tax codes'))],
      })

      // As a real click does, the link takes focus first: it's where Close returns.
      const link = [...document.querySelectorAll<HTMLAnchorElement>('tbody a')].find(
        (a) => a.textContent === 'ERP-TA-2',
      )!
      link.focus()
      link.click()
      await flushPromises()

      expect(router.currentRoute.value.query).toEqual({ q: 'tax', open: 'TA-2' })
      const title = document.querySelector('dialog[open] h2')!
      expect(title.textContent!.trim()).toBe('Tax codes')
      expect(document.activeElement).toBe(title)

      // Close: focus back on the ID that opened it.
      document.querySelector<HTMLButtonElement>('dialog[open] button[aria-label="Close"]')!.click()
      await flushPromises()
      expect(document.activeElement).toBe(link)
    })

    it('Close takes it away, keeping the filters', async () => {
      const { router } = await mountAt(`${BACKLOG}?q=tax&open=TA-2`, [MOVER], {
        tasks: [ok(read(2, 'Tax codes'))],
      })

      document.querySelector<HTMLButtonElement>('dialog[open] button[aria-label="Close"]')!.click()
      await flushPromises()

      expect(router.currentRoute.value.query).toEqual({ q: 'tax' })
    })

    it("says so when the task isn't there, and reloads the list", async () => {
      const { get } = await mountAt(`${BACKLOG}?open=TA-9`, [MOVER], {
        tasks: [failed(404, { code: 'not_found', message: '', details: {} })],
      })

      expect(document.querySelector('dialog[open]')!.textContent).toContain(
        "This task isn't there any more",
      )
      expect(listQueries(get)).toHaveLength(2)
    })

    it("a Try again that loads it sends focus to the panel's title (UI-FBK-15)", async () => {
      await mountAt(`${BACKLOG}?open=TA-2`, [MOVER], {
        tasks: [failed(500, { code: 'x', message: '', details: {} }), ok(read(2, 'Tax codes'))],
      })
      const dialog = document.querySelector('dialog[open]')!

      ;[...dialog.querySelectorAll('button')]
        .find((b) => b.textContent!.trim() === 'Try again')!
        .click()
      await flushPromises()

      expect(dialog.querySelector('dl')).not.toBeNull()
      expect(document.activeElement).toBe(dialog.querySelector('h2'))
    })

    it('says "No description." for a task without one', async () => {
      await mountAt(`${BACKLOG}?open=TA-2`, [MOVER], { tasks: [ok(read(2, 'Tax codes'))] })

      expect(document.querySelector('dialog[open]')!.textContent).toContain('No description.')
    })
  })
})
