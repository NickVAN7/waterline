import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { vTip } from './tip'

// Two icon buttons with a tooltip, a plain one, and one whose tooltip has no text, in a parent that
// listens for keys as the side panel does. Hover opens after 300 ms and closes 100 ms after the pointer has left (S5-C0e).
function mountButtons(props: { text?: string; blocked?: boolean } = {}) {
  const heard = vi.fn()
  const wrapper = mount(
    {
      props: { text: { default: 'Copy link' }, blocked: Boolean, gone: Boolean },
      setup: () => ({ heard }),
      template: `
        <div @keydown="heard">
          <button v-if="!gone" id="copy" v-tip="text" type="button" aria-label="Copy link"
            :aria-disabled="blocked ? 'true' : undefined" />
          <button id="close" v-tip="'Close'" type="button" aria-label="Close" />
          <button id="plain" type="button">Save</button>
          <button id="textless" v-tip="undefined" type="button">Cancel</button>
        </div>`,
    },
    { props, global: { directives: { tip: vTip } }, attachTo: document.body },
  )
  return { wrapper, heard }
}
const button = (id: string) => document.getElementById(id)!
const tooltip = () => document.querySelector<HTMLElement>('[role=tooltip]')!
/** What the tooltip says, or null while none shows (hidden, it stays in the page). */
const shown = () => document.querySelector('[role=tooltip]:not([hidden])')?.textContent ?? null
const press = (key: string) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  document.activeElement!.dispatchEvent(event)
  return event
}
const point = (element: HTMLElement, type: string, pointerType = 'mouse') =>
  element.dispatchEvent(
    new PointerEvent(type, {
      pointerType,
      // As the browser's: entering and leaving don't bubble.
      bubbles: !['pointerenter', 'pointerleave'].includes(type),
    }),
  )
// jsdom only guesses at `:focus-visible` from the events before it, so each test says which it was.
const focus = (id: string, visible: boolean) => {
  vi.spyOn(button(id), 'matches').mockImplementation(
    (selector) => visible && selector === ':focus-visible',
  )
  button(id).focus()
}
const focusByKeyboard = (id: string) => focus(id, true)

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  document.body.innerHTML = ''
  vi.useRealTimers()
})
enableAutoUnmount(afterEach)

describe('vTip', () => {
  // R0e.1. Bugs: a bare icon to a keyboard user; a second tooltip left beside the first; one that
  // pops up under a mouse press.
  it('shows the name on focus', () => {
    mountButtons()

    // After a mouse press.
    focus('copy', false)
    expect(shown()).toBeNull()

    focusByKeyboard('close')
    expect(shown()).toBe('Close')
    focusByKeyboard('copy')
    expect(shown()).toBe('Copy link')
    expect(document.querySelectorAll('[role=tooltip]')).toHaveLength(1)
  })

  // Bug: until the next frame it lies where it was for the last button, over this one
  // (`e2e/project-members.spec.ts`, Shift+Tab up a table).
  it('is at its button as soon as it shows', () => {
    mountButtons()
    vi.spyOn(button('copy'), 'getBoundingClientRect').mockReturnValue(new DOMRect(50, 100, 32, 32))
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(720)

    focusByKeyboard('copy')

    expect(tooltip().style.top).toBe('136px')
  })

  it('shows it on hover after a moment', () => {
    mountButtons()

    point(button('copy'), 'pointerenter')
    vi.advanceTimersByTime(299)
    expect(shown()).toBeNull()
    vi.advanceTimersByTime(1)

    expect(shown()).toBe('Copy link')
  })

  it('not for a touch', () => {
    mountButtons()

    point(button('copy'), 'pointerenter', 'touch')
    vi.advanceTimersByTime(1000)
    expect(shown()).toBeNull()

    // The same button does show it for a mouse.
    point(button('copy'), 'pointerenter', 'mouse')
    vi.advanceTimersByTime(300)
    expect(shown()).toBe('Copy link')
  })

  it('hides on blur', () => {
    mountButtons()
    focusByKeyboard('copy')
    expect(shown()).toBe('Copy link')

    button('plain').focus()

    expect(shown()).toBeNull()
    expect(tooltip().hidden).toBe(true)
  })

  // Bug: the name left over the menu or the dialog the click opened, or popping up over it.
  it('hides on a click, which cancels a hover still waiting to show it', () => {
    mountButtons()
    focusByKeyboard('copy')
    expect(shown()).toBe('Copy link')

    button('copy').click()
    expect(shown()).toBeNull()

    point(button('close'), 'pointerenter')
    vi.advanceTimersByTime(299)
    button('close').click()
    vi.advanceTimersByTime(1000)
    expect(shown()).toBeNull()
  })

  // R0e.2. Bug: the Esc that hides it also closes the panel around it (TD-156).
  it('Esc hides it and nothing else hears it', () => {
    const { heard } = mountButtons()
    focusByKeyboard('copy')
    heard.mockClear()

    const first = press('Escape')

    expect(shown()).toBeNull()
    expect(first.defaultPrevented).toBe(true)
    expect(heard).not.toHaveBeenCalled()

    const second = press('Escape')

    expect(second.defaultPrevented).toBe(false)
    expect(heard).toHaveBeenCalledOnce()
  })

  // R0e.2, WCAG 1.4.13 (hoverable, persistent). Bug: gone as the pointer moves onto it.
  it('stays while the pointer is on it', () => {
    mountButtons()
    point(button('copy'), 'pointerenter')
    vi.advanceTimersByTime(300)

    point(button('copy'), 'pointerleave')
    vi.advanceTimersByTime(99)
    point(tooltip(), 'pointerenter')
    vi.advanceTimersByTime(5000)
    expect(shown()).toBe('Copy link')

    point(tooltip(), 'pointerleave')
    vi.advanceTimersByTime(99)
    expect(shown()).toBe('Copy link')
    vi.advanceTimersByTime(1)
    expect(shown()).toBeNull()
  })

  // Bug: the first button's hide, still waiting, taking the second's show with it.
  it('moves from one button to the next: the first hides, then the second shows', () => {
    mountButtons()
    point(button('copy'), 'pointerenter')
    vi.advanceTimersByTime(300)

    point(button('copy'), 'pointerleave')
    point(button('close'), 'pointerenter')
    vi.advanceTimersByTime(99)
    expect(shown()).toBe('Copy link')
    vi.advanceTimersByTime(1)
    expect(shown()).toBeNull()

    vi.advanceTimersByTime(199)
    expect(shown()).toBeNull()
    vi.advanceTimersByTime(1)
    expect(shown()).toBe('Close')
  })

  // Bug: gone while the pointer is back on the button (checkpoint review, finding 2).
  it('stays when the pointer comes back to its button', () => {
    mountButtons()
    point(button('copy'), 'pointerenter')
    vi.advanceTimersByTime(300)

    point(button('copy'), 'pointerleave')
    vi.advanceTimersByTime(99)
    point(button('copy'), 'pointerenter')
    vi.advanceTimersByTime(5000)

    expect(shown()).toBe('Copy link')
  })

  // Bug: a mouse that crosses the focused button takes its name away (UI review).
  it('one shown by keyboard focus stays when the pointer leaves', () => {
    mountButtons()
    focusByKeyboard('copy')

    point(button('copy'), 'pointerenter')
    point(button('copy'), 'pointerleave')
    vi.advanceTimersByTime(1000)
    expect(shown()).toBe('Copy link')

    button('plain').focus()
    expect(shown()).toBeNull()
  })

  // Bug: over the first item of the menu open under its button (UI review).
  it("not on hover while its button's menu is open", () => {
    mountButtons()
    button('copy').setAttribute('aria-expanded', 'true')

    point(button('copy'), 'pointerenter')
    vi.advanceTimersByTime(1000)

    expect(shown()).toBeNull()
  })

  // Bug: the pointer at rest on any ordinary `Button`, whose tooltip has no text, took away the
  // focused button's (S5-C0f's reviews).
  it('stays when the pointer rests on a button without a text', () => {
    mountButtons()
    focusByKeyboard('copy')

    point(button('textless'), 'pointerenter')
    vi.advanceTimersByTime(1000)

    expect(shown()).toBe('Copy link')
  })

  // Bug: left over the button, which kept focus as its row moved (checkpoint review, finding 1).
  it('follows its button while it shows', () => {
    mountButtons()
    const at = vi.spyOn(button('copy'), 'getBoundingClientRect')
    at.mockReturnValue(new DOMRect(50, 100, 32, 32))
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(720)
    focusByKeyboard('copy')
    vi.advanceTimersByTime(1000)

    at.mockReturnValue(new DOMRect(50, 140, 32, 32))
    vi.advanceTimersByTime(20)

    expect(tooltip().style.top).toBe('176px')
  })

  // Bug: the name of a button that is no longer there, left on the page.
  it('goes with its button', async () => {
    const { wrapper } = mountButtons()
    focusByKeyboard('copy')
    expect(shown()).toBe('Copy link')

    await wrapper.setProps({ gone: true })
    expect(shown()).toBeNull()

    // Nor does a hover still waiting show it.
    await wrapper.setProps({ gone: false })
    point(button('copy'), 'pointerenter')
    await wrapper.setProps({ gone: true })
    vi.advanceTimersByTime(1000)
    expect(shown()).toBeNull()
  })

  it('nothing without a text', async () => {
    const { wrapper } = mountButtons({ text: '' })

    focusByKeyboard('copy')
    point(button('copy'), 'pointerenter')
    vi.advanceTimersByTime(1000)
    expect(shown()).toBeNull()

    // Given one, it shows; changed while it shows, it's updated; cleared, it hides.
    button('plain').focus()
    await wrapper.setProps({ text: 'Copy link' })
    focusByKeyboard('copy')
    expect(shown()).toBe('Copy link')
    await wrapper.setProps({ text: 'Link copied' })
    expect(shown()).toBe('Link copied')
    await wrapper.setProps({ text: '' })
    expect(shown()).toBeNull()
  })

  // A tap's events in the browser's order: its `pointerleave` comes before its `click`, and the
  // button may never take focus, so no `blur` hides it.
  it('a tap on a blocked button shows it, and it stays until a tap elsewhere', () => {
    mountButtons({ text: 'Nothing to save', blocked: true })
    const blocked = button('copy')

    point(blocked, 'pointerenter', 'touch')
    point(blocked, 'pointerdown', 'touch')
    point(blocked, 'pointerup', 'touch')
    point(blocked, 'pointerleave', 'touch')
    blocked.click()
    expect(shown()).toBe('Nothing to save')
    vi.advanceTimersByTime(5000)
    expect(shown()).toBe('Nothing to save')

    point(button('plain'), 'pointerdown', 'touch')
    expect(shown()).toBeNull()
  })

  // Bug: the key listened for on the button alone, so Esc from wherever focus is closes the panel.
  it('Esc hides one shown by hover', () => {
    const { heard } = mountButtons()
    button('plain').focus()
    point(button('copy'), 'pointerenter')
    vi.advanceTimersByTime(300)
    expect(shown()).toBe('Copy link')

    const esc = press('Escape')

    expect(shown()).toBeNull()
    expect(esc.defaultPrevented).toBe(true)
    expect(heard).not.toHaveBeenCalled()
  })
})
