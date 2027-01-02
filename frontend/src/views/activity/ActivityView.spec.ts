import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'

import { client } from '@/api/client'
import type { components } from '@/api/schema'
import { installRouteFocus } from '@/app/routeFocus'
import { useCurrentUserStore } from '@/stores/currentUser'
import { expectNoA11yViolations } from '@/test/a11y'
import { me, ok } from '@/test/api'
import { stubResizeObserver } from '@/test/overlay'
import { project } from '@/test/projects'
import { savedFiltersAsked, savedFiltersQuery } from '@/test/savedFilters'
import { withTrailRoutes } from '@/test/router'
import { settingsTabs, trail } from '@/test/trail'
import { cleanUpAfterEach } from '@/test/workspace'

import ActivityView from './ActivityView.vue'

type Project = components['schemas']['ProjectRead']
type Entry = components['schemas']['ActivityEntry']

const Page = { template: '<h1>page</h1>' }
const READER = project({ allowed_actions: ['project.view', 'project.view_activity'] })
const BEN = 'b0000000-0000-4000-8000-000000000001'

function entry(id: string, extra: Partial<Entry> = {}): Entry {
  return {
    id,
    entity_type: 'task',
    entity_id: `e-${id}`,
    entity_name: 'ERP-TA-5',
    entity_is_active: true,
    action: 'updated',
    field_changed: 'status',
    old_value: 'todo',
    new_value: 'in_progress',
    changed_at: '2026-12-02T15:04:00Z',
    changed_by_id: BEN,
    changed_by_name: 'Ben Brooks',
    changed_by_is_active: true,
    old_value_name: null,
    old_value_is_active: null,
    new_value_name: null,
    new_value_is_active: null,
    ...extra,
  }
}
const TASK = entry('a-1')
const REQUEST = entry('a-2', {
  entity_type: 'approval_request',
  entity_name: 'ERP-RQ-12',
  action: 'created',
  field_changed: null,
  old_value: null,
  new_value: null,
})
const DELETED_REQ = entry('a-3', {
  entity_type: 'requirement',
  entity_name: 'ERP-RQ-7',
  entity_is_active: false,
  action: 'deleted',
  field_changed: null,
})
const PHASE = entry('a-4', {
  entity_type: 'phase',
  entity_name: 'Build',
  field_changed: 'end_date',
  old_value: null,
  new_value: '2026-03-27',
})
const PROJECT = entry('a-5', {
  entity_type: 'project',
  entity_name: 'ERP rollout',
  field_changed: 'lead_id',
  old_value: null,
  new_value: BEN,
  new_value_name: 'Ben Brooks',
  new_value_is_active: true,
  changed_by_id: null,
  changed_by_name: null,
  changed_by_is_active: null,
})
const feed = (items: Entry[], next_cursor: string | null = null) => ok({ items, next_cursor })

/** Mounts the page at `query`; `projects` and `feeds` answer the GETs in turn, the last
 * repeating. */
async function mountAt(projects: Project[], feeds: unknown[], query = '') {
  useCurrentUserStore().me = me()
  const answers = { project: projects.map((p) => ok(p)), feed: [...feeds] }
  const next = (all: unknown[]) => (all.length > 1 ? all.shift() : all[0])
  const get = vi
    .spyOn(client, 'GET')
    .mockImplementation(((path: string) =>
      Promise.resolve(
        path === '/api/projects/{key}/activity'
          ? next(answers.feed)
          : path === '/api/projects/{key}/members'
            ? ok({ items: [], total: 0 })
            : next(answers.project),
      )) as never)
  const router: Router = createRouter({
    history: createMemoryHistory(),
    routes: withTrailRoutes([
      { path: '/', name: 'my-work', component: Page },
      { path: '/status', name: 'status', component: Page },
      { path: '/:orgSlug/projects/:key/settings', name: 'project-settings', component: Page },
      { path: '/:orgSlug/projects/:key/members', name: 'project-members', component: Page },
      { path: '/:orgSlug/projects/:key/trash', name: 'project-trash', component: Page },
      {
        path: '/:orgSlug/projects/:key/requirements/:number',
        name: 'project-requirement',
        component: Page,
      },
      { path: '/:orgSlug/projects/:key/tasks/:number', name: 'project-task', component: Page },
      {
        path: '/:orgSlug/projects/:key/activity',
        name: 'project-activity',
        component: ActivityView,
        meta: { settlesItself: true },
      },
    ]),
  })
  installRouteFocus(router)
  await router.push('/')
  const wrapper = mount(
    { template: '<main><RouterView /></main>' },
    {
      global: { plugins: [router, PrimeVue], stubs: { transition: false } },
      attachTo: document.body,
    },
  )
  await router.push(`/acme/projects/ERP/activity${query}`)
  await flushPromises()
  return { wrapper, get, router }
}

type Spy = { mock: { calls: unknown[][] } }
const feedCalls = (get: Spy) =>
  get.mock.calls.filter((call) => call[0] === '/api/projects/{key}/activity')
const entries = () =>
  [...document.querySelectorAll('section ol > li p')].map((p) =>
    p.textContent!.replace(/\s+/g, ' ').trim(),
  )
const live = () =>
  [...document.querySelectorAll('[aria-live=polite]')].map((p) => p.textContent!.trim())
const chip = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent!.trim() === name,
  )
// Add filter's menu and the popover it opens, as in FilterBar's spec.
const menuItem = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('[role=menuitem]')]
    .find((li) => li.textContent!.trim() === label)!
    .querySelector<HTMLElement>('[data-pc-section=itemcontent]')!
const filterOptions = () =>
  [...document.querySelectorAll('[role=dialog] label')].map((l) => l.textContent!.trim())

beforeEach(() => {
  setActivePinia(createPinia())
  stubResizeObserver()
})
afterEach(() => vi.restoreAllMocks())
cleanUpAfterEach()

describe('ActivityView', () => {
  it('shows the project settings tabs with Activity current', async () => {
    await mountAt([READER], [feed([])])

    expect(settingsTabs()).toEqual([
      ['Members', '/acme/projects/ERP/members', null],
      ['Activity', '/acme/projects/ERP/activity', 'page'],
    ])
  })

  it('lists the changes newest first, each led by its item, in plain language', async () => {
    const { wrapper, get } = await mountAt(
      [READER],
      [feed([TASK, REQUEST, DELETED_REQ, PHASE, PROJECT])],
    )

    expect(wrapper.get('h1').text()).toBe('ERP rollout activity')
    expect(document.activeElement).toBe(wrapper.get('h1').element)
    expect(trail()).toEqual({
      links: [
        ['Acme Manufacturing', '/acme/projects'],
        ['ERP rollout', '/acme/projects/ERP'],
        ['Settings', '/acme/projects/ERP/members'],
      ],
      current: 'Activity',
    })
    expect(feedCalls(get)[0]![1]).toEqual({ params: { path: { key: 'ERP' }, query: {} } })
    expect(entries()).toEqual([
      'On ERP-TA-5, Ben Brooks changed the status from To do to In progress',
      'On ERP-RQ-12, Ben Brooks requested approval',
      'On ERP-RQ-7 Deleted, Ben Brooks deleted it',
      'On the Build phase, Ben Brooks changed the end date from none to Mar 27, 2026',
      'On the project, System changed the lead from none to Ben Brooks',
    ])
    await vi.waitFor(() => expect(live()).toContain('5 entries'))
    await expectNoA11yViolations(wrapper)
  })

  it("ends Add filter with its Saved filters group, for this project's activity list (DL-450, S4-C15)", async () => {
    await mountAt([READER], [feed([])])

    await savedFiltersAsked()

    expect(savedFiltersQuery()).toEqual({
      project_id: [project().id],
      list: ['activity'],
      limit: 200,
    })
  })

  it("links a requirement's or task's ID to its page, not a deleted one", async () => {
    // A phase named like an ID is still named, not linked (DL-446).
    const LIKE_AN_ID = entry('a-6', { entity_type: 'phase', entity_name: 'Wave-TA-1' })
    await mountAt([READER], [feed([TASK, REQUEST, DELETED_REQ, PHASE, LIKE_AN_ID])])

    expect(
      [...document.querySelectorAll<HTMLAnchorElement>('section ol a')].map((a) => [
        a.textContent,
        a.getAttribute('href'),
      ]),
    ).toEqual([
      ['ERP-TA-5', '/acme/projects/ERP/tasks/5'],
      ['ERP-RQ-12', '/acme/projects/ERP/requirements/12'],
    ])
  })

  it('says there is more when the first page has a next cursor', async () => {
    await mountAt([READER], [feed([TASK], 'c-1')])

    await vi.waitFor(() => expect(live()).toContain('1 entry, and more'))
    expect(chip('Show more')).toBeDefined()
  })

  it('is the 403 page for someone who sees the project but not its activity', async () => {
    const { wrapper, get } = await mountAt([project({ allowed_actions: ['project.view'] })], [])

    expect(wrapper.text()).toContain("Ask one of the project's admins if you need its activity.")
    expect(feedCalls(get)).toHaveLength(0)
  })

  it('says what fills it when there is nothing yet', async () => {
    const { wrapper } = await mountAt([READER], [feed([])])

    expect(wrapper.get('section').text()).toContain('No activity yet')
    expect(chip('Clear filters')).toBeUndefined()
    await vi.waitFor(() => expect(live()).toContain('No entries'))
  })

  it('sends the filters in the URL, a date as its bounds, and names them as chips', async () => {
    const { get } = await mountAt(
      [READER],
      [feed([TASK])],
      `?entity_type=task&actor=me&field=status&changed_at__gt=2026-11-30&changed_at__lt=2026-12-08`,
    )

    expect(feedCalls(get)[0]![1]).toEqual({
      params: {
        path: { key: 'ERP' },
        query: {
          entity_type: ['task'],
          actor: ['me'],
          field: ['status'],
          changed_at__gt: '2026-11-30',
          changed_at__lt: '2026-12-08',
        },
      },
    })
    expect(chip('Item: Task')).toBeDefined()
    expect(chip('Person: Me')).toBeDefined()
    expect(chip('Field: Status')).toBeDefined()
    expect(chip('Date: Dec 1, 2026 – Dec 7, 2026')).toBeDefined()
  })

  // R0k.1, DL-485. Bugs: the hidden categories still offered; or dropped from the labels too, so an
  // old link's filter is lost or its chip reads "Unknown".
  it("Field doesn't offer the categories; an old link's chip names it", async () => {
    const { get, router } = await mountAt([READER], [feed([TASK])])
    await savedFiltersAsked()
    menuItem('Field').click()
    await flushPromises()
    const offered = filterOptions()
    expect(offered).toContain('Restriction level')
    expect(offered).not.toContain('Restriction categories')

    await router.replace('/acme/projects/ERP/activity?field=restriction_categories')
    await flushPromises()

    expect(feedCalls(get).at(-1)![1]).toEqual({
      params: { path: { key: 'ERP' }, query: { field: ['restriction_categories'] } },
    })
    expect(chip('Field: Restriction categories')).toBeDefined()
  })

  it("sends System as the API's actor is null, without any person", async () => {
    const { get } = await mountAt([READER], [feed([PROJECT])], `?actor__is_null=true&actor=me`)

    expect(feedCalls(get)[0]![1]).toEqual({
      params: { path: { key: 'ERP' }, query: { actor__is_null: true } },
    })
    expect(chip('Person: System')).toBeDefined()
  })

  it("drops an old link's unknown values instead of sending them", async () => {
    const { get } = await mountAt(
      [READER],
      [feed([TASK])],
      // `constructor` and `toString` are every object's keys; Feb 30 is no day.
      `?entity_type=testcase&entity_type=toString&field=title&field=constructor&actor=nobody` +
        `&changed_at__gt=yesterday&changed_at__lt=2026-02-30`,
    )

    expect(feedCalls(get)[0]![1]).toEqual({ params: { path: { key: 'ERP' }, query: {} } })
  })

  it('says a reload is under way, so a filter change with the same count is said again', async () => {
    let answer: (value: unknown) => void = () => {}
    const later = new Promise((resolve) => (answer = resolve))
    const { router } = await mountAt([READER], [feed([TASK]), later])
    await vi.waitFor(() => expect(live()).toContain('1 entry'))

    await router.replace('/acme/projects/ERP/activity?entity_type=task')
    await vi.waitFor(() => expect(live()).toContain('Loading the activity…'))
    answer(feed([TASK]))
    await vi.waitFor(() => expect(live()).toContain('1 entry'))
  })

  it('names a person filtered by from the entries when the members list no longer has them', async () => {
    await mountAt([READER], [feed([TASK])], `?actor=${BEN}`)

    await vi.waitFor(() => expect(chip('Person: Ben Brooks')).toBeDefined())
  })

  it('shows no results with Clear filters, which clears them', async () => {
    const { router } = await mountAt([READER], [feed([]), feed([TASK])], '?entity_type=phase')

    expect(document.body.textContent).toContain('No activity matches these filters')
    chip('Clear filters')!.click()
    await flushPromises()

    expect(router.currentRoute.value.query).toEqual({})
    expect(entries()).toHaveLength(1)
  })
})
