import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { client } from '@/api/client'
import { TASK_SORTS } from '@/app/labels'
import type { components } from '@/api/schema'
import { expectNoA11yViolations } from '@/test/a11y'
import { failed, ok, validationFailed } from '@/test/api'
import { stubDialog, stubResizeObserver } from '@/test/overlay'
import { testRouter } from '@/test/router'
import { listPage } from '@/test/workspace'

import FilterBar, { type EnumFilter } from './FilterBar.vue'

// The saved filters of a project list's bar (DL-450), a group at the end of its Add filter menu
// (S4-C15), through the bar that hosts them.

type SavedFilter = components['schemas']['SavedFilterRead']

const STATUS: EnumFilter = {
  name: 'status',
  label: 'Status',
  options: [
    { value: 'todo', label: 'To do' },
    { value: 'done', label: 'Done' },
  ],
}
const ASSIGNEE: EnumFilter = { name: 'assignee_id', label: 'Assignee', options: [], empty: true }
const DATE: EnumFilter = { name: 'changed_at', label: 'Date', options: [], date: true }
const TOGGLE = { name: 'show_closed', label: 'Show done and cancelled', checked: false }
const TARGET = { projectId: 'p-pmt', list: 'tasks' as const }

function saved(name: string, query: string): SavedFilter {
  return {
    id: `f-${name}`,
    project_id: 'p-pmt',
    project_key: 'PMT',
    project_name: 'Payments',
    list: 'tasks',
    name,
    query,
    created_at: '2026-12-01T09:00:00Z',
    updated_at: '2026-12-01T09:00:00Z',
  }
}

let get: ReturnType<typeof vi.spyOn>
let post: ReturnType<typeof vi.spyOn>

async function mountBar(props: Partial<InstanceType<typeof FilterBar>['$props']> = {}) {
  const router = await testRouter('/acme/projects/PMT/tasks/backlog')
  const wrapper = mount(FilterBar, {
    props: {
      searchLabel: 'Search tasks',
      search: '',
      filters: [STATUS, ASSIGNEE],
      values: {},
      toggle: TOGGLE,
      saved: TARGET,
      ...props,
    },
    global: { plugins: [PrimeVue, router], stubs: { transition: false } },
    attachTo: document.body,
  })
  await flushPromises()
  return { wrapper, router }
}
type Bar = Awaited<ReturnType<typeof mountBar>>['wrapper']

const changes = (wrapper: Bar) => wrapper.emitted('change')?.map(([c]) => c) ?? []
const menuButton = (wrapper: Bar) =>
  wrapper.findAll('button').find((b) => b.text() === 'Add filter')
const menuItems = () => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')]
const itemTexts = () => menuItems().map((li) => li.textContent!.trim())
// The menu's last group heading ("Filters" and "Sort by" have theirs, S5-C0i) and the items after
// it, in order.
const savedGroup = () => {
  const heading = [...document.querySelectorAll<HTMLElement>('[data-pc-section=submenulabel]')].at(
    -1,
  )
  const after: string[] = []
  for (let li = heading?.nextElementSibling; li; li = li.nextElementSibling)
    if (li.getAttribute('role') === 'menuitem') after.push(li.textContent!.trim())
  return { heading: heading?.textContent?.trim(), items: after }
}
async function openMenu(wrapper: Bar) {
  await menuButton(wrapper)!.trigger('click')
  await flushPromises()
}
async function choose(label: string) {
  menuItems()
    .find((li) => li.textContent!.trim() === label)!
    .querySelector<HTMLElement>('a, [data-pc-section=itemcontent]')!
    .click()
  await flushPromises()
}

beforeEach(() => {
  stubResizeObserver()
  stubDialog()
  get = vi
    .spyOn(client, 'GET')
    .mockResolvedValue(
      ok(listPage([saved('Open bugs', 'status=todo&assignee_id__is_null=true&old_filter=x')])),
    )
  post = vi.spyOn(client, 'POST')
})
afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})
// After the clean-up above: hooks run last first, so the bar unmounts before the page empties.
enableAutoUnmount(afterEach)

describe('Saved filters menu', () => {
  it('is only on a project list: a bar without `saved` has none', async () => {
    const { wrapper } = await mountBar({ saved: undefined })

    await openMenu(wrapper)

    expect(itemTexts()).toEqual(['Status', 'Assignee'])
    expect(savedGroup().heading).toBeUndefined()
    expect(get).not.toHaveBeenCalled()
    expect(wrapper.findAll('button').some((b) => b.text() === 'Saved filters')).toBe(false)
  })

  it("lists the list's saved filters under Add filter's filters, loaded when first opened", async () => {
    const { wrapper } = await mountBar()
    expect(get).not.toHaveBeenCalled()

    await openMenu(wrapper)

    expect(get).toHaveBeenCalledWith('/api/me/saved-filters', {
      params: { query: { project_id: ['p-pmt'], list: ['tasks'], limit: 200 } },
    })
    expect(itemTexts().slice(0, 2)).toEqual(['Status', 'Assignee'])
    expect(document.querySelectorAll('[role=separator]')).toHaveLength(2)
    expect(savedGroup()).toEqual({
      heading: 'Saved filters',
      items: [
        'Open bugs',
        'Save current filters… (nothing set to save yet)',
        'Manage saved filters',
      ],
    })
    // A group's heading isn't announced: each saved filter is named as one.
    expect(
      menuItems()
        .find((li) => li.textContent!.trim() === 'Open bugs')!
        .getAttribute('aria-label'),
    ).toBe('Saved filter: Open bugs')
    await expectNoA11yViolations(wrapper)
  })

  it('keeps Add filter, with the saved filters alone, once every filter is in use', async () => {
    const { wrapper } = await mountBar({
      filters: [STATUS],
      values: { status: ['todo'] },
    })

    await openMenu(wrapper)

    expect(itemTexts()).toEqual(['Open bugs', 'Save current filters…', 'Manage saved filters'])
    expect(savedGroup().heading).toBe('Saved filters')
  })

  it('applying one replaces the setup, dropping a parameter the list no longer has', async () => {
    const { wrapper } = await mountBar({
      search: 'ledger',
      values: { status: ['done'] },
      toggle: { ...TOGGLE, checked: true },
    })
    await openMenu(wrapper)

    await choose('Open bugs')

    expect(changes(wrapper)).toEqual([
      {
        status: ['todo'],
        assignee_id: [],
        q: '',
        assignee_id__is_null: 'true',
        show_closed: '',
      },
    ])
    expect(wrapper.text()).toContain('Applied "Open bugs".')
    expect(document.activeElement).toBe(menuButton(wrapper)!.element)
  })

  it("saves and applies a date filter's range, a saved one with none clearing it", async () => {
    post.mockResolvedValue(ok(saved('Last week', ''), 201))
    get.mockResolvedValue(ok(listPage([saved('Any day', 'status=todo')])))
    const { wrapper } = await mountBar({
      filters: [STATUS, DATE],
      values: { changed_at__gt: ['2026-11-30'], changed_at__lt: ['2026-12-08'] },
    })
    await openMenu(wrapper)
    await choose('Save current filters…')
    const field = document.querySelector<HTMLInputElement>('#saved-filter-name')!
    field.value = 'Last week'
    field.dispatchEvent(new Event('input'))
    field.form!.requestSubmit()
    await flushPromises()
    expect(post.mock.calls[0]![1].body.query).toBe(
      'changed_at__gt=2026-11-30&changed_at__lt=2026-12-08',
    )

    await openMenu(wrapper)
    await choose('Any day')

    expect(changes(wrapper)).toEqual([
      { status: ['todo'], changed_at__gt: '', changed_at__lt: '', q: '', show_closed: '' },
    ])
  })

  it("clears Applied once the bar changes again, not at the apply's own change", async () => {
    const { wrapper } = await mountBar()
    await openMenu(wrapper)
    await choose('Open bugs')

    await wrapper.setProps({ values: { status: ['todo'], assignee_id__is_null: ['true'] } })
    expect(wrapper.text()).toContain('Applied "Open bugs".')
    await wrapper.setProps({ search: 'ledger' })
    expect(wrapper.text()).not.toContain('Applied')
  })

  it('clears Applied after an apply that changed nothing, at the next change', async () => {
    get.mockResolvedValue(ok(listPage([saved('Closed too', 'show_closed=true')])))
    const { wrapper } = await mountBar({ toggle: undefined })
    await openMenu(wrapper)
    await choose('Closed too')
    expect(wrapper.text()).toContain('Applied "Closed too".')

    await wrapper.setProps({ search: 'ledger' })

    expect(wrapper.text()).not.toContain('Applied')
  })

  it('says so when there are none for this list', async () => {
    get.mockResolvedValue(ok(listPage([])))
    const { wrapper } = await mountBar()

    await openMenu(wrapper)

    expect(savedGroup().items[0]).toBe('No saved filters for this list yet')
  })

  it('offers to load them again when they fail to load', async () => {
    get.mockResolvedValueOnce(failed(500, { code: 'internal', message: 'x', details: {} }))
    const { wrapper } = await mountBar()
    await openMenu(wrapper)
    expect(savedGroup().items[0]).toBe("Couldn't load your saved filters. Try again")

    await choose("Couldn't load your saved filters. Try again")

    expect(get).toHaveBeenCalledTimes(2)
    expect(document.activeElement).toBe(menuButton(wrapper)!.element)
  })

  it('keeps Save listed but blocked, with its reason, while nothing is set', async () => {
    const { wrapper } = await mountBar()
    await openMenu(wrapper)
    const save = menuItems().find((li) => li.textContent!.includes('Save current filters'))!

    expect(save.getAttribute('aria-disabled')).toBe('true')
    await choose('Save current filters… (nothing set to save yet)')
    expect(document.querySelector('dialog[open]')).toBeNull()
    expect(post).not.toHaveBeenCalled()
  })

  it("saves the bar's sort, and applying one with none goes back to Manual (S4-C15)", async () => {
    post.mockResolvedValue(ok(saved('By due', ''), 201))
    get.mockResolvedValue(ok(listPage([saved('Plain', 'status=todo')])))
    const { wrapper } = await mountBar({
      toggle: undefined,
      sort: { fields: TASK_SORTS, value: '-due_date' },
    })
    await openMenu(wrapper)
    await choose('Save current filters…')
    const field = document.querySelector<HTMLInputElement>('#saved-filter-name')!
    field.value = 'By due'
    field.dispatchEvent(new Event('input'))
    field.form!.requestSubmit()
    await flushPromises()
    expect(post.mock.calls[0]![1].body.query).toBe('sort=-due_date')

    await openMenu(wrapper)
    await choose('Plain')

    expect(changes(wrapper)).toEqual([
      { status: ['todo'], assignee_id: [], q: '', assignee_id__is_null: '', sort: '' },
    ])
  })

  it("saves the bar's search, filters, and toggle under the name given", async () => {
    post.mockResolvedValue(ok(saved('Mine', ''), 201))
    const { wrapper } = await mountBar({
      search: 'ledger',
      values: { status: ['todo', 'done'], assignee_id__is_null: ['true'] },
      toggle: { ...TOGGLE, checked: true },
    })
    await openMenu(wrapper)
    await choose('Save current filters…')
    const field = document.querySelector<HTMLInputElement>('#saved-filter-name')!
    expect(document.activeElement).toBe(field)

    field.value = 'Mine'
    field.dispatchEvent(new Event('input'))
    field.form!.requestSubmit()
    await flushPromises()

    expect(post).toHaveBeenCalledWith('/api/me/saved-filters', {
      body: {
        project_id: 'p-pmt',
        list: 'tasks',
        name: 'Mine',
        query: 'q=ledger&status=todo&status=done&assignee_id__is_null=true&show_closed=true',
      },
    })
    expect(wrapper.text()).toContain('Saved "Mine".')
    expect(get).toHaveBeenCalledTimes(2)
  })

  it('shows a name already used on the list at the field, focused', async () => {
    post.mockResolvedValue(
      validationFailed([
        {
          loc: ['body', 'name'],
          message: 'You already have a saved filter with this name.',
          type: 'taken',
        },
      ]),
    )
    const { wrapper } = await mountBar({ values: { status: ['todo'] } })
    await openMenu(wrapper)
    await choose('Save current filters…')
    const field = document.querySelector<HTMLInputElement>('#saved-filter-name')!
    field.value = 'Mine'
    field.dispatchEvent(new Event('input'))

    field.form!.requestSubmit()
    await flushPromises()

    expect(document.querySelector('dialog[open]')!.textContent).toContain(
      'You already have a saved filter with this name.',
    )
    expect(document.activeElement).toBe(field)
  })

  it('links to Account settings to manage them', async () => {
    const { wrapper, router } = await mountBar()
    await openMenu(wrapper)

    await choose('Manage saved filters')

    await vi.waitFor(() =>
      expect(router.currentRoute.value.fullPath).toBe('/account#saved-filters'),
    )
  })
})
