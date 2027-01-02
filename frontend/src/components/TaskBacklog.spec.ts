import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import DataTable from 'primevue/datatable'
import VirtualScroller from 'primevue/virtualscroller'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Router } from 'vue-router'

import { client } from '@/api/client'
import type { components } from '@/api/schema'
import * as routeFocus from '@/app/routeFocus'
import { ANNOUNCE_DELAY_MS } from '@/composables/useAnnouncer'
import { expectNoA11yViolations } from '@/test/a11y'
import { failed, ok } from '@/test/api'
import { stubDialog, stubResizeObserver } from '@/test/overlay'
import { testRouter } from '@/test/router'

import TaskBacklog from './TaskBacklog.vue'

type TaskItem = components['schemas']['TaskItem']

const id = (n: number) => `0190f0a0-0000-7000-8000-${String(n).padStart(12, '0')}`
function task(number: number, title: string, extra: Partial<TaskItem> = {}) {
  return {
    id: id(number),
    number,
    title,
    type: 'feature',
    status: 'todo',
    priority: 'medium',
    severity: null,
    assignee_id: null,
    assignee_name: null,
    assignee_is_active: null,
    reviewer_id: null,
    reviewer_name: null,
    reviewer_is_active: null,
    requirement_id: null,
    phase_id: null,
    workstream_id: null,
    due_date: null,
    restriction_level: null,
    restriction_categories: [],
    ...extra,
  } as TaskItem
}
// In rank order.
const TASKS = [task(1, 'Invoice run'), task(2, 'Tax codes'), task(3, 'Bank feed')]
const MOVED = ok({} as components['schemas']['TaskRead'])
const error = (status: number) => failed(status, { code: 'x', message: '', details: {} })
const STALE = "This task's place had changed, so the backlog has been reloaded."
const OUT_OF_DATE =
  'The list changed since you loaded it. It now shows the latest; move the task again if you still need to.'

let wrapper: VueWrapper
let router: Router
function mountBacklog(tasks = TASKS, movable = true, openNumber: number | null = null) {
  wrapper = mount(TaskBacklog, {
    props: { projectKey: 'PMT', tasks, movable, openNumber },
    global: { plugins: [PrimeVue, router], stubs: { transition: false } },
    attachTo: document.body,
  })
  return wrapper
}

const rows = () => [...document.querySelectorAll<HTMLElement>('tbody tr[data-task-row]')]
// A row's ID, from its ID cell.
const idOf = (row: HTMLElement) => row.querySelector('.font-mono')!.textContent
const ids = () => rows().map(idOf)
const row = (displayId: string) => rows().find((r) => idOf(r) === displayId)!
const tabStops = () =>
  rows()
    .filter((r) => r.tabIndex === 0)
    .map(idOf)
const menuButton = () => document.querySelector<HTMLButtonElement>('button[aria-haspopup=menu]')
const menuItems = () => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')]
const alertText = () => document.querySelector('[role=alert]')?.textContent?.trim()

async function select(displayId: string) {
  row(displayId).click()
  await flushPromises()
}
async function openMenu() {
  menuButton()!.click()
  await flushPromises()
}
async function choose(label: string) {
  await openMenu()
  menuItems()
    .find((li) => li.textContent!.trim() === label)!
    .querySelector<HTMLElement>('[data-pc-section=itemcontent]')!
    .click()
  await flushPromises()
}
// What a drag ends in: PrimeVue's `row-reorder`, its indexes over the whole list and `value` the
// list reordered (checked in Chromium, S3-C19).
async function drop(from: number, to: number) {
  const value = [...TASKS]
  value.splice(to, 0, ...value.splice(from, 1))
  wrapper
    .findComponent(DataTable)
    .vm.$emit('row-reorder', { dragIndex: from, dropIndex: to, value })
  await flushPromises()
}
async function dismissAlert() {
  const button = document.querySelector<HTMLButtonElement>('[role=alert] button')!
  button.focus()
  button.click()
  await flushPromises()
}

beforeEach(async () => {
  router = await testRouter('/acme/projects/PMT/tasks/backlog?q=tax')
  stubResizeObserver()
  stubDialog()
  // jsdom lays nothing out: the virtual scroller, finding itself hidden (no `offsetParent`) and
  // with no room, would draw no rows. 480px is ten rows, more than any spec here lists.
  vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockReturnValue(document.body)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(480)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(960)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  document.documentElement.style.fontSize = ''
  document.body.innerHTML = ''
})
enableAutoUnmount(afterEach)

describe('TaskBacklog', () => {
  it('lists the tasks in the order given, with ID, title, assignee, status, and priority', async () => {
    mountBacklog([
      task(4, 'Invoice run', {
        status: 'blocked',
        priority: 'critical',
        assignee_name: 'Ana Ruiz',
      }),
      task(2, 'Tax codes', { priority: 'low' }),
    ])
    await flushPromises()

    expect(
      rows().map((r) => [...r.querySelectorAll('td')].slice(1).map((c) => c.textContent!.trim())),
    ).toEqual([
      ['PMT-TA-4', 'Invoice run', 'Ana Ruiz', 'Blocked', 'Critical'],
      ['PMT-TA-2', 'Tax codes', 'Unassigned', 'To do', 'Low'],
    ])
  })

  it('draws status and Critical or High priority as badges, with their icons (UI-FBK-5)', async () => {
    mountBacklog([task(1, 'Invoice run', { status: 'in_review', priority: 'high' })])
    await flushPromises()

    const badges = [...row('PMT-TA-1').querySelectorAll('span.border')]
    expect(badges.map((b) => [b.textContent, b.querySelector('svg') !== null])).toEqual([
      ['In review', true],
      ['High', true],
    ])
  })

  it('names the table and its scroll region "Backlog", the region in the Tab order (UI-TBL-1)', async () => {
    mountBacklog()
    await flushPromises()

    expect(document.querySelector('table')!.getAttribute('aria-label')).toBe('Backlog')
    const region = document.querySelector<HTMLElement>('[role=region]')!
    expect(region.getAttribute('aria-label')).toBe('Backlog')
    expect(region.tabIndex).toBe(0)
    expect(region.querySelector('table')).not.toBeNull()
  })

  it('names the drag handle column "Reorder", and has none when the user may not move', async () => {
    mountBacklog()
    await flushPromises()
    expect(document.querySelector('thead th')!.textContent).toBe('Reorder')
    wrapper.unmount()

    mountBacklog(TASKS, false)
    await flushPromises()

    expect([...document.querySelectorAll('thead th')].map((th) => th.textContent)).toEqual([
      'ID',
      'Title',
      'Assignee',
      'Status',
      'Priority',
    ])
    await select('PMT-TA-1')
    expect(menuButton()).toBeNull()
  })

  it('orders the columns ID, Title, Assignee, the handle first', async () => {
    mountBacklog()
    await flushPromises()

    expect([...document.querySelectorAll('thead th')].map((th) => th.textContent)).toEqual([
      'Reorder',
      'ID',
      'Title',
      'Assignee',
      'Status',
      'Priority',
    ])
  })

  it.each([
    ['critical', 'Critical'],
    ['high', 'High'],
    ['medium', 'Medium'],
    ['low', 'Low'],
  ] as const)('shows %s priority as a badge', async (priority, label) => {
    mountBacklog([task(1, 'Task 1', { priority })])
    await flushPromises()

    const badge = rows()[0]!.querySelector('td:last-child span.border')!
    expect([badge.textContent, badge.querySelector('svg') !== null]).toEqual([label, true])
  })

  it('draws the drag handle as a size-6 grip in a control-height square, text-text, filled on hover (R0j.8)', async () => {
    mountBacklog()
    await flushPromises()

    const handle = row('PMT-TA-1').querySelector('td span.cursor-grab')!
    expect([...handle.classList]).toEqual(
      expect.arrayContaining([
        'size-(--control-height)',
        'rounded-md',
        'text-text',
        'hover:bg-hover',
      ]),
    )
    expect([...handle.querySelector('svg')!.classList]).toContain('size-6')
  })

  it("links each ID to the task in the side panel, keeping the list's query (UI-SHL-11)", async () => {
    mountBacklog()
    await flushPromises()

    expect(row('PMT-TA-2').querySelector('a')!.getAttribute('href')).toBe(
      '/acme/projects/PMT/tasks/backlog?q=tax&open=TA-2',
    )
  })

  it('marks the open task\'s row: its ID current, "Open" by it, its title bold (DL-324)', async () => {
    mountBacklog(TASKS, true, 2)
    await flushPromises()

    const link = row('PMT-TA-2').querySelector('a')!
    expect(link.getAttribute('aria-current')).toBe('true')
    expect(link.parentElement!.textContent).toContain('Open')
    expect(row('PMT-TA-2').querySelector('.font-semibold')!.textContent).toBe('Tax codes')
    expect(row('PMT-TA-1').querySelector('a')!.getAttribute('aria-current')).toBeNull()
  })

  it("ends every title in an ellipsis only while a task is open, the whole title still its text (S3-C20's critique)", async () => {
    const titleOf = (id: string) =>
      [...row(id).querySelectorAll('span')].find((s) => s.textContent === 'Invoice run')!
    const open = mountBacklog(TASKS, true, 2)
    await flushPromises()
    expect(titleOf('PMT-TA-1').classList).toContain('truncate')
    open.unmount()

    mountBacklog(TASKS, true, null)
    await flushPromises()

    expect(titleOf('PMT-TA-1').classList).not.toContain('truncate')
  })

  describe('the selected row is the open task (DL-432)', () => {
    it('tells the page which task the user selected', async () => {
      const wrapper = mountBacklog()
      await flushPromises()

      row('PMT-TA-2').click()
      await flushPromises()

      expect(wrapper.emitted('select')).toEqual([[2]])
    })

    it('selects the task opened another way, without telling the page again', async () => {
      const wrapper = mountBacklog()
      await flushPromises()

      await wrapper.setProps({ openNumber: 3 })
      await flushPromises()

      expect(row('PMT-TA-3').getAttribute('aria-selected')).toBe('true')
      expect(wrapper.emitted('select')).toBeUndefined()
    })

    it("keeps the open task selected when its row is clicked again, and doesn't say it again", async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      mountBacklog(TASKS, true, 3)
      await flushPromises()
      await vi.runAllTimersAsync()

      row('PMT-TA-3').click()
      await flushPromises()
      await vi.runAllTimersAsync()

      expect(row('PMT-TA-3').getAttribute('aria-selected')).toBe('true')
      expect(document.querySelector('p[aria-live=polite]')!.textContent).toBe('')
      vi.useRealTimers()
    })

    it('opens the selected row again once its panel has closed, where selecting opens', async () => {
      const wrapper = mountBacklog()
      await wrapper.setProps({ opensOnSelect: true })
      await flushPromises()
      row('PMT-TA-2').click()
      await flushPromises()

      row('PMT-TA-2').click()
      await flushPromises()

      expect(wrapper.emitted('select')).toEqual([[2], [2]])
      expect(row('PMT-TA-2').getAttribute('aria-selected')).toBe('true')
    })

    it("doesn't announce a selection undone before it's said", async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      mountBacklog()
      await flushPromises()

      row('PMT-TA-2').click()
      await flushPromises()
      row('PMT-TA-2').click()
      await flushPromises()
      await vi.runAllTimersAsync()

      expect(row('PMT-TA-2').getAttribute('aria-selected')).not.toBe('true')
      expect(document.querySelector('p[aria-live=polite]')!.textContent).toBe('')
      vi.useRealTimers()
    })

    it('keeps the open task selected after a reload', async () => {
      const wrapper = mountBacklog(TASKS, true, 3)
      await flushPromises()

      await wrapper.setProps({ tasks: [...TASKS] })
      await flushPromises()

      expect(row('PMT-TA-3').getAttribute('aria-selected')).toBe('true')
    })
  })

  describe('one Tab stop in the rows (DL-372)', () => {
    it('is the first row at first, its ID link the only one after it (DL-266)', async () => {
      mountBacklog()
      await flushPromises()

      expect(tabStops()).toEqual(['PMT-TA-1'])
      expect(rows().map((r) => r.querySelector('a')!.tabIndex)).toEqual([0, -1, -1])
    })

    it('follows focus to the row focused', async () => {
      mountBacklog()
      await flushPromises()

      row('PMT-TA-3').focus()
      await flushPromises()

      expect(tabStops()).toEqual(['PMT-TA-3'])
    })

    it.each([
      ['above', 'PMT-TA-1', { first: 1, last: 3 }, 'PMT-TA-2'],
      ['below', 'PMT-TA-3', { first: 0, last: 2 }, 'PMT-TA-1'],
    ])(
      'falls back to the first drawn row once the focused one scrolls out of view, %s',
      async (_side, focused, drawn, stop) => {
        mountBacklog()
        await flushPromises()
        row(focused).focus()
        await flushPromises()

        // What the scroller reports when the focused row is no longer drawn.
        wrapper.findComponent(VirtualScroller).vm.$emit('scroll-index-change', drawn)
        await flushPromises()

        expect(tabStops()).toEqual([stop])
      },
    )

    it("stays on the focused row on Tab, not PrimeVue's selected row", async () => {
      mountBacklog()
      await flushPromises()
      await select('PMT-TA-1')
      row('PMT-TA-3').focus()
      await flushPromises()

      row('PMT-TA-3').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true }),
      )

      expect(tabStops()).toEqual(['PMT-TA-3'])
    })
  })

  it('gives the table its row count and each row its place in the whole list', async () => {
    mountBacklog()
    await flushPromises()

    expect(document.querySelector('table')!.getAttribute('aria-rowcount')).toBe('4')
    expect(document.querySelector('thead tr')!.getAttribute('aria-rowindex')).toBe('1')
    expect(rows().map((r) => r.getAttribute('aria-rowindex'))).toEqual(['2', '3', '4'])
  })

  it("sizes the scroller's rows from the root font size (UI-TOK-4)", async () => {
    document.documentElement.style.fontSize = '20px'
    mountBacklog()
    await flushPromises()

    expect(wrapper.findComponent(VirtualScroller).props('itemSize')).toBe(60)
  })

  it("announces the row selected, which a table row's aria-selected does not", async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    mountBacklog()
    await flushPromises()

    await select('PMT-TA-2')
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
    await flushPromises()

    expect(document.querySelector('[aria-live=polite]')!.textContent).toBe('PMT-TA-2 selected.')
  })

  it('announces the same row again when it is selected again (UI-FBK-2)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    mountBacklog()
    await flushPromises()
    await select('PMT-TA-2')
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
    await select('PMT-TA-2') // unselects
    await select('PMT-TA-2')

    // Cleared first, so the same words are a change a screen reader reads.
    expect(document.querySelector('[aria-live=polite]')!.textContent).toBe('')
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
    await flushPromises()
    expect(document.querySelector('[aria-live=polite]')!.textContent).toBe('PMT-TA-2 selected.')
  })

  it('marks the selected row selected, with the leading bar on its first cell, and no axe violations (UI-TOK-9)', async () => {
    mountBacklog()
    await flushPromises()

    await select('PMT-TA-2')

    expect(row('PMT-TA-2').getAttribute('aria-selected')).toBe('true')
    expect(row('PMT-TA-2').className).toContain('*:first:border-l-3')
    expect(row('PMT-TA-1').className).not.toContain('*:first:border-l-3')
    await expectNoA11yViolations(document.body)
  })

  describe('the Move menu (UI-SVR-6)', () => {
    it('shows Move only once a task is selected', async () => {
      mountBacklog()
      await flushPromises()
      expect(menuButton()).toBeNull()
      expect(document.body.textContent).not.toContain('Select a task to move it.')

      await select('PMT-TA-1')

      expect(menuButton()!.textContent!.trim()).toBe('Move PMT-TA-1')
    })

    it('names the selected task, and gives the first its reasons', async () => {
      mountBacklog()
      await flushPromises()
      await select('PMT-TA-1')

      await openMenu()

      expect(menuButton()!.textContent!.trim()).toBe('Move PMT-TA-1')
      expect(menuItems().map((li) => li.textContent!.trim())).toEqual([
        'Move to top (already first)',
        'Move up (already first)',
        'Move down',
        'Move to bottom',
        'Move after…',
      ])
    })

    it('gives the last its reasons', async () => {
      mountBacklog()
      await flushPromises()
      await select('PMT-TA-3')

      await openMenu()

      expect(menuItems().map((li) => li.textContent!.trim())).toEqual([
        'Move to top',
        'Move up',
        'Move down (already last)',
        'Move to bottom (already last)',
        'Move after…',
      ])
    })

    it.each([
      ['Move up', 'PMT-TA-3', { before_id: id(2) }, ['PMT-TA-1', 'PMT-TA-3', 'PMT-TA-2']],
      ['Move to top', 'PMT-TA-3', { before_id: id(1) }, ['PMT-TA-3', 'PMT-TA-1', 'PMT-TA-2']],
      ['Move down', 'PMT-TA-1', { after_id: id(2) }, ['PMT-TA-2', 'PMT-TA-1', 'PMT-TA-3']],
      ['Move to bottom', 'PMT-TA-1', {}, ['PMT-TA-2', 'PMT-TA-3', 'PMT-TA-1']],
    ])('%s on %s sends its neighbor, then moves the row', async (label, displayId, body, order) => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(MOVED)
      mountBacklog()
      await flushPromises()
      await select(displayId)

      await choose(label)

      // Where the list showed it, its neighbors there (DL-456).
      const seen = {
        'PMT-TA-1': { after_id: null, before_id: id(2), status: 'todo' },
        'PMT-TA-3': { after_id: id(2), before_id: null, status: 'todo' },
      }[displayId]
      expect(post.mock.calls[0]![1]).toEqual({
        params: { path: { key: 'PMT', number: Number(displayId.slice(-1)) } },
        body: { ...body, seen },
      })
      expect(ids()).toEqual(order)
      expect(document.activeElement).toBe(row(displayId))
    })

    it('Move after… offers the other tasks, then moves the row after the one chosen', async () => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(MOVED)
      mountBacklog()
      await flushPromises()
      await select('PMT-TA-1')

      await choose('Move after…')
      const dialog = document.querySelector('dialog[open]')!
      const picker = dialog.querySelector<HTMLSelectElement>('select')!
      expect(dialog.querySelector('h2')!.textContent).toBe('Move PMT-TA-1 after…')
      expect([...picker.options].map((o) => o.text)).toEqual([
        'PMT-TA-2 Tax codes',
        'PMT-TA-3 Bank feed',
      ])
      picker.value = id(3)
      picker.dispatchEvent(new Event('change'))
      dialog.querySelector('form')!.requestSubmit()
      await flushPromises()

      expect(post.mock.calls[0]![1]).toMatchObject({ body: { after_id: id(3) } })
      expect(ids()).toEqual(['PMT-TA-2', 'PMT-TA-3', 'PMT-TA-1'])
      expect(document.activeElement).toBe(row('PMT-TA-1'))
    })

    it('leaves the order as it was while the server has not answered', async () => {
      vi.spyOn(client, 'POST').mockReturnValue(new Promise(() => {}))
      mountBacklog()
      await flushPromises()
      await select('PMT-TA-3')

      await choose('Move to top')

      expect(ids()).toEqual(['PMT-TA-1', 'PMT-TA-2', 'PMT-TA-3'])
    })
  })

  describe('a drag (UI-SVR-5)', () => {
    it('sends the row now before it as the neighbor, then moves the row', async () => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(MOVED)
      mountBacklog()
      await flushPromises()

      await drop(0, 2)

      expect(post.mock.calls[0]![1]).toEqual({
        params: { path: { key: 'PMT', number: 1 } },
        body: { after_id: id(3), seen: { after_id: null, before_id: id(2), status: 'todo' } },
      })
      expect(ids()).toEqual(['PMT-TA-2', 'PMT-TA-3', 'PMT-TA-1'])
    })

    it('sends the row after it when dropped at the top', async () => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(MOVED)
      mountBacklog()
      await flushPromises()

      await drop(2, 0)

      expect(post.mock.calls[0]![1]).toMatchObject({ body: { before_id: id(1) } })
      expect(ids()).toEqual(['PMT-TA-3', 'PMT-TA-1', 'PMT-TA-2'])
    })

    it.each([
      [403, "You don't have permission to move this task.", ['refused']],
      [404, STALE, ['stale']],
      // Moved from a list out of date (DL-456): reloaded, saying so.
      [409, OUT_OF_DATE, ['stale']],
      [422, STALE, ['stale']],
      [500, "Couldn't move the task. Try again in a moment.", []],
    ])(
      'refused with %i: the order stays, the message shows, and the page is told',
      async (status, message, events) => {
        vi.spyOn(client, 'POST').mockResolvedValue(error(status))
        mountBacklog()
        await flushPromises()

        await drop(0, 2)

        expect(ids()).toEqual(['PMT-TA-1', 'PMT-TA-2', 'PMT-TA-3'])
        expect(alertText()).toBe(message)
        expect(['refused', 'stale'].filter((name) => wrapper.emitted(name))).toEqual(events)
      },
    )

    it('ignores a second drag while the first move waits for the server (UI-FRM-8)', async () => {
      const post = vi.spyOn(client, 'POST').mockReturnValue(new Promise(() => {}))
      mountBacklog()
      await flushPromises()
      await drop(0, 2)

      await drop(2, 0)

      expect(post).toHaveBeenCalledTimes(1)
    })

    it("says to check the connection when the server can't be reached", async () => {
      vi.spyOn(client, 'POST').mockRejectedValue(new TypeError('Failed to fetch'))
      mountBacklog()
      await flushPromises()

      await drop(0, 2)

      expect(alertText()).toBe("Couldn't move the task. Check your connection and try again.")
    })
  })

  describe('after a failure', () => {
    it("puts focus back on the dragged row when it's dismissed", async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(error(500))
      mountBacklog()
      await flushPromises()
      await drop(0, 2)

      await dismissAlert()

      expect(document.activeElement).toBe(row('PMT-TA-1'))
      // Said too (UI-FBK-13, DL-448).
      await vi.waitFor(() =>
        expect(
          [...document.querySelectorAll('[aria-live=polite]')].map((p) => p.textContent!.trim()),
        ).toContain('Alert dismissed'),
      )
    })

    it('puts focus back on the Move menu after a menu move', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(error(500))
      mountBacklog()
      await flushPromises()
      await select('PMT-TA-3')
      await choose('Move up')

      await dismissAlert()

      expect(document.activeElement).toBe(menuButton())
    })

    it('puts focus on the heading when a reload took the right to move', async () => {
      const heading = vi.spyOn(routeFocus, 'focusHeading').mockResolvedValue()
      vi.spyOn(client, 'POST').mockResolvedValue(error(403))
      mountBacklog()
      await flushPromises()
      await select('PMT-TA-3')
      await choose('Move up')
      await wrapper.setProps({ movable: false })
      await flushPromises()
      expect(document.activeElement).toBe(document.querySelector('[role=alert]'))
      await expectNoA11yViolations(document.body)

      await dismissAlert()

      expect(heading).toHaveBeenCalled()
    })

    it('puts focus on the heading when a reload took the selection, and Move', async () => {
      const heading = vi.spyOn(routeFocus, 'focusHeading').mockResolvedValue()
      vi.spyOn(client, 'POST').mockResolvedValue(error(404))
      mountBacklog()
      await flushPromises()
      await select('PMT-TA-3')
      await choose('Move up')
      await wrapper.setProps({ tasks: [...TASKS] })
      await flushPromises()

      await dismissAlert()

      expect(menuButton()).toBeNull()
      expect(heading).toHaveBeenCalled()
    })

    it('puts focus on the heading when a reload took Move while its dialog was open', async () => {
      const heading = vi.spyOn(routeFocus, 'focusHeading').mockResolvedValue()
      mountBacklog()
      await flushPromises()
      await select('PMT-TA-1')
      await choose('Move after…')
      await wrapper.setProps({ tasks: [...TASKS] })
      await flushPromises()

      const cancel = [...document.querySelectorAll<HTMLElement>('dialog[open] button')].find(
        (b) => b.textContent!.trim() === 'Cancel',
      )!
      cancel.click()
      await flushPromises()

      expect(menuButton()).toBeNull()
      expect(heading).toHaveBeenCalled()
    })

    it('puts focus on the message when a reload takes the dragged row', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(error(404))
      mountBacklog()
      await flushPromises()
      row('PMT-TA-1').focus()
      await drop(0, 2)

      await wrapper.setProps({ tasks: [task(2, 'Tax codes'), task(3, 'Bank feed')] })
      await flushPromises()

      expect(document.activeElement).toBe(document.querySelector('[role=alert]'))
    })

    it('draws a reload afresh, unselected, and keeps the message', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(error(404))
      mountBacklog()
      await flushPromises()
      await select('PMT-TA-3')
      await choose('Move up')

      await wrapper.setProps({ tasks: [task(3, 'Bank feed'), task(1, 'Invoice run')] })
      await flushPromises()

      expect(ids()).toEqual(['PMT-TA-3', 'PMT-TA-1'])
      expect(document.querySelector('tr[aria-selected=true]')).toBeNull()
      expect(alertText()).toBe(STALE)
    })
  })
})

describe('TaskBacklog: sortable columns (S4-C15)', () => {
  const headers = () => [...document.querySelectorAll<HTMLElement>('thead th')]

  it('has plain headers, none sortable, without a sort', async () => {
    mountBacklog()
    await flushPromises()

    expect(document.querySelectorAll('thead th button')).toHaveLength(0)
    expect(document.querySelectorAll('thead th[aria-sort]')).toHaveLength(0)
    expect(headers().map((th) => th.textContent!.trim())).toEqual([
      'Reorder',
      'ID',
      'Title',
      'Assignee',
      'Status',
      'Priority',
    ])
  })

  it('makes every column but the handle one sort button, its name once, aria-sort on its header', async () => {
    wrapper = mount(TaskBacklog, {
      props: { projectKey: 'PMT', tasks: TASKS, movable: false, sort: '-priority' },
      global: { plugins: [PrimeVue, router], stubs: { transition: false } },
      attachTo: document.body,
    })
    await flushPromises()

    expect(headers().map((th) => [th.textContent!.trim(), th.getAttribute('aria-sort')])).toEqual([
      ['ID', 'none'],
      ['Title', 'none'],
      ['Assignee', 'none'],
      ['Status', 'none'],
      ['Priority', 'descending'],
    ])
    expect(headers().every((th) => th.querySelectorAll('button').length === 1)).toBe(true)
    await expectNoA11yViolations(wrapper)

    headers()
      .find((th) => th.textContent!.trim() === 'Priority')!
      .querySelector('button')!
      .click()
    headers()
      .find((th) => th.textContent!.trim() === 'Title')!
      .querySelector('button')!
      .click()
    await wrapper.setProps({ sort: 'priority' })
    headers()
      .find((th) => th.textContent!.trim() === 'Priority')!
      .querySelector('button')!
      .click()

    // Descending, again: Manual; unsorted Title: ascending; ascending, again: descending.
    expect(wrapper.emitted('sort')).toEqual([[''], ['title'], ['-priority']])
  })
})
