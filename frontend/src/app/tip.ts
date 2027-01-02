// An icon button's name, shown on keyboard focus and on hover (S5-C0e, TD-156; WCAG 1.4.13):
// `v-tip="'Copy link'"`. One element for the whole page, a manual popover: the browser's top layer
// puts it above a modal dialog, and it goes inside the button's open dialog, since the page
// outside one is inert, where the pointer couldn't rest on it. The button keeps its `aria-label`:
// these are the same words, so nothing ties them to it. On an `aria-disabled` button a click or a
// tap shows it, for a text that says why.
import type { ObjectDirective } from 'vue'

const OPEN_MS = 300
const CLOSE_MS = 100
// CSS pixels: the focus ring's width and offset, so the ring isn't covered (UI-TOK-5).
const GAP = 4

const texts = new WeakMap<HTMLElement, string | undefined>()
let tip: HTMLElement | undefined
// The button whose tooltip shows, and the listeners there only while it does.
let owner: HTMLElement | undefined
let whileShown = new AbortController()
let opening: number | undefined
let closing: number | undefined

function makeTip(): HTMLElement {
  const element = document.createElement('div')
  element.className = 'tip'
  element.setAttribute('role', 'tooltip')
  element.setAttribute('popover', 'manual')
  element.addEventListener('pointerenter', () => window.clearTimeout(closing))
  element.addEventListener('pointerleave', hideSoon)
  return element
}

function show(button: HTMLElement) {
  hide()
  window.clearTimeout(opening)
  const text = texts.get(button)
  if (!text || !button.isConnected) return
  owner = button
  tip ??= makeTip()
  tip.textContent = text
  ;(button.closest('dialog[open]') ?? document.body).append(tip)
  tip.hidden = false
  // Not in jsdom.
  tip.showPopover?.()
  // At once, or for a moment it covers this button from where it was for the last one.
  place(button)

  whileShown = new AbortController()
  const { signal } = whileShown
  document.addEventListener('keydown', escape, { capture: true, signal })
  document.addEventListener('pointerdown', pressElsewhere, { capture: true, signal })
  // Every frame: a row that moves, or a note above it, moves the button under a tooltip that stays,
  // which would cover it. From the next frame on a scroll hides it: the one before is the focus's
  // own, bringing the button into view.
  requestAnimationFrame(function follow() {
    if (signal.aborted) return
    place(button)
    document.addEventListener('scroll', hide, { capture: true, signal })
    requestAnimationFrame(follow)
  })
}

function hide() {
  window.clearTimeout(closing)
  if (!owner) return
  owner = undefined
  whileShown.abort()
  tip!.hidePopover?.()
  tip!.hidden = true
}

/** The pointer has left; keyboard focus still there keeps it. */
function hideSoon() {
  if (owner?.matches(':focus-visible')) return
  window.clearTimeout(closing)
  closing = window.setTimeout(hide, CLOSE_MS)
}

/** Not over the open menu of a menu button: it would cover the first item. A button without a text
 * leaves the tooltip of the one that has focus. */
function hover(button: HTMLElement) {
  if (texts.get(button) && button.getAttribute('aria-expanded') !== 'true') show(button)
}

/** Esc hides the tooltip alone: neither the panel nor a dialog around it hears it. */
function escape(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  event.preventDefault()
  event.stopPropagation()
  hide()
}

/** A tapped button may not take focus, so no `blur` hides its tooltip. */
function pressElsewhere(event: Event) {
  const target = event.target as Node
  if (!owner?.contains(target) && !tip!.contains(target)) hide()
}

/** Centered under the button, or above it with no room below, inside the window's sides. */
function place(button: HTMLElement) {
  const at = button.getBoundingClientRect()
  const { width, height } = tip!.getBoundingClientRect()
  const { clientWidth, clientHeight } = document.documentElement
  const left = Math.min(at.left + (at.width - width) / 2, clientWidth - width - GAP)
  const below = at.bottom + GAP
  tip!.style.left = `${Math.max(GAP, left)}px`
  tip!.style.top = `${below + height > clientHeight ? at.top - GAP - height : below}px`
}

export const vTip: ObjectDirective<HTMLElement, string | undefined> = {
  mounted(button, { value }) {
    texts.set(button, value)
    button.addEventListener('focus', () => {
      if (button.matches(':focus-visible')) show(button)
    })
    button.addEventListener('blur', () => {
      if (owner === button) hide()
    })
    button.addEventListener('pointerenter', ({ pointerType }) => {
      if (pointerType === 'touch') return
      if (owner === button) window.clearTimeout(closing)
      else opening = window.setTimeout(hover, OPEN_MS, button)
    })
    button.addEventListener('pointerleave', () => {
      window.clearTimeout(opening)
      if (owner === button) hideSoon()
    })
    button.addEventListener('click', () => {
      window.clearTimeout(opening)
      if (button.getAttribute('aria-disabled') === 'true') show(button)
      else hide()
    })
  },
  updated(button, { value, oldValue }) {
    texts.set(button, value)
    if (value !== oldValue && owner === button) show(button)
  },
  unmounted(button) {
    if (owner === button) hide()
  },
}
