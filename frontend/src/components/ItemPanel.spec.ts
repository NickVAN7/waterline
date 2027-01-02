import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ANNOUNCE_DELAY_MS } from '@/composables/useAnnouncer'
import { expectNoA11yViolations } from '@/test/a11y'
import { stubDialog, stubWidth } from '@/test/overlay'
import { testRouter } from '@/test/router'

import ItemPanel from './ItemPanel.vue'

const FULL_PAGE = { name: 'project-requirement', params: { key: 'ERP', number: 7 } }
const STORED = 'waterline.itemPanelWidth'

async function mountPanel({
  wide = false,
  extra = '',
  fullPage = FULL_PAGE as typeof FULL_PAGE | null,
} = {}) {
  const width = stubWidth(wide)
  const router = await testRouter('/acme/projects/ERP/requirements?open=RQ-7')
  // The ID that opens it, as the tree's link does.
  const opener = document.createElement('a')
  opener.href = '#'
  opener.textContent = 'ERP-RQ-7'
  document.body.append(opener)
  opener.focus()
  const wrapper = mount(ItemPanel, {
    props: {
      title: 'Refunds',
      label: 'Requirement ERP-RQ-7',
      ...(fullPage ? { fullPage } : {}),
      fallbackFocus: vi.fn(),
    },
    slots: {
      default: `<p>The requirement</p><input aria-label="Field" />${extra}`,
      meta: '<span>ERP-RQ-7</span>',
    },
    global: { plugins: [router] },
    attachTo: document.body,
  })
  await flushPromises()
  await wrapper.vm.open()
  await flushPromises()
  return { wrapper, opener, width }
}
const button = (name: string) => document.querySelector<HTMLElement>(`[aria-label="${name}"]`)!
const heading = () => document.querySelector('h2')!
const said = () => document.querySelector('[aria-live=polite]')!.textContent
const region = () => document.querySelector<HTMLElement>('aside')!
const separator = () => document.querySelector<HTMLElement>('[role=separator]')!
const press = (element: HTMLElement, key: string) =>
  element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
// jsdom only guesses at `:focus-visible` from the events before it: here, the keyboard's.
const focusByKeyboard = (element: HTMLElement) => {
  vi.spyOn(element, 'matches').mockImplementation((selector) => selector === ':focus-visible')
  element.focus()
}

beforeEach(() => {
  stubDialog()
  window.localStorage.clear()
})
afterEach(() => {
  document.body.innerHTML = ''
  document.documentElement.style.fontSize = ''
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
// A tooltip still showing would take the next test's Esc.
enableAutoUnmount(afterEach)

describe('ItemPanel below 80rem', () => {
  // TD-107, R0e.3. Bugs: the icon buttons named on hover only (`title`), bare icons to a keyboard
  // user; a native `title` left, a second tooltip beside ours.
  it.each(['Open full page', 'Copy link', 'Close'])(
    'shows %s as a tooltip on keyboard focus too',
    async (name) => {
      await mountPanel({ wide: true })

      focusByKeyboard(button(name))

      expect(document.querySelector('[role=tooltip]:not([hidden])')?.textContent).toBe(name)
      expect(button(name).hasAttribute('title')).toBe(false)
    },
  )

  it('is a modal dialog named by its title, with its ID, the item, and the three buttons', async () => {
    const { wrapper } = await mountPanel()

    const dialog = document.querySelector('dialog')!
    expect(dialog.hasAttribute('open')).toBe(true)
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)?.textContent).toBe(
      'Refunds',
    )
    expect(dialog.textContent).toContain('ERP-RQ-7')
    expect(dialog.textContent).toContain('The requirement')
    expect(button('Open full page').getAttribute('href')).toBe('/acme/projects/ERP/requirements/7')
    expect(document.activeElement).toBe(heading())
    await expectNoA11yViolations(wrapper)
  })

  // DL-469 (1): the buttons first, so Shift+Tab from the focused title reaches Close.
  it('puts Open full page, Copy link and Close above the title, in that Tab order', async () => {
    await mountPanel()

    const follows = (a: Node, b: Node) =>
      !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    const names = ['Open full page', 'Copy link', 'Close']
    for (const name of names) expect(follows(button(name), heading())).toBe(true)
    expect(follows(button(names[0]!), button(names[1]!))).toBe(true)
    expect(follows(button(names[1]!), button(names[2]!))).toBe(true)
    expect(follows(document.querySelector('dialog span')!, heading())).toBe(true)
  })

  // DL-489, R0j.1. Bug: the buttons on a line of their own above the ID, or read before it.
  it('the ID and the three buttons share a line, before the title', async () => {
    await mountPanel()

    const id = document.querySelector('dialog span')!
    const follows = (a: Node, b: Node) =>
      !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    expect(follows(id, button('Open full page'))).toBe(true)
    expect(follows(button('Close'), heading())).toBe(true)
    const both = document.createRange()
    both.setStart(id, 0)
    both.setEnd(button('Close'), 0)
    // The box that holds them both holds no title: it's their line.
    expect(both.commonAncestorContainer.contains(heading())).toBe(false)
  })

  // The ID and status come before the focused title. Bug: a screen reader opening the panel
  // never hears the status (S3-C0p critique, P1).
  it('describes its title by the ID and status, read as it takes focus', async () => {
    await mountPanel()

    const describedBy = heading().getAttribute('aria-describedby')!
    expect(document.getElementById(describedBy)!.textContent).toContain('ERP-RQ-7')
  })

  // TD-119. Bug: the focused title drawn with a field-like ring beside Edit.
  it('the focused title shows an underline, not a ring', async () => {
    await mountPanel()

    expect(heading().className.split(' ')).toEqual(
      expect.arrayContaining([
        'focus-visible:outline-none',
        'focus-visible:underline',
        'focus-visible:decoration-focus',
        'focus-visible:decoration-2',
        'focus-visible:underline-offset-4',
      ]),
    )
  })

  // F15 (owner, Nov 19: text-xl in the pane), F18. Bug: the title no bigger than its sections
  // (text-lg), or an empty region taking a line.
  it('sets the title a size above its sections, and hides the empty live region', async () => {
    await mountPanel()

    expect(heading().className).toContain('text-xl')
    const live = document.querySelector('dialog [aria-live=polite]')!
    expect(live.textContent).toBe('')
    expect(live.className).toContain('sr-only')
  })

  it('asks its page to close it on Esc, without closing itself (the page may ask first)', async () => {
    const { wrapper } = await mountPanel()
    const dialog = document.querySelector('dialog')!

    const cancel = new Event('cancel', { cancelable: true })
    dialog.dispatchEvent(cancel)

    expect(cancel.defaultPrevented).toBe(true)
    expect(wrapper.emitted('dismiss')).toHaveLength(1)
    expect(dialog.hasAttribute('open')).toBe(true)
  })
})

describe('ItemPanel at 80rem and wider', () => {
  it('leaves focus where it was when opened without taking it, in the split pane (DL-435)', async () => {
    const { wrapper, opener } = await mountPanel({ wide: true })
    ;(wrapper.vm as unknown as { close: () => void }).close()
    await flushPromises()
    opener.focus()

    await (wrapper.vm as unknown as { open: (o: { takeFocus: boolean }) => Promise<void> }).open({
      takeFocus: false,
    })
    await flushPromises()

    expect(region().style.display).not.toBe('none')
    expect(document.activeElement).toBe(opener)
  })

  it('takes focus all the same in the overlay, which holds it (DL-435)', async () => {
    const { wrapper, opener } = await mountPanel()
    ;(wrapper.vm as unknown as { close: () => void }).close()
    await flushPromises()
    opener.focus()

    await (wrapper.vm as unknown as { open: (o: { takeFocus: boolean }) => Promise<void> }).open({
      takeFocus: false,
    })
    await flushPromises()

    expect(document.activeElement).toBe(heading())
  })

  it('is a complementary region named by its label, not a dialog, its title focused', async () => {
    const { wrapper } = await mountPanel({ wide: true })

    expect(document.querySelector('dialog')!.hasAttribute('open')).toBe(false)
    expect(region().getAttribute('aria-label')).toBe('Requirement ERP-RQ-7')
    expect(region().textContent).toContain('The requirement')
    expect(document.activeElement).toBe(heading())
    await expectNoA11yViolations(wrapper)
  })

  it('asks its page to close it on Esc from inside', async () => {
    const { wrapper } = await mountPanel({ wide: true })

    press(document.querySelector('input')!, 'Escape')

    expect(wrapper.emitted('dismiss')).toHaveLength(1)
  })

  it('leaves an Esc from a dialog opened from the panel to that dialog (Change restriction…)', async () => {
    const { wrapper } = await mountPanel({
      wide: true,
      extra: '<dialog open><button>In a dialog</button></dialog>',
    })

    press(document.querySelector<HTMLElement>('aside dialog button')!, 'Escape')

    expect(wrapper.emitted('dismiss')).toBeUndefined()
  })

  it('leaves an Esc that something inside used (an edit form, a menu)', async () => {
    const { wrapper } = await mountPanel({ wide: true })
    const input = document.querySelector('input')!
    input.addEventListener('keydown', (event) => event.preventDefault())

    press(input, 'Escape')

    expect(wrapper.emitted('dismiss')).toBeUndefined()
  })

  it('returns focus to the ID that opened it when its page closes it', async () => {
    const { wrapper, opener } = await mountPanel({ wide: true })

    wrapper.vm.close()
    await flushPromises()

    expect(wrapper.emitted('closed')).toHaveLength(1)
    expect(region().style.display).toBe('none')
    expect(document.activeElement).toBe(opener)
  })

  it('falls back when the ID that opened it is gone', async () => {
    const { wrapper, opener } = await mountPanel({ wide: true })
    opener.remove()

    wrapper.vm.close()
    await flushPromises()

    expect(wrapper.props('fallbackFocus')).toHaveBeenCalledOnce()
  })

  it('after a swap, focuses its title and returns focus to the new ID on close', async () => {
    const { wrapper } = await mountPanel({ wide: true })
    const next = document.createElement('a')
    next.href = '#'
    document.body.append(next)
    next.focus()

    await wrapper.vm.swapped()
    expect(document.activeElement).toBe(heading())
    wrapper.vm.close()
    await flushPromises()

    expect(document.activeElement).toBe(next)
  })

  it('keeps its content, and stays open, when the window narrows and widens again', async () => {
    const { wrapper, width } = await mountPanel({ wide: true })
    const input = document.querySelector('input')!
    input.value = 'typed'

    width.resize(false)
    await flushPromises()
    expect(document.querySelector('dialog')!.hasAttribute('open')).toBe(true)
    expect(document.querySelector('dialog input')).toBe(input)
    width.resize(true)
    await flushPromises()

    expect(document.querySelector('dialog')!.hasAttribute('open')).toBe(false)
    expect(region().querySelector('input')).toBe(input)
    expect(input.value).toBe('typed')
    expect(wrapper.emitted('closed')).toBeUndefined()
  })

  it.each([
    ['narrows', true, false],
    ['widens', false, true],
  ])('keeps focus where it was when the window %s', async (_, from, to) => {
    const { width } = await mountPanel({ wide: from })
    const input = document.querySelector<HTMLInputElement>('input')!
    input.focus()

    width.resize(to)
    await flushPromises()

    expect(document.activeElement).toBe(input)
  })
})

describe('ItemPanel, a dialog opened from it, across the breakpoint', () => {
  // Moved with the content, it would stay open but not modal, and one Esc would close the panel
  // too (TD-109): it closes, as Cancel would.
  it.each([
    ['narrows', true, false],
    ['widens', false, true],
  ])('closes the dialog when the window %s, and the panel stays open', async (_, from, to) => {
    const { wrapper, width } = await mountPanel({
      wide: from,
      extra: '<dialog id="nested" open><button>Cancel</button></dialog>',
    })
    const nested = document.getElementById('nested') as HTMLDialogElement
    const closed = vi.fn()
    nested.addEventListener('close', closed)

    width.resize(to)
    await flushPromises()

    expect(nested.hasAttribute('open')).toBe(false)
    expect(closed).toHaveBeenCalledOnce()
    expect(wrapper.emitted('closed')).toBeUndefined()
  })
})

describe("ItemPanel's separator", () => {
  it('is a vertical separator at 560px, from 400 to 800, named for what it does', async () => {
    await mountPanel({ wide: true })

    expect(separator().getAttribute('aria-orientation')).toBe('vertical')
    expect(separator().getAttribute('aria-label')).toBe('Resize the panel')
    expect(separator().tabIndex).toBe(0)
    expect(
      ['aria-valuenow', 'aria-valuemin', 'aria-valuemax'].map((a) => separator().getAttribute(a)),
    ).toEqual(['560', '400', '800'])
    expect(separator().getAttribute('aria-valuetext')).toBe('560 pixels wide')
    expect(region().style.width).toBe('35rem')
  })

  it('widens with the Left arrow and narrows with the Right, and remembers the width', async () => {
    await mountPanel({ wide: true })

    press(separator(), 'ArrowLeft')
    press(separator(), 'ArrowLeft')
    press(separator(), 'ArrowRight')
    await flushPromises()

    expect(separator().getAttribute('aria-valuenow')).toBe('576')
    expect(window.localStorage.getItem(STORED)).toBe('576')
  })

  it.each([
    ['ArrowRight', '400', '400'],
    ['ArrowLeft', '800', '800'],
  ])('stops at its limit: %s from %s stays %s', async (key, from, to) => {
    window.localStorage.setItem(STORED, from)
    await mountPanel({ wide: true })

    press(separator(), key)
    await flushPromises()

    expect(separator().getAttribute('aria-valuenow')).toBe(to)
  })

  it('opens at the remembered width, kept within its limits', async () => {
    window.localStorage.setItem(STORED, '9999')
    await mountPanel({ wide: true })

    expect(separator().getAttribute('aria-valuenow')).toBe('800')
  })

  it('opens at 560 when storage is blocked', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    await mountPanel({ wide: true })

    expect(separator().getAttribute('aria-valuenow')).toBe('560')
  })

  it.each([
    ['560', '800'],
    ['800', '400'],
    ['400', '560'],
    ['600', '800'],
  ])('a click without a drag steps the width (WCAG 2.5.7): %s to %s', async (from, to) => {
    window.localStorage.setItem(STORED, from)
    await mountPanel({ wide: true })
    separator().setPointerCapture = vi.fn()
    const pointer = (type: string, clientX: number) =>
      separator().dispatchEvent(new MouseEvent(type, { clientX, bubbles: true }))

    pointer('pointerdown', 500)
    pointer('pointermove', 502)
    pointer('pointerup', 502)
    await flushPromises()

    expect(separator().getAttribute('aria-valuenow')).toBe(to)
    expect(window.localStorage.getItem(STORED)).toBe(to)
  })

  it.each([
    [
      'a right-click',
      [
        ['pointerdown', 500, 2],
        ['pointerup', 500, 2],
      ],
    ],
    [
      'a press the browser cancels',
      [
        ['pointerdown', 500, 0],
        ['pointercancel', 500, 0],
      ],
    ],
    [
      'a drag the browser cancels',
      [
        ['pointerdown', 500, 0],
        ['pointermove', 400, 0],
        ['pointercancel', 400, 0],
      ],
    ],
    [
      'a drag whose capture is lost before its release',
      [
        ['pointerdown', 500, 0],
        ['pointermove', 400, 0],
        ['lostpointercapture', 400, 0],
        ['pointermove', 300, 0],
      ],
    ],
  ] as const)('%s leaves the width as it was, unsaved', async (_, events) => {
    await mountPanel({ wide: true })
    separator().setPointerCapture = vi.fn()

    for (const [type, clientX, button] of events)
      separator().dispatchEvent(new MouseEvent(type, { clientX, button, bubbles: true }))
    await flushPromises()

    expect(separator().getAttribute('aria-valuenow')).toBe('560')
    expect(window.localStorage.getItem(STORED)).toBeNull()
  })

  it('resizes by dragging, the panel growing as the pointer moves left', async () => {
    await mountPanel({ wide: true })
    separator().setPointerCapture = vi.fn()
    const pointer = (type: string, clientX: number) =>
      separator().dispatchEvent(new MouseEvent(type, { clientX, bubbles: true }))

    pointer('pointerdown', 500)
    pointer('pointermove', 400)
    pointer('pointerup', 400)
    await flushPromises()

    expect(separator().getAttribute('aria-valuenow')).toBe('660')
    expect(window.localStorage.getItem(STORED)).toBe('660')
  })

  it("takes focus on a press without the press's own default: no text selection, so no drag of a link nearby, which would cancel the pointer", async () => {
    await mountPanel({ wide: true })
    separator().setPointerCapture = vi.fn()
    const press = new PointerEvent('pointerdown', { clientX: 500, bubbles: true, cancelable: true })

    separator().dispatchEvent(press)

    expect(press.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(separator())
  })

  it('drags again after a drag whose capture was lost', async () => {
    await mountPanel({ wide: true })
    separator().setPointerCapture = vi.fn()
    const pointer = (type: string, clientX: number) =>
      separator().dispatchEvent(new MouseEvent(type, { clientX, bubbles: true }))

    pointer('pointerdown', 500)
    pointer('pointermove', 450)
    pointer('lostpointercapture', 450)
    // From elsewhere on the separator: a drag still running from 500 would land somewhere else.
    pointer('pointerdown', 600)
    pointer('pointermove', 500)
    pointer('pointerup', 500)
    await flushPromises()

    expect(separator().getAttribute('aria-valuenow')).toBe('660')
    expect(window.localStorage.getItem(STORED)).toBe('660')
  })

  // Each case's second pointer would leave its own mark if it were followed: a restart from 300
  // (the first pointer's moves then ignored, 560), a move to 250 (800), a release as a click
  // (a step to 800), a cancel (back to 560).
  it.each([
    [
      'press',
      [
        ['pointerdown', 1, 500],
        ['pointerdown', 2, 300],
        ['pointermove', 1, 400],
        ['pointerup', 1, 400],
      ],
      '660',
    ],
    [
      'move',
      [
        ['pointerdown', 1, 500],
        ['pointermove', 1, 400],
        ['pointermove', 2, 250],
        ['pointerup', 1, 400],
      ],
      '660',
    ],
    [
      'release',
      [
        ['pointerdown', 1, 500],
        ['pointerup', 2, 250],
        ['pointermove', 1, 380],
        ['pointerup', 1, 380],
      ],
      '680',
    ],
    [
      'cancel',
      [
        ['pointerdown', 1, 500],
        ['pointermove', 1, 400],
        ['pointercancel', 2, 400],
        ['pointerup', 1, 400],
      ],
      '660',
    ],
  ] as const)(
    "follows only the pointer that started the drag: a second one's %s is ignored",
    async (_, events, width) => {
      await mountPanel({ wide: true })
      separator().setPointerCapture = vi.fn()

      for (const [type, pointerId, clientX] of events)
        separator().dispatchEvent(new PointerEvent(type, { pointerId, clientX, bubbles: true }))
      await flushPromises()

      expect(separator().getAttribute('aria-valuenow')).toBe(width)
      expect(window.localStorage.getItem(STORED)).toBe(width)
    },
  )
})

// With no width of the viewer's own, the panel leaves the list in `main` 30rem (480px) of its
// content box (DL-385): here `main` starts after a 240px sidebar with 24px padding each side, so
// a window of 1280 leaves 1280 - 240 - 48 - 480 = 512.
describe("ItemPanel's default width", () => {
  function layout(windowWidth: number) {
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(windowWidth)
    const main = document.createElement('main')
    main.id = 'main'
    main.style.padding = '24px'
    main.getBoundingClientRect = () => ({ left: 240 }) as DOMRect
    document.body.append(main)
  }

  it.each([
    [1280, '512'],
    [1920, '560'],
    [1100, '400'],
  ])('at a window of %ipx opens at %s', async (windowWidth, expected) => {
    layout(windowWidth)
    await mountPanel({ wide: true })

    expect(separator().getAttribute('aria-valuenow')).toBe(expected)
    expect(window.localStorage.getItem(STORED)).toBeNull()
  })

  // A larger text size: the width is drawn in rem, so the room is measured in rem too. At 20px
  // the 1280 window leaves 1280 - 240 - 48 = 992px, 793.6 in the width's units; less 480, 313.6,
  // so the minimum. Bug: measured in px, it opened at 512, drawn 640px, the list keeping 352px.
  it('measures the room in rem, so a larger text size keeps the list its 30rem', async () => {
    layout(1280)
    document.documentElement.style.fontSize = '20px'
    await mountPanel({ wide: true })

    expect(separator().getAttribute('aria-valuenow')).toBe('400')
  })

  it('fits the room again when it opened as the overlay and the window widens', async () => {
    layout(1100)
    const { width } = await mountPanel({ wide: false })
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1920)

    width.resize(true)
    await flushPromises()

    expect(separator().getAttribute('aria-valuenow')).toBe('560')
    expect(window.localStorage.getItem(STORED)).toBeNull()
  })

  it('keeps a width the viewer chose, wider than the list leaves', async () => {
    layout(1280)
    window.localStorage.setItem(STORED, '700')
    await mountPanel({ wide: true })

    expect(separator().getAttribute('aria-valuenow')).toBe('700')
  })
})

describe("ItemPanel's Copy link", () => {
  it("copies the full page's address, not the list's, and says so", async () => {
    vi.useFakeTimers()
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    await mountPanel()

    button('Copy link').click()
    await vi.advanceTimersByTimeAsync(ANNOUNCE_DELAY_MS)

    expect(writeText).toHaveBeenCalledWith('http://localhost:3000/acme/projects/ERP/requirements/7')
    expect(said()).toBe('Link copied.')
    // Shown once it has words: a success with no other visible trace.
    expect(document.querySelector('[aria-live=polite]')!.className).not.toContain('sr-only')
  })

  // Bug: the last item's "Link copied." left under the next one's title (S3-C0p critique).
  it('clears what it said when it swaps to another item', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } })
    const { wrapper } = await mountPanel()
    button('Copy link').click()
    await vi.advanceTimersByTimeAsync(ANNOUNCE_DELAY_MS)
    expect(said()).toBe('Link copied.')

    await wrapper.vm.swapped()

    expect(said()).toBe('')
  })

  it('says plainly when the clipboard is blocked, never a false success', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error()) } })
    await mountPanel()

    button('Copy link').click()
    await vi.advanceTimersByTimeAsync(ANNOUNCE_DELAY_MS)

    expect(said()).toBe("Couldn't copy the link. Open the full page and copy its address.")
  })

  it("copies the page's own address for an item with no page yet (a task, DL-425)", async () => {
    vi.useFakeTimers()
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    await mountPanel({ fullPage: null })

    button('Copy link').click()
    await vi.advanceTimersByTimeAsync(ANNOUNCE_DELAY_MS)

    expect(writeText).toHaveBeenCalledWith(window.location.href)
    expect(said()).toBe('Link copied.')
  })
})

describe('ItemPanel for an item with no page yet (DL-425)', () => {
  it('has no Open full page, only Copy link and Close', async () => {
    await mountPanel({ fullPage: null })

    expect(document.querySelector('[aria-label="Open full page"]')).toBeNull()
    expect(button('Copy link')).not.toBeNull()
    expect(button('Close')).not.toBeNull()
  })

  it("says to copy the page's address when the clipboard is blocked", async () => {
    vi.useFakeTimers()
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error()) } })
    await mountPanel({ fullPage: null })

    button('Copy link').click()
    await vi.advanceTimersByTimeAsync(ANNOUNCE_DELAY_MS)

    expect(said()).toBe("Couldn't copy the link. Copy the page's address instead.")
  })
})
