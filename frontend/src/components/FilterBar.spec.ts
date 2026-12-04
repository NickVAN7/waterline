import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { expectNoA11yViolations } from '@/test/a11y'
import { stubResizeObserver } from '@/test/overlay'
import { choosePerson } from '@/test/picker'

import FilterBar, { type EnumFilter, FIND_AT, FIND_SHOWN, SEARCH_DELAY_MS } from './FilterBar.vue'

const ROLE: EnumFilter = {
  name: 'role',
  label: 'Role',
  options: [
    { value: 'owner', label: 'Owner' },
    { value: 'admin', label: 'Admin' },
    { value: 'member', label: 'Member' },
  ],
}
// A person filter (DL-428): Me and the people chosen, a picker for more, and "is empty".
const BOB = { user_id: 'u-bob', name: 'Bob Baker', email: 'bob@acme.example' }
const ASSIGNEE: EnumFilter = {
  name: 'assignee',
  label: 'Assignee',
  options: [{ value: 'me', label: 'Me' }],
  empty: true,
  search: () => Promise.resolve({ items: [BOB], more: 0 }),
}
// A reference filter with more options than fit: RQ-1 to RQ-<FIND_AT + FIND_SHOWN>.
const REQUIREMENT: EnumFilter = {
  name: 'requirement',
  label: 'Requirement',
  options: Array.from({ length: FIND_AT + FIND_SHOWN }, (_, i) => ({
    value: `r${i + 1}`,
    label: `RQ-${i + 1} ${i === 24 ? 'Vendor master' : 'Ledger'}`,
  })),
  empty: true,
}
const TOGGLE = { name: 'include_deactivated', label: 'Show deactivated', checked: false }

function mountBar(props: Partial<InstanceType<typeof FilterBar>['$props']> = {}) {
  return mount(FilterBar, {
    props: { searchLabel: 'Search people', search: '', filters: [ROLE], values: {}, ...props },
    global: { plugins: [PrimeVue], stubs: { transition: false } },
    attachTo: document.body,
  })
}
type Bar = ReturnType<typeof mountBar>
const changes = (wrapper: Bar) => wrapper.emitted('change')?.map(([c]) => c) ?? []
const button = (wrapper: Bar, name: string) =>
  wrapper.findAll('button').find((b) => (b.attributes('aria-label') ?? b.text()) === name)
const popover = () => document.querySelector<HTMLElement>('[role=dialog]')
const inPopover = (label: string) =>
  [...popover()!.querySelectorAll('label')]
    .find((l) => l.textContent!.trim() === label)!
    .querySelector('input')!
const menuItems = () => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')]

async function addFilter(wrapper: Bar, label: string) {
  await flushPromises()
  await button(wrapper, 'Add filter')!.trigger('click')
  await flushPromises()
  menuItems()
    .find((li) => li.textContent!.trim() === label)!
    .querySelector<HTMLElement>('a, [data-pc-section=itemcontent]')!
    .click()
  await flushPromises()
}

beforeEach(stubResizeObserver)
afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})
enableAutoUnmount(afterEach)

describe('FilterBar', () => {
  it('searches once typing settles, trimmed (DL-419)', async () => {
    vi.useFakeTimers()
    const wrapper = mountBar()
    const search = wrapper.get<HTMLInputElement>('input[type=search]')

    expect(wrapper.get(`label[for="${search.attributes('id')}"]`).text()).toBe('Search people')
    await search.setValue(' ann ')
    vi.advanceTimersByTime(SEARCH_DELAY_MS - 1)
    expect(changes(wrapper)).toEqual([])
    vi.advanceTimersByTime(1)

    expect(changes(wrapper)).toEqual([{ q: 'ann' }])
  })

  it('sends nothing for a search typed and undone, keeping the page', async () => {
    vi.useFakeTimers()
    const wrapper = mountBar({ search: 'ann' })
    const search = wrapper.get<HTMLInputElement>('input[type=search]')

    await search.setValue('anne')
    await search.setValue('ann ')
    vi.advanceTimersByTime(SEARCH_DELAY_MS)

    expect(changes(wrapper)).toEqual([])
  })

  it('keeps what is typed while the URL echoes an earlier search, but takes an outside change', async () => {
    vi.useFakeTimers()
    const wrapper = mountBar()
    const search = wrapper.get<HTMLInputElement>('input[type=search]')
    await search.setValue('an')
    vi.advanceTimersByTime(SEARCH_DELAY_MS)
    await search.setValue('ann')

    await wrapper.setProps({ search: 'an' })
    expect(search.element.value).toBe('ann')

    // Back, or a link: the field follows.
    await wrapper.setProps({ search: 'bob' })
    expect(search.element.value).toBe('bob')
  })

  it("caps the search at the API's 200 characters", () => {
    expect(mountBar().get('input[type=search]').attributes('maxlength')).toBe('200')
  })

  it('names each filter in use as a chip, with its operator and values', () => {
    const anyOf = mountBar({ values: { role: ['admin', 'member'] } })
    const noneOf = mountBar({ values: { role__not: ['owner'] } })

    expect(button(anyOf, 'Role: Admin, Member')?.attributes('aria-haspopup')).toBe('dialog')
    expect(button(noneOf, 'Role: not Owner')).toBeDefined()
    expect(button(anyOf, 'Remove Role filter')?.attributes('title')).toBe('Remove')
    // Every declared filter is in use: nothing left to add.
    expect(button(anyOf, 'Add filter')).toBeUndefined()
  })

  it('adds a filter from the menu, opening its popover on the operator', async () => {
    const wrapper = mountBar()

    await addFilter(wrapper, 'Role')

    expect(popover()?.getAttribute('aria-label')).toBe('Role filter')
    expect(document.activeElement).toBe(inPopover('Is any of'))
    await expectNoA11yViolations(document.body)
  })

  it('applies each value as it is ticked, any of by default', async () => {
    const wrapper = mountBar()
    await addFilter(wrapper, 'Role')

    inPopover('Admin').click()
    await wrapper.setProps({ values: { role: ['admin'] } })
    inPopover('Member').click()

    expect(changes(wrapper)).toEqual([
      { role: ['admin'], role__not: [] },
      { role: ['admin', 'member'], role__not: [] },
    ])
  })

  it('switches the values chosen to none of', async () => {
    const wrapper = mountBar({ values: { role: ['admin'] } })
    await flushPromises()
    await button(wrapper, 'Role: Admin')!.trigger('click')
    await flushPromises()

    inPopover('Is none of').click()

    expect(changes(wrapper)).toEqual([{ role: [], role__not: ['admin'] }])
  })

  it('changes nothing when the operator changes before any value is chosen', async () => {
    const wrapper = mountBar()
    await addFilter(wrapper, 'Role')

    inPopover('Is none of').click()

    expect(changes(wrapper)).toEqual([])
  })

  it('drops a filter just added and left without a value, focus back on Add filter', async () => {
    const wrapper = mountBar()
    await addFilter(wrapper, 'Role')

    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }),
    )
    await flushPromises()

    expect(button(wrapper, 'Role')).toBeUndefined()
    expect(document.activeElement).toBe(button(wrapper, 'Add filter')!.element)
  })

  it('keeps a chip whose last value is unticked until its popover closes, focus then on Add filter', async () => {
    const wrapper = mountBar({ values: { role: ['admin'] } })
    await flushPromises()
    await button(wrapper, 'Role: Admin')!.trigger('click')
    await flushPromises()

    inPopover('Admin').click()
    await wrapper.setProps({ values: {} })
    await flushPromises()
    expect(changes(wrapper)).toEqual([{ role: [], role__not: [] }])
    expect(button(wrapper, 'Role')).toBeDefined()
    expect(popover()).not.toBeNull()

    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }),
    )
    await flushPromises()

    expect(button(wrapper, 'Role')).toBeUndefined()
    expect(document.activeElement).toBe(button(wrapper, 'Add filter')!.element)
  })

  it('puts the search, then Add filter, then the chips, then Clear and the toggle (UI-TBL-10)', () => {
    const wrapper = mountBar({
      filters: [ROLE, { ...ROLE, name: 'team', label: 'Team' }],
      values: { role: ['admin'] },
      toggle: TOGGLE,
    })

    expect(
      wrapper
        .findAll('input[type=search], button, input[type=checkbox]')
        .map((el) => el.attributes('aria-label') ?? (el.text() || el.attributes('type'))),
    ).toEqual(['search', 'Add filter', 'Role: Admin', 'Remove Role filter', 'Clear', 'checkbox'])
  })

  it('leaves focus where the user clicked when the popover closes from outside', async () => {
    const wrapper = mountBar({ values: { role: ['admin'] } })
    await flushPromises()
    await button(wrapper, 'Role: Admin')!.trigger('click')
    await flushPromises()
    const search = wrapper.get<HTMLInputElement>('input[type=search]').element

    search.focus()
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    search.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()

    expect(button(wrapper, 'Role: Admin')!.attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(search)
  })

  it('removes a filter, focus moving to Add filter', async () => {
    const wrapper = mountBar({ values: { role__not: ['owner'] } })

    await button(wrapper, 'Remove Role filter')!.trigger('click')
    await wrapper.setProps({ values: {} })
    await flushPromises()

    expect(changes(wrapper)).toEqual([{ role: [], role__not: [] }])
    expect(document.activeElement).toBe(button(wrapper, 'Add filter')!.element)
  })

  it('offers Clear only while a search or a filter is set, not for the toggle alone (DL-420)', () => {
    expect(button(mountBar(), 'Clear')).toBeUndefined()
    expect(button(mountBar({ search: 'ann' }), 'Clear')).toBeDefined()
    expect(button(mountBar({ values: { role: ['admin'] } }), 'Clear')).toBeDefined()
    expect(button(mountBar({ toggle: { ...TOGGLE, checked: true } }), 'Clear')).toBeUndefined()
  })

  it('clears the search and every filter, leaving the toggle, focus moving to the search (DL-420)', async () => {
    const wrapper = mountBar({
      search: 'ann',
      values: { role: ['admin'] },
      toggle: { ...TOGGLE, checked: true },
    })

    await button(wrapper, 'Clear')!.trigger('click')
    await flushPromises()

    expect(changes(wrapper)).toEqual([{ q: '', role: [], role__not: [] }])
    expect(wrapper.get<HTMLInputElement>('input[type=search]').element.value).toBe('')
    expect(document.activeElement).toBe(wrapper.get('input[type=search]').element)
  })

  it('shows the toggle last, for those given it, and sets its parameter', async () => {
    const without = mountBar()
    const wrapper = mountBar({ toggle: TOGGLE })

    expect(without.find('input[name=include_deactivated]').exists()).toBe(false)
    const box = wrapper.get<HTMLInputElement>('input[name=include_deactivated]')
    expect(wrapper.get('label:has(input[name=include_deactivated])').text()).toBe(
      'Show deactivated',
    )
    await box.setValue(true)
    await wrapper.setProps({ toggle: { ...TOGGLE, checked: true } })
    await box.setValue(false)

    expect(changes(wrapper)).toEqual([{ include_deactivated: 'true' }, { include_deactivated: '' }])
    await expectNoA11yViolations(wrapper)
  })

  it('has only the search with no declared filters', () => {
    const wrapper = mountBar({ filters: [] })

    expect(button(wrapper, 'Add filter')).toBeUndefined()
    expect(wrapper.findAll('input')).toHaveLength(1)
  })

  describe('is empty, a person, a long list (DL-428)', () => {
    it('offers "Is empty" only where declared, applying it alone and hiding the values', async () => {
      const wrapper = mountBar({ filters: [ROLE, ASSIGNEE] })
      await addFilter(wrapper, 'Role')
      expect(popover()!.textContent).not.toContain('Is empty')
      await button(wrapper, 'Remove Role filter')!.trigger('click')
      await addFilter(wrapper, 'Assignee')

      inPopover('Is empty').click()
      await flushPromises()

      expect(changes(wrapper).at(-1)).toEqual({
        assignee: [],
        assignee__not: [],
        assignee__is_null: 'true',
      })
      expect(popover()!.querySelector('input[type=checkbox]')).toBeNull()
    })

    it('names an "is empty" chip, and leaves it for the values chosen next', async () => {
      const wrapper = mountBar({ filters: [ASSIGNEE], values: { assignee__is_null: ['true'] } })
      await flushPromises()
      await button(wrapper, 'Assignee: is empty')!.trigger('click')
      await flushPromises()
      expect(inPopover('Is empty').checked).toBe(true)

      inPopover('Is any of').click()
      await flushPromises()
      inPopover('Me').click()

      expect(changes(wrapper)).toEqual([
        { assignee: [], assignee__not: [], assignee__is_null: '' },
        { assignee: ['me'], assignee__not: [], assignee__is_null: '' },
      ])
    })

    it('removes and clears "is empty" with the rest', async () => {
      const values = { assignee__is_null: ['true'] }
      const removed = mountBar({ filters: [ASSIGNEE], values })
      const cleared = mountBar({ filters: [ASSIGNEE], values })

      await button(removed, 'Remove Assignee filter')!.trigger('click')
      await button(cleared, 'Clear')!.trigger('click')

      const none = { assignee: [], assignee__not: [], assignee__is_null: '' }
      expect(changes(removed)).toEqual([none])
      expect(changes(cleared)).toEqual([{ q: '', ...none }])
    })

    it('adds a person from the picker, naming them before the host has', async () => {
      const wrapper = mountBar({ filters: [ASSIGNEE], values: { assignee: ['me'] } })
      await flushPromises()
      await button(wrapper, 'Assignee: Me')!.trigger('click')
      await flushPromises()
      const picker = popover()!.querySelector<HTMLInputElement>('input[role=combobox]')!
      expect(document.querySelector(`label[for="${picker.id}"]`)!.textContent).toContain(
        'Add a person',
      )

      await choosePerson(picker.id, 'bob')
      await wrapper.setProps({ values: { assignee: ['me', 'u-bob'] } })

      expect(changes(wrapper)).toEqual([
        { assignee: ['me', 'u-bob'], assignee__not: [], assignee__is_null: '' },
      ])
      expect(button(wrapper, 'Assignee: Me, Bob Baker')).toBeDefined()
      expect(inPopover('Bob Baker').checked).toBe(true)
      await expectNoA11yViolations(document.body)
    })

    it('keeps a person unticked in the popover listed, focus on their box (UI-TBL-10)', async () => {
      const wrapper = mountBar({ filters: [ASSIGNEE], values: { assignee: ['me'] } })
      await flushPromises()
      await button(wrapper, 'Assignee: Me')!.trigger('click')
      await flushPromises()
      const picker = popover()!.querySelector<HTMLInputElement>('input[role=combobox]')!
      await choosePerson(picker.id, 'bob')
      await wrapper.setProps({ values: { assignee: ['me', 'u-bob'] } })
      const bob = inPopover('Bob Baker')
      bob.focus()

      bob.click()
      await wrapper.setProps({ values: { assignee: ['me'] } })
      await flushPromises()

      expect(inPopover('Bob Baker')).toBe(bob)
      expect(bob.checked).toBe(false)
      expect(document.activeElement).toBe(bob)
    })

    it('keeps a long list in its order while values are ticked and unticked', async () => {
      const wrapper = mountBar({ filters: [REQUIREMENT], values: { requirement: ['r30'] } })
      await flushPromises()
      await button(wrapper, 'Requirement: RQ-30 Ledger')!.trigger('click')
      await flushPromises()
      const order = () =>
        [...popover()!.querySelectorAll('label:has(input[type=checkbox])')].map((l) =>
          l.textContent!.trim(),
        )
      const before = order()

      inPopover('RQ-5 Ledger').click()
      await wrapper.setProps({ values: { requirement: ['r30', 'r5'] } })
      inPopover('RQ-30 Ledger').click()
      await wrapper.setProps({ values: { requirement: ['r5'] } })
      await flushPromises()

      expect(order()).toEqual(before)
    })

    it("says the find field's result once typing settles", async () => {
      const wrapper = mountBar({ filters: [REQUIREMENT], values: { requirement: ['r30'] } })
      await flushPromises()
      await button(wrapper, 'Requirement: RQ-30 Ledger')!.trigger('click')
      await flushPromises()
      const find = popover()!.querySelector<HTMLInputElement>('input[type=search]')!
      const said = () => wrapper.get('p[aria-live=polite]').text()
      vi.useFakeTimers()

      find.value = 'vendor'
      find.dispatchEvent(new Event('input'))
      await vi.runAllTimersAsync()
      expect(said()).toBe('1 match.')
      find.value = 'payroll'
      find.dispatchEvent(new Event('input'))
      await vi.runAllTimersAsync()

      expect(said()).toBe('No requirement matches.')
    })

    it('says nothing until typing settles, nor for a filter reopened or closed mid-typing', async () => {
      const wrapper = mountBar({
        filters: [REQUIREMENT, ROLE],
        values: { requirement: ['r30'], role: ['admin'] },
      })
      await flushPromises()
      await button(wrapper, 'Requirement: RQ-30 Ledger')!.trigger('click')
      await flushPromises()
      const find = popover()!.querySelector<HTMLInputElement>('input[type=search]')!
      const said = () => wrapper.get('p[aria-live=polite]').text()
      vi.useFakeTimers()
      find.value = 'vendor'
      find.dispatchEvent(new Event('input'))
      await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS - 1)
      expect(said()).toBe('')

      // Closed before it settles: nothing said after.
      find.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }),
      )
      await vi.runAllTimersAsync()
      expect(said()).toBe('')
      // Reopened, and a short filter opened: no result to say.
      await button(wrapper, 'Requirement: RQ-30 Ledger')!.trigger('click')
      await vi.runAllTimersAsync()
      await button(wrapper, 'Role: Admin')!.trigger('click')
      await vi.runAllTimersAsync()

      expect(said()).toBe('')
    })

    it("keeps the chip expanded and controlling the popover after a tick (the host's new filters)", async () => {
      const wrapper = mountBar({ filters: [ASSIGNEE], values: { assignee: ['me'] } })
      await flushPromises()
      await button(wrapper, 'Assignee: Me')!.trigger('click')
      await flushPromises()

      inPopover('Me').click()
      await wrapper.setProps({ filters: [{ ...ASSIGNEE }], values: {} })
      await flushPromises()

      const chipButton = button(wrapper, 'Assignee')!
      expect(chipButton.attributes('aria-expanded')).toBe('true')
      expect(chipButton.attributes('aria-controls')).toBe(popover()!.id)
    })

    it(`finds among more than ${FIND_AT} options, listing the chosen and the first ${FIND_SHOWN} matches`, async () => {
      const wrapper = mountBar({ filters: [REQUIREMENT], values: { requirement: ['r30'] } })
      await flushPromises()
      await button(wrapper, 'Requirement: RQ-30 Ledger')!.trigger('click')
      await flushPromises()
      const boxes = () =>
        [...popover()!.querySelectorAll('label:has(input[type=checkbox])')].map((l) =>
          l.textContent!.trim(),
        )
      expect(boxes()).toHaveLength(1 + FIND_SHOWN)
      expect(boxes()[0]).toBe('RQ-30 Ledger')
      expect(popover()!.textContent).toContain(`${FIND_AT - 1} more: type to find them.`)

      const find = popover()!.querySelector<HTMLInputElement>('input[type=search]')!
      expect(document.querySelector(`label[for="${find.id}"]`)!.textContent).toBe(
        'Find requirement',
      )
      find.value = 'VENDOR'
      find.dispatchEvent(new Event('input'))
      await flushPromises()

      expect(boxes()).toEqual(['RQ-30 Ledger', 'RQ-25 Vendor master'])
      expect(popover()!.textContent).not.toContain('more: type')
      find.value = 'payroll'
      find.dispatchEvent(new Event('input'))
      await flushPromises()
      expect(boxes()).toEqual(['RQ-30 Ledger'])
      expect(popover()!.textContent).toContain('No requirement matches.')
      await expectNoA11yViolations(document.body)
    })
  })

  describe('no search, yes or no, any of only (DL-441)', () => {
    const HAS_TASKS: EnumFilter = {
      name: 'has_tasks',
      label: 'Has tasks',
      options: [
        { value: 'true', label: 'Yes' },
        { value: 'false', label: 'No' },
      ],
      boolean: true,
    }
    const APPROVAL: EnumFilter = {
      name: 'approval',
      label: 'Approval',
      options: [
        { value: 'awaiting', label: 'Awaiting approval' },
        { value: 'approved', label: 'Approved' },
      ],
      anyOnly: true,
    }
    const bare = (props: Partial<InstanceType<typeof FilterBar>['$props']> = {}) =>
      mountBar({ searchLabel: undefined, search: undefined, ...props })

    it('has no search field without a search label', async () => {
      const wrapper = bare()

      expect(wrapper.find('input[type=search]').exists()).toBe(false)
      expect(button(wrapper, 'Add filter')).toBeDefined()
      await expectNoA11yViolations(wrapper)
    })

    it('clears without a search field, focus moving to Add filter', async () => {
      const wrapper = bare({ values: { role: ['admin'] } })

      await button(wrapper, 'Clear')!.trigger('click')
      await wrapper.setProps({ values: {} })
      await flushPromises()

      expect(changes(wrapper)).toEqual([{ q: '', role: [], role__not: [] }])
      expect(document.activeElement).toBe(button(wrapper, 'Add filter')!.element)
    })

    it('names a yes-or-no chip by its value', () => {
      const wrapper = bare({ filters: [HAS_TASKS], values: { has_tasks: ['false'] } })

      expect(wrapper.text()).toContain('Has tasks: No')
    })

    it('picks yes or no with radio buttons and no operator, focus on the first', async () => {
      const wrapper = bare({ filters: [HAS_TASKS] })
      await addFilter(wrapper, 'Has tasks')

      expect(popover()!.textContent).not.toContain('Is any of')
      expect(inPopover('Yes').type).toBe('radio')
      expect(document.activeElement).toBe(inPopover('Yes'))
      inPopover('No').click()

      expect(changes(wrapper)).toEqual([{ has_tasks: ['false'], has_tasks__not: [] }])
      await expectNoA11yViolations(document.body)
    })

    it('removes a yes-or-no filter without a none-of parameter', async () => {
      const wrapper = bare({ filters: [HAS_TASKS], values: { has_tasks: ['true'] } })

      await button(wrapper, 'Remove Has tasks filter')!.trigger('click')

      expect(changes(wrapper)).toEqual([{ has_tasks: [] }])
    })

    it('offers an any-of-only filter its values with no operator, focus on the first', async () => {
      const wrapper = bare({ filters: [APPROVAL] })
      await addFilter(wrapper, 'Approval')

      expect(popover()!.textContent).not.toContain('Is none of')
      expect(popover()!.querySelector('legend')!.textContent).toBe('Approval')
      expect(document.activeElement).toBe(inPopover('Awaiting approval'))
      inPopover('Awaiting approval').click()

      expect(changes(wrapper)).toEqual([{ approval: ['awaiting'], approval__not: [] }])
      await expectNoA11yViolations(document.body)
    })
  })
})
