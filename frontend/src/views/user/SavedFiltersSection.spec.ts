import { flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { client } from '@/api/client'
import type { components } from '@/api/schema'
import { expectNoA11yViolations } from '@/test/a11y'
import { failed, noContent, ok, validationFailed } from '@/test/api'
import { stubDialog, stubResizeObserver } from '@/test/overlay'
import { listPage } from '@/test/workspace'

import SavedFiltersSection from './SavedFiltersSection.vue'

// Account settings' Saved filters (DL-450): the user's own, by project then list; Rename and
// Delete in each row's ⋯ menu.

type SavedFilter = components['schemas']['SavedFilterRead']

function saved(id: string, name: string, overrides: Partial<SavedFilter> = {}): SavedFilter {
  return {
    id,
    project_id: 'p-pmt',
    project_key: 'PMT',
    project_name: 'Payments',
    list: 'tasks',
    name,
    query: 'status=todo',
    created_at: '2026-12-01T09:00:00Z',
    updated_at: '2026-12-01T09:00:00Z',
    ...overrides,
  }
}
const BUGS = saved('f-bugs', 'Open bugs')
const MINE = saved('f-mine', 'Mine', { list: 'requirements' })
const ERRORED = failed(500, { code: 'internal', message: 'x', details: {} })

let get: ReturnType<typeof vi.spyOn>

async function mountSection() {
  const wrapper = mount(SavedFiltersSection, {
    global: { plugins: [PrimeVue], stubs: { transition: false } },
    attachTo: document.body,
  })
  await flushPromises()
  return wrapper
}
type Section = Awaited<ReturnType<typeof mountSection>>

const rows = (wrapper: Section) =>
  wrapper.findAll('tbody tr').map((tr) => tr.findAll('td').map((td) => td.text()))
const more = (name: string) => `button[aria-label="More actions for ${name}"]`
async function rowAction(wrapper: Section, name: string, action: string) {
  await wrapper.get(more(name)).trigger('click')
  await flushPromises()
  ;[...document.querySelectorAll<HTMLElement>('[role=menuitem]')]
    .find((li) => li.textContent!.trim() === action)!
    .querySelector<HTMLElement>('a, [data-pc-section=itemcontent]')!
    .click()
  await flushPromises()
}
const openDialog = () => document.querySelector<HTMLDialogElement>('dialog[open]')
async function typeName(name: string) {
  const field = document.querySelector<HTMLInputElement>('#saved-filter-name')!
  field.value = name
  field.dispatchEvent(new Event('input'))
  field.form!.requestSubmit()
  await flushPromises()
}
async function confirmDelete() {
  ;[...openDialog()!.querySelectorAll('button')]
    .find((b) => b.textContent!.trim() === 'Delete filter')!
    .click()
  await flushPromises()
}

beforeEach(() => {
  stubResizeObserver()
  stubDialog()
  get = vi.spyOn(client, 'GET').mockResolvedValue(ok(listPage([BUGS, MINE])))
})
afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('SavedFiltersSection', () => {
  it('lists your saved filters with their project and list', async () => {
    const wrapper = await mountSection()

    expect(get).toHaveBeenCalledWith('/api/me/saved-filters', {
      params: { query: { limit: 200 } },
    })
    expect(rows(wrapper)).toEqual([
      ['Open bugs', 'PMT Payments', 'Tasks', ''],
      ['Mine', 'PMT Payments', 'Requirements', ''],
    ])
    expect(wrapper.get('[role=region]').attributes('aria-labelledby')).toBe('saved-filters')
    await expectNoA11yViolations(wrapper)
  })

  it('says how to save one when there are none', async () => {
    get.mockResolvedValue(ok(listPage([])))
    const wrapper = await mountSection()

    expect(wrapper.get('h3').text()).toBe('No saved filters')
    expect(wrapper.text()).toContain(
      "set filters on a project's list, then choose Add filter, Save current filters….",
    )
    expect(wrapper.find('table').exists()).toBe(false)
  })

  it('shows a load failure with Try again, which loads them', async () => {
    get.mockResolvedValueOnce(ERRORED)
    const wrapper = await mountSection()
    expect(wrapper.text()).toContain("Couldn't load your saved filters")

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Try again')!
      .trigger('click')
    await flushPromises()

    expect(rows(wrapper)).toHaveLength(2)
  })

  it('renames one through a dialog filled with its name', async () => {
    const patch = vi.spyOn(client, 'PATCH').mockResolvedValue(ok({ ...BUGS, name: 'Bugs' }))
    const wrapper = await mountSection()
    await rowAction(wrapper, 'Open bugs, PMT Tasks', 'Rename')
    expect(openDialog()!.querySelector('h2')!.textContent).toBe('Rename "Open bugs" (PMT Tasks)')
    expect(document.querySelector<HTMLInputElement>('#saved-filter-name')!.value).toBe('Open bugs')
    get.mockResolvedValue(ok(listPage([{ ...BUGS, name: 'Bugs' }, MINE])))

    await typeName('Bugs')

    expect(patch).toHaveBeenCalledWith('/api/me/saved-filters/{filter_id}', {
      params: { path: { filter_id: 'f-bugs' } },
      body: { name: 'Bugs' },
    })
    expect(wrapper.text()).toContain('Renamed to "Bugs".')
    expect(rows(wrapper)[0]![0]).toBe('Bugs')
    expect(document.activeElement).toBe(wrapper.get(more('Bugs, PMT Tasks')).element)
  })

  it('shows a name already used at the field', async () => {
    vi.spyOn(client, 'PATCH').mockResolvedValue(
      validationFailed([
        {
          loc: ['body', 'name'],
          message: 'You already have a saved filter with this name.',
          type: 'taken',
        },
      ]),
    )
    const wrapper = await mountSection()
    await rowAction(wrapper, 'Open bugs, PMT Tasks', 'Rename')

    await typeName('Mine')

    expect(openDialog()!.textContent).toContain('You already have a saved filter with this name.')
  })

  it('says a filter renamed after it went is gone, and lists what is left', async () => {
    vi.spyOn(client, 'PATCH').mockResolvedValue(
      failed(404, { code: 'not_found', message: 'Not found.', details: {} }),
    )
    const wrapper = await mountSection()
    await rowAction(wrapper, 'Open bugs, PMT Tasks', 'Rename')
    get.mockResolvedValue(ok(listPage([MINE])))

    await typeName('Bugs')

    expect(openDialog()).toBeNull()
    expect(wrapper.get('[role=alert]').text()).toContain(
      `"Open bugs" isn't one of your saved filters any more.`,
    )
    expect(rows(wrapper)).toHaveLength(1)
  })

  it('deletes one once confirmed, focus on the row that takes its place', async () => {
    const remove = vi.spyOn(client, 'DELETE').mockResolvedValue(noContent())
    const wrapper = await mountSection()
    await rowAction(wrapper, 'Open bugs, PMT Tasks', 'Delete')
    expect(openDialog()!.querySelector('h2')!.textContent).toBe('Delete "Open bugs" (PMT Tasks)?')
    get.mockResolvedValue(ok(listPage([MINE])))

    await confirmDelete()

    expect(remove).toHaveBeenCalledWith('/api/me/saved-filters/{filter_id}', {
      params: { path: { filter_id: 'f-bugs' } },
    })
    expect(wrapper.text()).toContain('Deleted "Open bugs".')
    expect(rows(wrapper).map((r) => r[0])).toEqual(['Mine'])
    expect(document.activeElement).toBe(wrapper.get(more('Mine, PMT Requirements')).element)
  })

  it('sends nothing when the delete is cancelled', async () => {
    const remove = vi.spyOn(client, 'DELETE')
    const wrapper = await mountSection()
    await rowAction(wrapper, 'Open bugs, PMT Tasks', 'Delete')

    ;[...openDialog()!.querySelectorAll('button')]
      .find((b) => b.textContent!.trim() === 'Cancel')!
      .click()
    await flushPromises()

    expect(remove).not.toHaveBeenCalled()
    expect(rows(wrapper)).toHaveLength(2)
  })

  it('focuses the heading when the last one is deleted', async () => {
    get.mockResolvedValue(ok(listPage([BUGS])))
    vi.spyOn(client, 'DELETE').mockResolvedValue(noContent())
    const wrapper = await mountSection()
    await rowAction(wrapper, 'Open bugs, PMT Tasks', 'Delete')
    get.mockResolvedValue(ok(listPage([])))

    await confirmDelete()

    expect(document.activeElement).toBe(wrapper.get('#saved-filters').element)
  })

  it('shows a failed delete in an alert, the filter still listed', async () => {
    vi.spyOn(client, 'DELETE').mockResolvedValue(ERRORED)
    const wrapper = await mountSection()
    await rowAction(wrapper, 'Open bugs, PMT Tasks', 'Delete')

    await confirmDelete()

    expect(wrapper.get('[role=alert]').text()).toContain(`Couldn't delete "Open bugs".`)
    expect(rows(wrapper)).toHaveLength(2)
  })

  it("dismissing a failed delete's alert puts focus back on that row's menu", async () => {
    vi.spyOn(client, 'DELETE').mockResolvedValue(ERRORED)
    const wrapper = await mountSection()
    await rowAction(wrapper, 'Mine, PMT Requirements', 'Delete')
    await confirmDelete()

    await wrapper.get('[role=alert] button').trigger('click')
    await flushPromises()

    expect(document.activeElement).toBe(wrapper.get(more('Mine, PMT Requirements')).element)
  })
})
