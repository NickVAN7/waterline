import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { client } from '@/api/client'
import { TASK_SORTS } from '@/app/labels'
import { expectNoA11yViolations } from '@/test/a11y'
import { ok } from '@/test/api'
import {
  chooseListSetting,
  listSetting,
  listSettingsButton,
  openListSettings,
} from '@/test/listSettings'
import { stubResizeObserver, stubWidth } from '@/test/overlay'
import { choosePerson } from '@/test/picker'
import { testRouter } from '@/test/router'
import { listPage } from '@/test/workspace'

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
// A person filter (DL-428): Me and the people chosen, a picker for more, and None (DL-442).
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
// A date filter (DL-446): From and To, inclusive, sent as the API's exclusive bounds.
const DATE: EnumFilter = { name: 'changed_at', label: 'Date', date: true, options: [] }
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
/** Waits for the popover to have closed (S5-C0i: a choice closes it) and its focus to be placed. */
async function popoverClosed() {
  await vi.waitFor(() => expect(popover()).toBeNull())
  await flushPromises()
}
async function openChip(wrapper: Bar, name: string) {
  await flushPromises()
  await button(wrapper, name)!.trigger('click')
  await flushPromises()
}
/** A key as the browser sends it, `repeat` for one held down; false when its default is prevented. */
const press = (
  target: HTMLElement,
  key: string,
  type: 'keydown' | 'keyup' = 'keydown',
  repeat = false,
) =>
  target.dispatchEvent(
    new KeyboardEvent(type, {
      key,
      code: key === ' ' ? 'Space' : key,
      bubbles: true,
      cancelable: true,
      repeat,
    }),
  )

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

  it('names each filter in use as a chip, with its values', () => {
    const wrapper = mountBar({ values: { role: ['admin', 'member'] } })

    expect(button(wrapper, 'Role: Admin, Member')?.attributes('aria-haspopup')).toBe('dialog')
    expect(button(wrapper, 'Remove Role filter')?.attributes('title')).toBe('Remove')
    // Every declared filter is in use: nothing left to add.
    expect(button(wrapper, 'Add filter')).toBeUndefined()
  })

  it('adds a filter from the menu, its popover only its values, focus on the first (DL-442)', async () => {
    const wrapper = mountBar()

    await addFilter(wrapper, 'Role')

    expect(popover()?.getAttribute('aria-label')).toBe('Role filter')
    expect(popover()!.querySelector('legend')!.textContent).toBe('Role')
    expect(popover()!.querySelector('input[type=radio]')).toBeNull()
    expect(popover()!.textContent).not.toContain('None')
    expect(document.activeElement).toBe(inPopover('Owner'))
    await expectNoA11yViolations(document.body)
  })

  it('opens a filter in use with focus on its first value ticked', async () => {
    const wrapper = mountBar({ values: { role: ['member', 'admin'] } })
    await flushPromises()

    await button(wrapper, 'Role: Member, Admin')!.trigger('click')
    await flushPromises()

    expect(document.activeElement).toBe(inPopover('Admin'))
  })

  it('applies each value as it is ticked: any of them', async () => {
    const wrapper = mountBar()
    await addFilter(wrapper, 'Role')

    inPopover('Admin').click()
    await wrapper.setProps({ values: { role: ['admin'] } })
    await popoverClosed()
    await openChip(wrapper, 'Role: Admin')
    inPopover('Member').click()

    expect(changes(wrapper)).toEqual([{ role: ['admin'] }, { role: ['admin', 'member'] }])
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

  describe('a choice closes the popover (S5-C0i, DL-489)', () => {
    it('choosing a value applies it, closes the popover, and focuses the chip', async () => {
      const wrapper = mountBar({ values: { role: ['admin'] } })
      await openChip(wrapper, 'Role: Admin')

      inPopover('Member').click()
      await wrapper.setProps({ values: { role: ['admin', 'member'] } })
      await popoverClosed()

      expect(changes(wrapper)).toEqual([{ role: ['admin', 'member'] }])
      const chip = button(wrapper, 'Role: Admin, Member')!
      expect(chip.attributes('aria-expanded')).toBe('false')
      expect(document.activeElement).toBe(chip.element)
    })

    it('unticking the last value focuses Add filter', async () => {
      const wrapper = mountBar({ values: { role: ['admin'] } })
      await openChip(wrapper, 'Role: Admin')

      inPopover('Admin').click()
      await wrapper.setProps({ values: {} })
      await popoverClosed()

      expect(changes(wrapper)).toEqual([{ role: [] }])
      expect(button(wrapper, 'Role')).toBeUndefined()
      expect(document.activeElement).toBe(button(wrapper, 'Add filter')!.element)
    })

    it('None closes it', async () => {
      const wrapper = mountBar({ filters: [ASSIGNEE], values: { assignee: ['me'] } })
      await openChip(wrapper, 'Assignee: Me')

      inPopover('None').click()
      await wrapper.setProps({ values: { assignee__is_null: ['true'] } })
      await popoverClosed()

      expect(document.activeElement).toBe(button(wrapper, 'Assignee: None')!.element)
    })

    it('a person added closes it', async () => {
      const wrapper = mountBar({ filters: [ASSIGNEE], values: { assignee: ['me'] } })
      await openChip(wrapper, 'Assignee: Me')
      const picker = popover()!.querySelector<HTMLInputElement>('input[role=combobox]')!

      await choosePerson(picker.id, 'bob')
      await wrapper.setProps({ values: { assignee: ['me', 'u-bob'] } })
      await popoverClosed()

      expect(document.activeElement).toBe(button(wrapper, 'Assignee: Me, Bob Baker')!.element)
    })

    // Bug: closed at once, the chip just added goes before its value is back, and focus with it.
    it('the host answers a tick later: focus is still on the chip', async () => {
      const wrapper = mountBar()
      await addFilter(wrapper, 'Role')

      inPopover('Admin').click()
      await flushPromises()
      expect(button(wrapper, 'Role')).toBeDefined()
      await wrapper.setProps({ values: { role: ['admin'] } })
      await popoverClosed()

      expect(document.activeElement).toBe(button(wrapper, 'Role: Admin')!.element)
    })

    // A native box ignores Enter, and the handler must toggle it once, not twice.
    it.each(['Enter', ' '])('the key %j ticks an unticked box, then closes it', async (key) => {
      const wrapper = mountBar({ values: { role: ['admin'] } })
      await openChip(wrapper, 'Role: Admin')
      inPopover('Member').focus()

      press(inPopover('Member'), key)
      await wrapper.setProps({ values: { role: ['admin', 'member'] } })
      await popoverClosed()

      expect(changes(wrapper)).toEqual([{ role: ['admin', 'member'] }])
      expect(document.activeElement).toBe(button(wrapper, 'Role: Admin, Member')!.element)
    })

    it('Space unticks a ticked box, then closes it', async () => {
      const wrapper = mountBar({ values: { role: ['admin', 'member'] } })
      await openChip(wrapper, 'Role: Admin, Member')
      expect(document.activeElement).toBe(inPopover('Admin'))

      press(inPopover('Admin'), ' ')
      await wrapper.setProps({ values: { role: ['member'] } })
      await popoverClosed()

      expect(changes(wrapper)).toEqual([{ role: ['member'] }])
      expect(document.activeElement).toBe(button(wrapper, 'Role: Member')!.element)
    })
  })

  // The key that chose is still down as focus lands on a button: its repeats would press it, and
  // open again what had just closed (S5-C0i's review).
  it.each(['Enter', ' '])('the key %j held down never presses the bar again', async (key) => {
    const wrapper = mountBar({ values: { role: ['admin'] } })
    await flushPromises()
    const chip = button(wrapper, 'Role: Admin')!.element as HTMLElement
    const add = button(mountBar(), 'Add filter')!.element as HTMLElement

    expect(press(chip, key, 'keydown', true)).toBe(false)
    expect(press(add, key, 'keydown', true)).toBe(false)
    // A press of its own works, and a space held in the search field still types.
    expect(press(chip, key)).toBe(true)
    expect(
      press(wrapper.get('input[type=search]').element as HTMLElement, key, 'keydown', true),
    ).toBe(true)
  })

  it('the key held down never presses List settings again on the page line it sits on', async () => {
    const line = document.body.appendChild(document.createElement('div'))
    line.id = 'line'
    mountBar({ toggle: TOGGLE, settingsTo: '#line' })
    await flushPromises()
    const settings = line.querySelector<HTMLElement>('button[aria-label="List settings"]')!

    expect(press(settings, 'Enter', 'keydown', true)).toBe(false)
    expect(press(settings, 'Enter')).toBe(true)
  })

  it('a key held down on a box chooses once', async () => {
    const wrapper = mountBar({ values: { role: ['admin'] } })
    await openChip(wrapper, 'Role: Admin')

    press(inPopover('Owner'), 'Enter')
    press(inPopover('Owner'), 'Enter', 'keydown', true)

    expect(changes(wrapper)).toEqual([{ role: ['admin', 'owner'] }])
  })

  it('puts the search, then Add filter, then the chips, then Clear and List settings (UI-TBL-10)', () => {
    const wrapper = mountBar({
      filters: [ROLE, { ...ROLE, name: 'team', label: 'Team' }],
      values: { role: ['admin'] },
      toggle: TOGGLE,
    })

    expect(
      wrapper
        .findAll('input[type=search], button')
        .map((el) => el.attributes('aria-label') ?? (el.text() || el.attributes('type'))),
    ).toEqual([
      'search',
      'Add filter',
      'Role: Admin',
      'Remove Role filter',
      'Clear',
      'List settings',
    ])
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
    const wrapper = mountBar({ values: { role: ['owner'] } })

    await button(wrapper, 'Remove Role filter')!.trigger('click')
    await wrapper.setProps({ values: {} })
    await flushPromises()

    expect(changes(wrapper)).toEqual([{ role: [] }])
    expect(wrapper.emitted('cleared')).toBeUndefined()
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

    expect(changes(wrapper)).toEqual([{ q: '', role: [] }])
    expect(wrapper.emitted('cleared')).toHaveLength(1)
    expect(wrapper.get<HTMLInputElement>('input[type=search]').element.value).toBe('')
    expect(document.activeElement).toBe(wrapper.get('input[type=search]').element)
  })

  it('shows the toggle in List settings, for those given it, and sets its parameter (S4-C15)', async () => {
    const without = mountBar()
    const wrapper = mountBar({ toggle: TOGGLE })

    expect(listSettingsButton(without).exists()).toBe(false)
    expect(listSettingsButton(wrapper).attributes('aria-haspopup')).toBe('menu')
    expect(await listSetting(wrapper)).toEqual({ label: 'Show deactivated', checked: false })
    await openListSettings(wrapper)
    await expectNoA11yViolations(wrapper)
    document.querySelector<HTMLElement>('[role=menuitemcheckbox] a')!.click()
    await flushPromises()
    expect(document.activeElement).toBe(listSettingsButton(wrapper).element)
    await wrapper.setProps({ toggle: { ...TOGGLE, checked: true } })
    expect((await listSetting(wrapper)).checked).toBe(true)
    await chooseListSetting(wrapper)

    expect(changes(wrapper)).toEqual([{ include_deactivated: 'true' }, { include_deactivated: '' }])
  })

  it('has only the search with no declared filters', () => {
    const wrapper = mountBar({ filters: [] })

    expect(button(wrapper, 'Add filter')).toBeUndefined()
    expect(wrapper.findAll('input')).toHaveLength(1)
  })

  describe('None, a person, a long list (DL-428, DL-442)', () => {
    it('lists None first only where declared, and ticking it unticks the values', async () => {
      const wrapper = mountBar({ filters: [ASSIGNEE], values: { assignee: ['me'] } })
      await flushPromises()
      await button(wrapper, 'Assignee: Me')!.trigger('click')
      await flushPromises()
      const first = popover()!.querySelector('label:has(input[type=checkbox])')!
      expect(first.textContent!.trim()).toBe('None')

      inPopover('None').click()

      expect(changes(wrapper)).toEqual([{ assignee: [], assignee__is_null: 'true' }])
    })

    it('says the values None unticked, and None a value unticked, once the popover has closed', async () => {
      const wrapper = mountBar({ filters: [ASSIGNEE], values: { assignee: ['me'] } })
      await openChip(wrapper, 'Assignee: Me')
      const said = () => wrapper.get('p[aria-live=polite]').text()
      vi.useFakeTimers()

      inPopover('None').click()
      await wrapper.setProps({ values: { assignee__is_null: ['true'] } })
      await vi.runAllTimersAsync()
      expect(popover()).toBeNull()
      expect(said()).toBe('Me unticked.')
      await button(wrapper, 'Assignee: None')!.trigger('click')
      await vi.runAllTimersAsync()
      inPopover('Me').click()
      await wrapper.setProps({ values: { assignee: ['me'] } })
      await vi.runAllTimersAsync()

      expect(popover()).toBeNull()
      expect(said()).toBe('None unticked.')
    })

    // S5-C0i: a choice closes the popover itself, so closing keeps what the choice said.
    it('still says what a tick unticked when Esc closes the popover first', async () => {
      const wrapper = mountBar({ filters: [ASSIGNEE], values: { assignee: ['me'] } })
      await openChip(wrapper, 'Assignee: Me')
      vi.useFakeTimers()

      inPopover('None').click()
      press(document.activeElement as HTMLElement, 'Escape')
      await vi.runAllTimersAsync()

      expect(popover()).toBeNull()
      expect(wrapper.get('p[aria-live=polite]').text()).toBe('Me unticked.')
    })

    it('says nothing when a tick unticks nothing else', async () => {
      const wrapper = mountBar({ filters: [ASSIGNEE] })
      await addFilter(wrapper, 'Assignee')
      vi.useFakeTimers()

      inPopover('None').click()
      await vi.runAllTimersAsync()

      expect(wrapper.get('p[aria-live=polite]').text()).toBe('')
    })

    it('sets None apart from the values with a divider, and lists None alone with no values (DL-443)', async () => {
      const wrapper = mountBar({
        filters: [ASSIGNEE, { name: 'tasks', label: 'Tasks', options: [], empty: true }],
        values: { assignee: ['me'], tasks__is_null: ['true'] },
      })
      await flushPromises()
      await button(wrapper, 'Assignee: Me')!.trigger('click')
      await flushPromises()
      expect(inPopover('None').closest('label')!.className).toContain('border-b')

      await button(wrapper, 'Tasks: None')!.trigger('click')
      await flushPromises()

      const boxes = [...popover()!.querySelectorAll('label:has(input[type=checkbox])')]
      expect(boxes.map((l) => l.textContent!.trim())).toEqual(['None'])
      expect(boxes[0]!.className).not.toContain('border-b')
    })

    it('names a None chip, and a value ticked next unticks None', async () => {
      const wrapper = mountBar({ filters: [ASSIGNEE], values: { assignee__is_null: ['true'] } })
      await flushPromises()
      await button(wrapper, 'Assignee: None')!.trigger('click')
      await flushPromises()
      expect(inPopover('None').checked).toBe(true)
      expect(document.activeElement).toBe(inPopover('None'))

      inPopover('Me').click()

      expect(changes(wrapper)).toEqual([{ assignee: ['me'], assignee__is_null: '' }])
    })

    it('unticks None alone, leaving no filter', async () => {
      const wrapper = mountBar({ filters: [ASSIGNEE], values: { assignee__is_null: ['true'] } })
      await flushPromises()
      await button(wrapper, 'Assignee: None')!.trigger('click')
      await flushPromises()

      inPopover('None').click()

      expect(changes(wrapper)).toEqual([{ assignee: [], assignee__is_null: '' }])
    })

    it('removes and clears None with the rest', async () => {
      const values = { assignee__is_null: ['true'] }
      const removed = mountBar({ filters: [ASSIGNEE], values })
      const cleared = mountBar({ filters: [ASSIGNEE], values })

      await button(removed, 'Remove Assignee filter')!.trigger('click')
      await button(cleared, 'Clear')!.trigger('click')

      const none = { assignee: [], assignee__is_null: '' }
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

      expect(changes(wrapper)).toEqual([{ assignee: ['me', 'u-bob'], assignee__is_null: '' }])
      await popoverClosed()
      await openChip(wrapper, 'Assignee: Me, Bob Baker')
      expect(inPopover('Bob Baker').checked).toBe(true)
      await expectNoA11yViolations(document.body)
    })

    // UI-FRM-14 (S3-C33 review). Bug: the picker's Esc fix stopped the key, so Esc in "Add a
    // person", its list closed, no longer closed the popover.
    it('closes on Esc in its person picker once the list is closed, focus back on the chip', async () => {
      const wrapper = mountBar({ filters: [ASSIGNEE], values: { assignee: ['me'] } })
      await flushPromises()
      await button(wrapper, 'Assignee: Me')!.trigger('click')
      await flushPromises()
      const picker = popover()!.querySelector<HTMLInputElement>('input[role=combobox]')!
      const esc = () =>
        picker.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }),
        )
      picker.focus()
      await flushPromises()
      // The list opens on focus; the first Esc closes it, the popover staying.
      esc()
      await vi.waitFor(() => expect(picker.getAttribute('aria-expanded')).toBe('false'))
      expect(popover()).not.toBeNull()

      esc()
      await vi.waitFor(() => expect(popover()).toBeNull())
      expect(document.activeElement).toBe(button(wrapper, 'Assignee: Me')!.element)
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

    it(`finds among more than ${FIND_AT} options, listing the chosen and the first ${FIND_SHOWN} matches`, async () => {
      const wrapper = mountBar({ filters: [REQUIREMENT], values: { requirement: ['r30'] } })
      await flushPromises()
      await button(wrapper, 'Requirement: RQ-30 Ledger')!.trigger('click')
      await flushPromises()
      const boxes = () =>
        [...popover()!.querySelectorAll('label:has(input[type=checkbox])')].map((l) =>
          l.textContent!.trim(),
        )
      expect(boxes()).toHaveLength(2 + FIND_SHOWN)
      expect(boxes().slice(0, 2)).toEqual(['None', 'RQ-30 Ledger'])
      expect(popover()!.textContent).toContain(`${FIND_AT - 1} more: type to find them.`)

      const find = popover()!.querySelector<HTMLInputElement>('input[type=search]')!
      expect(document.querySelector(`label[for="${find.id}"]`)!.textContent).toBe(
        'Find requirement',
      )
      find.value = 'VENDOR'
      find.dispatchEvent(new Event('input'))
      await flushPromises()

      expect(boxes()).toEqual(['None', 'RQ-30 Ledger', 'RQ-25 Vendor master'])
      expect(popover()!.textContent).not.toContain('more: type')
      find.value = 'payroll'
      find.dispatchEvent(new Event('input'))
      await flushPromises()
      expect(boxes()).toEqual(['None', 'RQ-30 Ledger'])
      expect(popover()!.textContent).toContain('No requirement matches.')
      await expectNoA11yViolations(document.body)
    })
  })

  describe('no search (DL-441)', () => {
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

      expect(changes(wrapper)).toEqual([{ q: '', role: [] }])
      expect(document.activeElement).toBe(button(wrapper, 'Add filter')!.element)
    })
  })

  // The days are counted in UTC whatever the browser's zone: run east and west of it (traps.md).
  describe.each(['Asia/Tokyo', 'America/Los_Angeles'])('a date filter (DL-446), in %s', (zone) => {
    let was: string | undefined
    beforeAll(() => {
      was = process.env.TZ
      process.env.TZ = zone
    })
    afterAll(() => {
      process.env.TZ = was
    })
    // PrimeVue's DatePicker asks `matchMedia` as it mounts; jsdom has none.
    beforeEach(() => stubWidth(false))

    const day = (id: 'from' | 'to') =>
      document.querySelector<HTMLInputElement>(`[role=dialog] input[id$="-${id}"]`)!
    async function type(id: 'from' | 'to', value: string) {
      const input = day(id)
      input.value = value
      input.dispatchEvent(new Event('input'))
      input.dispatchEvent(new Event('blur'))
      await flushPromises()
    }

    it.each([
      [
        { changed_at__gt: ['2026-11-30'], changed_at__lt: ['2026-12-08'] },
        'Date: Dec 1, 2026 – Dec 7, 2026',
      ],
      [{ changed_at__gt: ['2026-11-30'] }, 'Date: from Dec 1, 2026'],
      [{ changed_at__lt: ['2026-12-08'] }, 'Date: until Dec 7, 2026'],
      [{ changed_at__gt: ['2025-12-31'] }, 'Date: from Jan 1, 2026'],
    ])('names the inclusive range from the exclusive bounds: %j', (values, chip) => {
      const wrapper = mountBar({ filters: [DATE], values })

      expect(button(wrapper, chip)).toBeDefined()
    })

    it('adds a date filter: From and To, focus on From, the days said to be UTC', async () => {
      const wrapper = mountBar({ filters: [DATE] })

      await addFilter(wrapper, 'Date')

      expect(document.activeElement).toBe(day('from'))
      expect(popover()!.textContent).toContain('The first day, YYYY-MM-DD, in UTC.')
      expect(popover()!.textContent).toContain('The last day, YYYY-MM-DD, in UTC.')
      expect(
        [...popover()!.querySelectorAll('button[aria-label]')].map((b) =>
          b.getAttribute('aria-label'),
        ),
      ).toEqual(['Choose the first day', 'Choose the last day'])
      await expectNoA11yViolations(document.body)
    })

    it('sends From as the day before and To as the day after, across a month and a year', async () => {
      const wrapper = mountBar({ filters: [DATE] })
      await addFilter(wrapper, 'Date')

      await type('from', '2026-01-01')
      await type('to', '2026-02-28')

      expect(changes(wrapper)).toEqual([
        { changed_at__gt: '2025-12-31' },
        { changed_at__lt: '2026-03-01' },
      ])
    })

    it("a date doesn't close the popover: From and To are two fields (S5-C0i)", async () => {
      const wrapper = mountBar({ filters: [DATE] })
      await addFilter(wrapper, 'Date')

      await type('from', '2026-12-01')
      await wrapper.setProps({ values: { changed_at__gt: ['2026-11-30'] } })
      // Past a popover's close, were there one.
      await new Promise((resolve) => setTimeout(resolve, 50))

      expect(popover()?.getAttribute('aria-label')).toBe('Date filter')
      expect(button(wrapper, 'Date: from Dec 1, 2026')!.attributes('aria-expanded')).toBe('true')
    })

    it('opens with the range in use, and clears a bound emptied', async () => {
      const wrapper = mountBar({
        filters: [DATE],
        values: { changed_at__gt: ['2026-11-30'], changed_at__lt: ['2026-12-08'] },
      })
      await flushPromises()
      await button(wrapper, 'Date: Dec 1, 2026 – Dec 7, 2026')!.trigger('click')
      await flushPromises()
      expect(day('from').value).toBe('2026-12-01')
      expect(day('to').value).toBe('2026-12-07')

      await type('to', '')

      expect(changes(wrapper)).toEqual([{ changed_at__lt: '' }])
    })

    it('keeps a day that is not one at its field, with why, and sends nothing', async () => {
      const wrapper = mountBar({ filters: [DATE] })
      await addFilter(wrapper, 'Date')

      await type('from', '2026-02-30')

      expect(changes(wrapper)).toEqual([])
      expect(day('from').value).toBe('2026-02-30')
      expect(day('from').getAttribute('aria-invalid')).toBe('true')
      expect(popover()!.textContent).toContain('Enter a date as YYYY-MM-DD, or pick it.')
      // Said too: the field's error shows on blur, once focus has moved on.
      const said = () => wrapper.get('p[aria-live=polite]').text()
      await vi.waitFor(() => expect(said()).toBe('Enter a date as YYYY-MM-DD, or pick it.'))
    })

    it('says a day refused as Esc closes the popover, before the field took it (TD-147)', async () => {
      const wrapper = mountBar({ filters: [DATE] })
      await addFilter(wrapper, 'Date')
      const input = day('to')
      input.value = '2026-13-45'
      input.dispatchEvent(new Event('input', { bubbles: true }))

      input.focus()
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }),
      )
      await vi.waitFor(() => expect(popover()).toBeNull())
      expect(changes(wrapper)).toEqual([])
      const said = () => wrapper.get('p[aria-live=polite]').text()
      await vi.waitFor(() =>
        expect(said()).toBe('Date filter unchanged: enter a date as YYYY-MM-DD.'),
      )
    })

    it('says nothing on Esc after a day the field took', async () => {
      const wrapper = mountBar({ filters: [DATE] })
      await addFilter(wrapper, 'Date')
      await type('to', '2026-12-07')

      day('to').focus()
      day('to').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }),
      )
      await vi.waitFor(() => expect(popover()).toBeNull())
      await new Promise((resolve) => setTimeout(resolve, 300))

      expect(wrapper.get('p[aria-live=polite]').text()).toBe('')
    })

    it('says a range that ends before it starts at its field, and sends both ends once mended', async () => {
      const wrapper = mountBar({ filters: [DATE] })
      await addFilter(wrapper, 'Date')

      await type('from', '2026-12-08')
      await type('to', '2026-12-01')

      expect(changes(wrapper)).toEqual([{ changed_at__gt: '2026-12-07' }])
      expect(day('to').getAttribute('aria-invalid')).toBe('true')
      expect(popover()!.textContent).toContain('The last day is before the first.')
      const said = () => wrapper.get('p[aria-live=polite]').text()
      await vi.waitFor(() => expect(said()).toBe('The last day is before the first.'))

      await type('from', '2026-11-30')

      expect(changes(wrapper)).toEqual([
        { changed_at__gt: '2026-12-07' },
        { changed_at__lt: '2026-12-02', changed_at__gt: '2026-11-29' },
      ])
      expect(day('to').getAttribute('aria-invalid')).toBeNull()
      expect(day('to').value).toBe('2026-12-01')
    })

    it('removes and clears both bounds', async () => {
      const values = { changed_at__gt: ['2026-11-30'], changed_at__lt: ['2026-12-08'] }
      const wrapper = mountBar({ filters: [DATE], values })

      await button(wrapper, 'Remove Date filter')!.trigger('click')

      expect(changes(wrapper)).toEqual([{ changed_at__gt: '', changed_at__lt: '' }])
    })
  })

  it('names None as the filter says ("System" for the changes no person made)', async () => {
    const SYSTEM = { ...ASSIGNEE, name: 'actor', label: 'Person', emptyLabel: 'System' }
    const wrapper = mountBar({ filters: [SYSTEM], values: { actor__is_null: ['true'] } })
    await flushPromises()

    await button(wrapper, 'Person: System')!.trigger('click')
    await flushPromises()

    expect(inPopover('System').checked).toBe(true)
  })
})

describe('FilterBar: the sort (S4-C15)', () => {
  const SORT = { fields: TASK_SORTS.slice(0, 2), value: '' }

  it('lists Sort by after the filters, choosing one in its first direction', async () => {
    const wrapper = mountBar({ sort: SORT })
    await flushPromises()
    await button(wrapper, 'Add filter')!.trigger('click')
    await flushPromises()

    expect(menuItems().map((li) => li.textContent!.trim())).toEqual([
      'Role',
      'Priority',
      'Due date',
    ])
    expect(menuItems().map((li) => li.getAttribute('aria-label'))).toEqual([
      'Role',
      'Sort by Priority',
      'Sort by Due date',
    ])
    menuItems()[2]!.querySelector<HTMLElement>('[data-pc-section=itemcontent]')!.click()
    await flushPromises()

    expect(changes(wrapper)).toEqual([{ sort: 'due_date' }])
    // A click closes the menu without putting focus back (a key does): Add filter has it.
    expect(document.activeElement).toBe(button(wrapper, 'Add filter')!.element)
  })

  it('lists the sort in use as current, aria-disabled, doing nothing (DL-395)', async () => {
    const wrapper = mountBar({ sort: { ...SORT, value: '-priority' } })
    await flushPromises()
    await button(wrapper, 'Add filter')!.trigger('click')
    await flushPromises()

    const current = menuItems()[1]!
    expect(current.textContent!.trim()).toBe('Priority (current)')
    expect(current.getAttribute('aria-label')).toBe('Sort by Priority (current)')
    expect(current.getAttribute('aria-disabled')).toBe('true')
    expect(menuItems()[2]!.getAttribute('aria-disabled')).toBeNull()
    current.querySelector<HTMLElement>('[data-pc-section=itemcontent]')!.click()
    await flushPromises()

    expect(changes(wrapper)).toEqual([])
    expect(document.activeElement).toBe(button(wrapper, 'Add filter')!.element)
    await expectNoA11yViolations(wrapper)
  })

  it('shows the sort in use as a chip whose popover picks the field and the direction', async () => {
    const wrapper = mountBar({ sort: { ...SORT, value: '-priority' } })
    await flushPromises()

    const chip = button(wrapper, 'Sort: Priority, lowest first')!
    await chip.trigger('click')
    await flushPromises()

    expect(popover()!.getAttribute('aria-label')).toBe('Sort')
    expect(document.activeElement).toBe(inPopover('Priority'))
    expect(inPopover('Lowest first').checked).toBe(true)
    await expectNoA11yViolations(wrapper)
    inPopover('Highest first').click()
    await wrapper.setProps({ sort: { ...SORT, value: 'priority' } })
    // Two choices take two openings (S5-C0i).
    await popoverClosed()
    expect(document.activeElement).toBe(button(wrapper, 'Sort: Priority, highest first')!.element)
    await openChip(wrapper, 'Sort: Priority, highest first')
    inPopover('Due date').click()
    await wrapper.setProps({ sort: { ...SORT, value: 'due_date' } })
    await popoverClosed()

    expect(changes(wrapper)).toEqual([{ sort: 'priority' }, { sort: 'due_date' }])
    expect(document.activeElement).toBe(button(wrapper, 'Sort: Due date, earliest first')!.element)
  })

  it("an arrow key on a sort doesn't close the popover, Enter does (S5-C0i)", async () => {
    const wrapper = mountBar({ sort: { ...SORT, value: 'priority' } })
    await openChip(wrapper, 'Sort: Priority, highest first')

    // As the browser does it: the key goes down, the next radio is chosen and focused, it comes up.
    press(inPopover('Priority'), 'ArrowDown')
    inPopover('Due date').focus()
    inPopover('Due date').click()
    await wrapper.setProps({ sort: { ...SORT, value: 'due_date' } })
    press(inPopover('Due date'), 'ArrowDown', 'keyup')
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(changes(wrapper)).toEqual([{ sort: 'due_date' }])
    expect(popover()).not.toBeNull()
    expect(document.activeElement).toBe(inPopover('Due date'))

    // Already chosen, so Enter sends nothing more: it only closes.
    press(inPopover('Due date'), 'Enter')
    await popoverClosed()

    expect(changes(wrapper)).toEqual([{ sort: 'due_date' }])
    expect(document.activeElement).toBe(button(wrapper, 'Sort: Due date, earliest first')!.element)
  })

  it('a click on a sort closes the popover after the arrow keys moved through them', async () => {
    const wrapper = mountBar({ sort: { ...SORT, value: 'priority' } })
    await openChip(wrapper, 'Sort: Priority, highest first')
    press(inPopover('Priority'), 'ArrowDown')
    inPopover('Due date').click()
    press(inPopover('Due date'), 'ArrowDown', 'keyup')
    await wrapper.setProps({ sort: { ...SORT, value: 'due_date' } })

    inPopover('Priority').click()
    await wrapper.setProps({ sort: { ...SORT, value: 'priority' } })
    await popoverClosed()

    expect(changes(wrapper)).toEqual([{ sort: 'due_date' }, { sort: 'priority' }])
  })

  it.each(['Enter', ' '])(
    'the key %j chooses a sort not chosen yet, then closes it',
    async (key) => {
      const wrapper = mountBar({ sort: { ...SORT, value: 'priority' } })
      await openChip(wrapper, 'Sort: Priority, highest first')
      inPopover('Lowest first').focus()

      press(inPopover('Lowest first'), key)
      await wrapper.setProps({ sort: { ...SORT, value: '-priority' } })
      await popoverClosed()

      expect(changes(wrapper)).toEqual([{ sort: '-priority' }])
      expect(document.activeElement).toBe(button(wrapper, 'Sort: Priority, lowest first')!.element)
    },
  )

  it('goes back to Manual from the chip, focus moving to Add filter', async () => {
    const wrapper = mountBar({ sort: { ...SORT, value: 'priority' } })

    await button(wrapper, 'Remove sort')!.trigger('click')

    expect(changes(wrapper)).toEqual([{ sort: '' }])
    expect(document.activeElement).toBe(button(wrapper, 'Add filter')!.element)
  })

  it('offers Clear for a sort alone, and Clear resets it (the owner, S4-C15)', async () => {
    expect(button(mountBar({ sort: SORT }), 'Clear')).toBeUndefined()
    const wrapper = mountBar({ sort: { ...SORT, value: 'priority' } })

    await button(wrapper, 'Clear')!.trigger('click')

    expect(changes(wrapper)).toEqual([{ q: '', sort: '', role: [] }])
  })

  it("has no chip for a value the list doesn't sort by", () => {
    const wrapper = mountBar({ sort: { ...SORT, value: 'rank' } })

    expect(wrapper.text()).not.toContain('Sort:')
    expect(button(wrapper, 'Clear')).toBeUndefined()
  })
})

describe("FilterBar: Add filter's groups (S5-C0i)", () => {
  // The menu as drawn: a heading, an item, or a divider ('—') a line.
  const lines = () =>
    [...document.querySelectorAll('[role=menu] > li')].map((li) =>
      li.getAttribute('role') === 'separator' ? '—' : li.textContent!.trim(),
    )
  const headings = () =>
    [...document.querySelectorAll('[role=menu] [data-pc-section=submenulabel]')].map((li) =>
      li.textContent!.trim(),
    )

  it('the groups have headings and dividers', async () => {
    vi.spyOn(client, 'GET').mockResolvedValue(ok(listPage([])) as never)
    const wrapper = mount(FilterBar, {
      props: {
        filters: [ROLE],
        values: {},
        sort: { fields: TASK_SORTS.slice(0, 2), value: '' },
        saved: { projectId: 'p-pmt', list: 'tasks' },
      },
      global: { plugins: [PrimeVue, await testRouter()], stubs: { transition: false } },
      attachTo: document.body,
    })
    await flushPromises()
    await wrapper.get('button[aria-haspopup=menu]').trigger('click')
    await flushPromises()

    expect(headings()).toEqual(['Filters', 'Sort by', 'Saved filters'])
    expect(lines()).toEqual([
      'Filters',
      'Role',
      '—',
      'Sort by',
      'Priority',
      'Due date',
      '—',
      'Saved filters',
      'No saved filters for this list yet',
      '—',
      'Save current filters… (nothing set to save yet)',
      'Manage saved filters',
    ])
    await expectNoA11yViolations(document.body)
  })

  it('one group has no heading', async () => {
    const wrapper = mountBar()
    await flushPromises()
    await button(wrapper, 'Add filter')!.trigger('click')
    await flushPromises()

    expect(headings()).toEqual([])
    expect(lines()).toEqual(['Role'])
  })
})
