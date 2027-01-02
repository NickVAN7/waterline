import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { expectNoA11yViolations } from '@/test/a11y'
import { stubResizeObserver } from '@/test/overlay'
import { testRouter } from '@/test/router'

import MoreActionsMenu, { type MoreAction } from './MoreActionsMenu.vue'

function mountMenu(actions: MoreAction[]) {
  return mount(MoreActionsMenu, {
    props: { name: 'ERP-RQ-7', actions },
    global: { plugins: [PrimeVue], stubs: { transition: false } },
    attachTo: document.body,
  })
}
async function open(wrapper: ReturnType<typeof mountMenu>) {
  await flushPromises()
  await wrapper.get('button').trigger('click')
  await flushPromises()
}
const menu = () => document.querySelector<HTMLElement>('[role=menu]')!
const items = () => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')]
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

describe('MoreActionsMenu', () => {
  // TD-107, R0e.3. Bugs: the name shown on hover only (`title`), so a sighted keyboard user sees a
  // bare icon; a native `title` left, a second tooltip beside ours.
  it('shows its name as a tooltip on keyboard focus too', async () => {
    const wrapper = mountMenu([{ label: 'Change restriction…', run: vi.fn() }])
    await flushPromises()

    const button = wrapper.get('button')
    focusByKeyboard(button.element)

    expect(tooltip()?.textContent).toBe('More actions')
    expect(button.attributes('title')).toBeUndefined()
  })

  it('is one icon button named with the item (DL-325)', async () => {
    const wrapper = mountMenu([{ label: 'Change restriction…', run: vi.fn() }])

    const button = wrapper.get('button')
    expect(button.attributes('aria-label')).toBe('More actions for ERP-RQ-7')
    expect(button.attributes('aria-haspopup')).toBe('menu')
    await open(wrapper)
    expect(button.attributes('aria-expanded')).toBe('true')
    expect(menu().getAttribute('aria-label')).toBe('More actions for ERP-RQ-7')
    expect(items().map((li) => li.textContent!.trim())).toEqual(['Change restriction…'])
    await expectNoA11yViolations(document.body)
  })

  it('is not there at all with no actions: hidden, not disabled', () => {
    const wrapper = mountMenu([])

    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('puts a danger action after a separator, in the danger color', async () => {
    const wrapper = mountMenu([
      { label: 'Change restriction…', run: vi.fn() },
      { label: 'Delete…', run: vi.fn(), danger: true },
    ])

    await open(wrapper)

    expect(items().map((li) => li.textContent!.trim())).toEqual(['Change restriction…', 'Delete…'])
    expect(separators()).toBe(1)
    const content = (li: HTMLElement) => li.querySelector('[data-pc-section=itemcontent]')!
    expect(content(items()[1]!).className).toContain('text-danger')
    expect(content(items()[0]!).className).not.toContain('text-danger')
    await expectNoA11yViolations(document.body)
  })

  it('has no separator when the danger action is the only one', async () => {
    const wrapper = mountMenu([{ label: 'Delete…', run: vi.fn(), danger: true }])

    await open(wrapper)

    expect(separators()).toBe(0)
  })

  it('runs the action chosen, focus back on its button first', async () => {
    let focusedWhenRun: Element | null = null
    const run = vi.fn(() => (focusedWhenRun = document.activeElement))
    const wrapper = mountMenu([{ label: 'Delete…', run, danger: true }])
    await open(wrapper)

    items()[0]!.querySelector<HTMLElement>('[data-pc-section=itemcontent]')!.click()
    await flushPromises()

    expect(run).toHaveBeenCalledOnce()
    expect(focusedWhenRun).toBe(wrapper.get('button').element)
  })

  it('keeps a blocked action listed and focusable with its reason, doing nothing (UI-TOK-10)', async () => {
    const up = vi.fn()
    const wrapper = mountMenu([
      { label: 'Move up', run: up, blockedReason: 'already first' },
      { label: 'Move down', run: vi.fn() },
    ])
    await open(wrapper)

    const [blocked, free] = items()
    expect(blocked!.textContent!.trim()).toBe('Move up (already first)')
    expect(blocked!.getAttribute('aria-disabled')).toBe('true')
    expect(free!.hasAttribute('aria-disabled')).toBe(false)
    const content = blocked!.querySelector<HTMLElement>('[data-pc-section=itemcontent]')!
    expect(content.className).toContain('text-disabled-text')
    content.click()
    await flushPromises()
    expect(up).not.toHaveBeenCalled()
    await expectNoA11yViolations(document.body)
  })

  // In a right-aligned actions cell (Timeline, Workstreams) the items inherited `text-right`, and
  // a longer blocked label started left of the others (R19.2; the browser check is the Timeline's e2e).
  it("aligns its items' labels left whatever the cell around it does (R19.2)", async () => {
    const wrapper = mountMenu([
      { label: 'Move up', run: vi.fn() },
      { label: 'Move down', run: vi.fn(), blockedReason: 'already last' },
    ])
    await open(wrapper)

    expect(menu().closest('.fixed')!.className).toContain('text-left')
  })

  it('closes on Esc alone: the key is cancelled at its layer, so a panel around it stays', async () => {
    const wrapper = mountMenu([{ label: 'Delete…', run: vi.fn(), danger: true }])
    await open(wrapper)
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })

    menu().dispatchEvent(esc)

    expect(esc.defaultPrevented).toBe(true)
  })

  // A people table's row (Roster, Users): what `RowActions` was, before the two were one (S5-C0b).
  describe('on a row (`row`)', () => {
    async function mountRow(actions: MoreAction[]) {
      const router = await testRouter('/')
      const wrapper = mount(MoreActionsMenu, {
        props: { name: 'Jane Doe', actions, row: true },
        global: { plugins: [router, PrimeVue], stubs: { transition: false } },
        attachTo: document.body,
      })
      await flushPromises()
      return { wrapper, router }
    }

    // TD-107, R0e.3. Bugs: the name shown on hover only (`title`), so a sighted keyboard user sees a
    // bare icon; a native `title` left, a second tooltip beside ours.
    it('shows its name as a tooltip on keyboard focus too', async () => {
      const { wrapper } = await mountRow([{ label: 'Change role', run: vi.fn() }])
      await flushPromises()

      const button = wrapper.get('button')
      focusByKeyboard(button.element)

      expect(tooltip()?.textContent).toBe('Actions')
      expect(button.attributes('title')).toBeUndefined()
    })

    it("is one menu button named with the row's identity (UI-TBL-4)", async () => {
      const { wrapper } = await mountRow([{ label: 'Change role', run: vi.fn() }])

      const button = wrapper.get('button')
      expect(button.attributes('aria-label')).toBe('Actions for Jane Doe')
      expect(button.attributes('aria-haspopup')).toBe('menu')
      await open(wrapper)
      expect(button.attributes('aria-expanded')).toBe('true')
      expect(items().map((li) => li.textContent?.trim())).toEqual(['Change role'])
      await expectNoA11yViolations(document.body)
    })

    // R0b.1. Bug: the merge giving Roster and Users the other menu's size or border.
    it('keeps its small size and borderless look', async () => {
      const { wrapper } = await mountRow([{ label: 'Change role', run: vi.fn() }])

      const button = wrapper.get('button')
      expect(button.classes()).toContain('size-(--control-height-sm)')
      expect(button.classes()).not.toContain('border')
    })

    it('runs the chosen action', async () => {
      const run = vi.fn()
      const { wrapper } = await mountRow([{ label: 'Deactivate', run }])
      await open(wrapper)

      items()[0]!.querySelector<HTMLElement>('[data-pc-section=itemcontent]')!.click()
      await flushPromises()

      expect(run).toHaveBeenCalledOnce()
    })

    it('puts focus back on its button before the action runs, for a dialog to return it to', async () => {
      let focused: Element | null = null
      const { wrapper } = await mountRow([
        { label: 'Change role', run: () => (focused = document.activeElement) },
      ])
      await open(wrapper)

      items()[0]!.querySelector<HTMLElement>('[data-pc-section=itemcontent]')!.click()
      await flushPromises()

      expect(focused).toBe(wrapper.get('button').element)
    })

    it('makes a page to go to a link (UI-FRM-15)', async () => {
      const { wrapper, router } = await mountRow([
        { label: 'Access review', to: { name: 'user-access', params: { userId: 'u1' } } },
      ])
      await open(wrapper)

      const link = items()[0]!.querySelector('a')!
      expect(link.getAttribute('href')).toBe('/workspace/users/u1/access')
      link.click()
      await flushPromises()
      expect(router.currentRoute.value.name).toBe('user-access')
    })

    it('renders nothing for a row with no actions', async () => {
      const { wrapper } = await mountRow([])

      expect(wrapper.find('button').exists()).toBe(false)
    })
  })
})
