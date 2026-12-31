import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { expectNoA11yViolations } from '@/test/a11y'
import { stubResizeObserver } from '@/test/overlay'

import ItemActionsMenu from './ItemActionsMenu.vue'

const STATUSES = {
  status: 'draft',
  options: [
    { value: 'draft', label: 'Draft' },
    { value: 'done', label: 'Done' },
  ],
  note: 'Approved is set by an approval.',
}

function mountMenu(props: InstanceType<typeof ItemActionsMenu>['$props'] = {}) {
  return mount(ItemActionsMenu, {
    props,
    global: { plugins: [PrimeVue], stubs: { transition: false } },
    attachTo: document.body,
  })
}
async function open(wrapper: ReturnType<typeof mountMenu>) {
  await flushPromises()
  await wrapper.get('button').trigger('click')
  await flushPromises()
}
const menu = () => document.querySelector<HTMLElement>('[role=menu]')
const items = () => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')]
const labels = () => items().map((li) => li.textContent!.trim())
const content = (li: HTMLElement) => li.querySelector<HTMLElement>('[data-pc-section=itemcontent]')!
const tooltip = () => document.querySelector('[role=tooltip]:not([hidden])')
// jsdom only guesses at `:focus-visible` from the events before it: here, the keyboard's.
const focusByKeyboard = (element: HTMLElement) => {
  vi.spyOn(element, 'matches').mockImplementation((selector) => selector === ':focus-visible')
  element.focus()
}
const separators = () => document.querySelectorAll('[role=separator]').length

beforeEach(stubResizeObserver)
afterEach(() => {
  document.body.innerHTML = ''
})
enableAutoUnmount(afterEach)

describe('ItemActionsMenu', () => {
  // TD-107, R0e.3. Bugs: the name shown on hover only (`title`), so a sighted keyboard user sees a
  // bare icon; a native `title` left, a second tooltip beside ours.
  it('shows its name as a tooltip on keyboard focus too', async () => {
    const wrapper = mountMenu({ onEdit: vi.fn() })
    await flushPromises()

    const button = wrapper.get('button')
    focusByKeyboard(button.element)

    expect(tooltip()?.textContent).toBe('Actions')
    expect(button.attributes('title')).toBeUndefined()
    button.element.blur()
    expect(tooltip()).toBeNull()
  })

  it('lists Edit, the statuses and the other actions in one Actions menu, in groups (R16.8)', async () => {
    const wrapper = mountMenu({
      onEdit: vi.fn(),
      statuses: STATUSES,
      more: [{ label: 'Change restriction…', run: vi.fn() }],
    })

    const button = wrapper.get('button')
    expect(button.attributes('aria-label')).toBe('Actions')
    expect(button.attributes('aria-haspopup')).toBe('menu')
    await open(wrapper)
    expect(button.attributes('aria-expanded')).toBe('true')
    expect(menu()!.getAttribute('aria-label')).toBe('Actions')
    expect(labels()).toEqual([
      'Edit',
      'Draft (current)',
      'Done',
      'Approved is set by an approval.',
      'Change restriction…',
    ])
    expect(separators()).toBe(2)
    await expectNoA11yViolations(document.body)
  })

  it('marks the current status and the note as no choice, the note in the muted text (UI-TOK-10)', async () => {
    const wrapper = mountMenu({ statuses: STATUSES })
    await open(wrapper)

    const [current, done, note] = items()
    expect(current!.getAttribute('aria-disabled')).toBe('true')
    expect(done!.hasAttribute('aria-disabled')).toBe(false)
    expect(note!.getAttribute('aria-disabled')).toBe('true')
    expect(content(note!).className).toContain('text-text-muted')
    expect(current!.querySelector('svg')!.getAttribute('class')).not.toContain('invisible')
    expect(done!.querySelector('svg')!.getAttribute('class')).toContain('invisible')
  })

  it('emits the status chosen, focus back on its button, and nothing for the current one or the note', async () => {
    const wrapper = mountMenu({ statuses: STATUSES })
    await open(wrapper)

    content(items()[1]!).click()
    await flushPromises()
    expect(wrapper.emitted('change')).toEqual([['done']])
    expect(document.activeElement).toBe(wrapper.get('button').element)

    await open(wrapper)
    content(items()[0]!).click()
    content(items()[2]!).click()
    await flushPromises()
    expect(wrapper.emitted('change')).toEqual([['done']])
  })

  it('runs Edit and an action chosen, focus back on its button first', async () => {
    let focusedWhenRun: Element | null = null
    const onEdit = vi.fn(() => (focusedWhenRun = document.activeElement))
    const run = vi.fn()
    const wrapper = mountMenu({ onEdit, more: [{ label: 'Delete…', run, danger: true }] })
    await open(wrapper)

    content(items()[0]!).click()
    await flushPromises()
    expect(onEdit).toHaveBeenCalledOnce()
    expect(focusedWhenRun).toBe(wrapper.get('button').element)

    await open(wrapper)
    content(items()[1]!).click()
    await flushPromises()
    expect(run).toHaveBeenCalledOnce()
  })

  it("keeps ⋯'s looks: a danger action after a separator, a blocked one with its reason doing nothing", async () => {
    const up = vi.fn()
    const wrapper = mountMenu({
      more: [
        { label: 'Move up', run: up, blockedReason: 'already first' },
        { label: 'Delete…', run: vi.fn(), danger: true },
      ],
    })
    await open(wrapper)

    const [blocked, danger] = items()
    expect(labels()).toEqual(['Move up (already first)', 'Delete…'])
    expect(separators()).toBe(1)
    expect(blocked!.getAttribute('aria-disabled')).toBe('true')
    expect(content(blocked!).className).toContain('text-disabled-text')
    expect(content(danger!).className).toContain('text-danger')
    content(blocked!).click()
    await flushPromises()
    expect(up).not.toHaveBeenCalled()
    await expectNoA11yViolations(document.body)
  })

  it('lists only the groups given, with no separator for one', async () => {
    const wrapper = mountMenu({ more: [{ label: 'Change restriction…', run: vi.fn() }] })
    await open(wrapper)

    expect(labels()).toEqual(['Change restriction…'])
    expect(separators()).toBe(0)
  })

  it('is not there at all with nothing to offer: hidden, not disabled', () => {
    const wrapper = mountMenu({ more: [] })

    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('shows a pending change on its button, which opens nothing meanwhile (UI-FRM-8)', async () => {
    const wrapper = mountMenu({ statuses: STATUSES, pending: true })

    await open(wrapper)

    expect(wrapper.get('button').attributes('aria-disabled')).toBe('true')
    expect(wrapper.get('button svg').classes()).toContain('animate-spin')
    expect(menu()).toBeNull()
  })

  it('closes on Esc alone: the key is cancelled at its layer, so a panel around it stays', async () => {
    const wrapper = mountMenu({ onEdit: vi.fn() })
    await open(wrapper)
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })

    menu()!.dispatchEvent(esc)

    expect(esc.defaultPrevented).toBe(true)
  })

  it('focuses its button when asked', async () => {
    const wrapper = mountMenu({ onEdit: vi.fn() })

    ;(wrapper.vm as unknown as { focus: () => void }).focus()

    expect(document.activeElement).toBe(wrapper.get('button').element)
  })
})
