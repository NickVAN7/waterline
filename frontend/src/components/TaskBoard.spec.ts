import { Kanban } from '@svar-ui/vue-kanban'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { client } from '@/api/client'
import * as routeFocus from '@/app/routeFocus'
import type { components } from '@/api/schema'
import { ANNOUNCE_DELAY_MS } from '@/composables/useFormErrors'
import { expectNoA11yViolations } from '@/test/a11y'
import { failed, ok } from '@/test/api'
import { stubDialog, stubResizeObserver } from '@/test/overlay'

import TaskBoard from './TaskBoard.vue'

type TaskItem = components['schemas']['TaskItem']
type TaskStatus = components['schemas']['TaskStatus']

const id = (n: number) => `0190f0a0-0000-7000-8000-${String(n).padStart(12, '0')}`
function task(number: number, title: string, status: TaskStatus, extra: Partial<TaskItem> = {}) {
  return {
    id: id(number),
    number,
    title,
    type: 'feature',
    status,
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
// In rank order: TA-1, TA-2, TA-4 to do; TA-3 in progress; TA-5 cancelled (not on the board).
const TASKS = [
  task(1, 'Invoice run', 'todo'),
  task(2, 'Tax codes', 'todo'),
  task(3, 'Bank feed', 'in_progress'),
  task(4, 'Credit notes', 'todo'),
  task(5, 'Old import', 'cancelled'),
]
const moved = (status: TaskStatus) => ok({ status } as components['schemas']['TaskRead'])
const FORBIDDEN = failed(403, { code: 'forbidden', message: '', details: {} })
const STALE = "This task's place had changed, so the board has been reloaded."

let wrapper: VueWrapper
function mountBoard(tasks = TASKS, movable = true) {
  wrapper = mount(TaskBoard, {
    props: { projectKey: 'PMT', tasks, movable },
    global: { plugins: [PrimeVue], stubs: { transition: false } },
    attachTo: document.body,
  })
  return wrapper
}

const columnTitles = () =>
  [...document.querySelectorAll('.wx-column .wx-title')].map((h) => h.textContent)
const column = (title: string) =>
  [...document.querySelectorAll<HTMLElement>('.wx-column')].find(
    (c) => c.querySelector('.wx-title')!.textContent === title,
  )!
const inColumn = (title: string) =>
  [...column(title).querySelectorAll('[role=button][aria-label]')].map(
    (card) => card.getAttribute('aria-label')!.split(' ')[0],
  )
const card = (displayId: string) =>
  [...document.querySelectorAll<HTMLElement>('article[role=button]')].find((c) =>
    c.getAttribute('aria-label')!.startsWith(`${displayId} `),
  )!
const menuButton = (name: RegExp) =>
  [...document.querySelectorAll<HTMLButtonElement>('button[aria-haspopup=menu]')].find((b) =>
    name.test(b.textContent!.trim()),
  )!
const menuItems = () => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')]
const live = () => document.querySelector('[aria-live=polite]')!.textContent
// A badge on the card, by its text: its tone (from its fill) and whether it has its icon.
function badge(displayId: string, text: string) {
  const found = [...card(displayId).querySelectorAll<HTMLElement>('span.border')].find(
    (b) => b.textContent === text,
  )!
  const tone = [...found.classList].find((c) => c.startsWith('bg-tone-'))!.split('-')[2]
  return { tone, icon: found.querySelector('svg') !== null }
}

// As a real click does, the dismiss button takes focus first.
async function dismissAlert() {
  const button = document.querySelector<HTMLButtonElement>('[role=alert] button')!
  button.focus()
  button.click()
  await flushPromises()
}
async function select(displayId: string) {
  card(displayId).click()
  await flushPromises()
}
async function choose(button: RegExp, label: string) {
  menuButton(button).click()
  await flushPromises()
  menuItems()
    .find((li) => li.textContent!.trim() === label)!
    .querySelector<HTMLElement>('[data-pc-section=itemcontent]')!
    .click()
  await flushPromises()
}
// What SVAR's drag ends in: its own `move-card`, through the wrapper's intercept.
async function drop(displayId: string, column: TaskStatus, before?: string) {
  const kanban = wrapper.findComponent(Kanban).vm as unknown as {
    exec: (action: string, data: object) => void
  }
  kanban.exec('move-card', { id: card(displayId).dataset.id!.slice(1), column, before })
  await flushPromises()
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  stubResizeObserver()
  stubDialog()
})
afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})
enableAutoUnmount(afterEach)

describe('TaskBoard', () => {
  it('has the five board columns in order, Cancelled left off (DL-346)', async () => {
    mountBoard()
    await flushPromises()

    expect(columnTitles()).toEqual(['To do', 'In progress', 'Blocked', 'In review', 'Done'])
    expect(document.body.textContent).not.toContain('Old import')
  })

  it("puts each task in its status's column, in rank order (design-doc §6)", async () => {
    mountBoard()
    await flushPromises()

    expect(inColumn('To do')).toEqual(['PMT-TA-1', 'PMT-TA-2', 'PMT-TA-4'])
    expect(inColumn('In progress')).toEqual(['PMT-TA-3'])
    expect(inColumn('Done')).toEqual([])
  })

  it('names each card with its ID, title, column, priority, severity, and assignee', async () => {
    mountBoard([
      task(1, 'Invoice run', 'todo', {
        priority: 'critical',
        type: 'bug',
        severity: 's1',
        assignee_name: 'Ana Ruiz',
      }),
      task(2, 'Tax codes', 'todo'),
    ])
    await flushPromises()

    expect(card('PMT-TA-1').getAttribute('aria-label')).toBe(
      'PMT-TA-1 Invoice run. To do. Critical priority. Severity S1. Assigned to Ana Ruiz',
    )
    expect(card('PMT-TA-2').getAttribute('aria-label')).toBe(
      'PMT-TA-2 Tax codes. To do. Unassigned',
    )
  })

  it("says a card is selected in its name, and only the selected card's", async () => {
    mountBoard()
    await flushPromises()
    await select('PMT-TA-1')

    await select('PMT-TA-2')

    expect(card('PMT-TA-2').getAttribute('aria-label')).toBe(
      'PMT-TA-2 Tax codes. To do. Unassigned. Selected',
    )
    expect(card('PMT-TA-1').getAttribute('aria-label')).toBe(
      'PMT-TA-1 Invoice run. To do. Unassigned',
    )
  })

  it('describes the board: how to move a card without a drag (UI-SVR-4)', async () => {
    mountBoard()
    await flushPromises()

    const region = document.querySelector('[role=region]')!
    expect(
      document
        .getElementById(region.getAttribute('aria-describedby')!)!
        .textContent!.replace(/\s+/g, ' ')
        .trim(),
    ).toBe(
      'Select a task with Enter or Space, then change its status, move it, or open it with Change status, Move, and Open.',
    )
  })

  it('keeps the instructions for screen readers only', async () => {
    mountBoard()
    await flushPromises()

    const region = document.querySelector('[role=region]')!
    const description = document.getElementById(region.getAttribute('aria-describedby')!)!
    expect(description.classList).toContain('sr-only')
  })

  it('describes the board to a reader as how to open a card, and follows the right', async () => {
    mountBoard(TASKS, false)
    await flushPromises()
    const region = document.querySelector('[role=region]')!
    const description = () =>
      document.getElementById(region.getAttribute('aria-describedby')!)!.textContent!.trim()
    expect(description()).toBe('Select a task with Enter or Space, then open it with Open.')

    await wrapper.setProps({ movable: true })
    await flushPromises()

    expect(description()).toContain('change its status, move it, or open it')
  })

  describe('selecting opens, at split widths (DL-432)', () => {
    it('opens the card selected, with no Open button, and says so', async () => {
      mountBoard()
      await flushPromises()
      await wrapper.setProps({ opensOnSelect: true })
      await flushPromises()

      await select('PMT-TA-2')

      expect(wrapper.emitted('open')).toEqual([[2]])
      const buttons = [...document.querySelectorAll('button')].map((b) => b.textContent!.trim())
      expect(buttons.some((b) => b.startsWith('Open'))).toBe(false)
      const region = document.querySelector('[role=region]')!
      expect(document.getElementById(region.getAttribute('aria-describedby')!)!.textContent).toBe(
        'Select a task with Enter or Space to open it; change its status or move it with Change status and Move.',
      )
    })

    it('has no toolbar for a reader there: selecting is how a card opens', async () => {
      mountBoard(TASKS, false)
      await flushPromises()
      await wrapper.setProps({ opensOnSelect: true })
      await flushPromises()

      // The move picker's dialog is there, closed, with its own Move button.
      const ours = [...document.querySelectorAll('button:not(dialog *)')].filter((b) =>
        /^(Open|Change status|Move)/.test(b.textContent!.trim()),
      )
      expect(ours).toEqual([])
      await select('PMT-TA-1')
      expect(wrapper.emitted('open')).toEqual([[1]])
    })

    it('selects the card opened another way, without opening it again', async () => {
      mountBoard()
      await flushPromises()
      await wrapper.setProps({ opensOnSelect: true, openNumber: 3 })
      await flushPromises()

      expect(card('PMT-TA-3').classList).toContain('wl-selected')
      expect(wrapper.emitted('open')).toBeUndefined()
    })

    it('moves focus from Open to the selected card when crossing to split widths takes Open away', async () => {
      mountBoard()
      await flushPromises()
      await select('PMT-TA-2')
      const open = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
        (b) => b.textContent!.trim() === 'Open PMT-TA-2',
      )!
      open.focus()

      await wrapper.setProps({ opensOnSelect: true })
      await flushPromises()

      expect(document.activeElement).toBe(card('PMT-TA-2'))
    })

    it('opens the selected card again once its panel has closed', async () => {
      mountBoard()
      await flushPromises()
      await wrapper.setProps({ opensOnSelect: true })
      await select('PMT-TA-2')
      await wrapper.setProps({ openNumber: 2 })
      await flushPromises()
      await wrapper.setProps({ openNumber: null })
      await flushPromises()

      await select('PMT-TA-2')

      expect(wrapper.emitted('open')).toEqual([[2], [2]])
    })

    it('keeps the open card selected when SVAR clears the selection (a click on the background)', async () => {
      mountBoard()
      await flushPromises()
      await wrapper.setProps({ openNumber: 3 })
      await flushPromises()
      const kanban = wrapper.findComponent(Kanban).vm as unknown as {
        exec: (action: string, data: object) => void
      }

      kanban.exec('select-card', { id: null })
      await flushPromises()

      expect(card('PMT-TA-3').classList).toContain('wl-selected')
    })

    it('keeps the open card selected after a reload', async () => {
      mountBoard()
      await flushPromises()
      await wrapper.setProps({ openNumber: 3 })
      await flushPromises()

      await wrapper.setProps({ tasks: [...TASKS] })
      await flushPromises()

      expect(card('PMT-TA-3').classList).toContain('wl-selected')
    })
  })

  it("puts its toolbar where the page says (the filters' line, DL-433)", async () => {
    const target = document.createElement('div')
    target.id = 'task-actions'
    document.body.append(target)
    mountBoard()
    await flushPromises()
    await wrapper.setProps({ actionsTo: '#task-actions' })
    await flushPromises()

    expect(target.querySelector('button[aria-haspopup=menu]')).not.toBeNull()
    expect(wrapper.element.querySelector('button[aria-haspopup=menu]')).toBeNull()
  })

  it("lets its columns share the page's width (DL-433)", async () => {
    mountBoard()
    await flushPromises()

    expect(
      (wrapper.findComponent(Kanban).props() as { render: { fixedColumnWidth: boolean } }).render,
    ).toEqual({ fixedColumnWidth: false })
  })

  it('keeps focus on a card as it is selected', async () => {
    mountBoard()
    await flushPromises()
    card('PMT-TA-2').focus()

    await select('PMT-TA-2')

    expect(document.activeElement).toBe(card('PMT-TA-2'))
  })

  it('forgets the selection when the page reloads the tasks', async () => {
    mountBoard()
    await flushPromises()
    await select('PMT-TA-2')

    await wrapper.setProps({ tasks: [...TASKS] })
    await flushPromises()

    expect(menuButton(/^Move$/).getAttribute('aria-disabled')).toBe('true')
    expect(card('PMT-TA-2').classList).not.toContain('wl-selected')
  })

  it.each([
    ['critical', 'Critical', 'danger'],
    ['high', 'High', 'warning'],
  ] as const)('marks %s priority with a badge', async (priority, label, tone) => {
    mountBoard([task(1, 'Invoice run', 'todo', { priority })])
    await flushPromises()

    expect(badge('PMT-TA-1', label)).toEqual({
      tone,
      icon: true,
    })
  })

  it.each(['medium', 'low'] as const)(
    'leaves %s priority unmarked on the card',
    async (priority) => {
      mountBoard([task(1, 'Invoice run', 'todo', { priority })])
      await flushPromises()

      expect(card('PMT-TA-1').textContent).toBe('PMT-TA-1Invoice runUnassigned')
    },
  )

  it("shows a bug's severity, read as Severity S2", async () => {
    mountBoard([task(1, 'Invoice run', 'todo', { type: 'bug', severity: 's2' })])
    await flushPromises()

    expect(card('PMT-TA-1').textContent).toContain('Severity S2')
    expect(badge('PMT-TA-1', 'Severity S2')).toEqual({ tone: 'warning', icon: true })
  })

  it('is a region named Task board with no axe violations, a card selected', async () => {
    mountBoard()
    await flushPromises()
    await select('PMT-TA-2')
    // axe waits on its own timers.
    vi.useRealTimers()

    expect(document.querySelector('[role=region]')!.getAttribute('aria-label')).toBe('Task board')
    await expectNoA11yViolations(document.body)
  })

  it('marks the selected card and announces it (UI-SVR-4, UI-TOK-9)', async () => {
    mountBoard()
    await flushPromises()

    await select('PMT-TA-2')
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
    await flushPromises()

    expect(card('PMT-TA-2').classList).toContain('wl-selected')
    expect(card('PMT-TA-1').classList).not.toContain('wl-selected')
    expect(live()).toBe('PMT-TA-2 selected.')
  })

  it.each([/^Change status$/, /^Move$/])(
    'blocks the %s menu, saying why, until a card is selected (UI-TOK-10)',
    async (name) => {
      mountBoard()
      await flushPromises()

      const button = menuButton(name)
      expect(button.getAttribute('aria-disabled')).toBe('true')
      expect(document.getElementById(button.getAttribute('aria-describedby')!)!.textContent).toBe(
        'Select a task to move or open it.',
      )
    },
  )

  it('has no menus on a board the user may not change, but selects and opens a card (DL-431)', async () => {
    mountBoard(TASKS, false)
    await flushPromises()
    expect(document.querySelector('button[aria-haspopup=menu]')).toBeNull()
    const open = () =>
      [...document.querySelectorAll('button')].find((b) =>
        b.textContent!.trim().startsWith('Open'),
      )!
    expect(open().getAttribute('aria-disabled')).toBe('true')
    expect(document.getElementById(open().getAttribute('aria-describedby')!)!.textContent).toBe(
      'Select a task to open it.',
    )

    await select('PMT-TA-2')
    open().click()

    expect(open().textContent!.trim()).toBe('Open PMT-TA-2')
    expect(wrapper.emitted('open')).toEqual([[2]])
    // axe waits on its own timers.
    vi.useRealTimers()
    await expectNoA11yViolations(document.body)
  })

  it("refuses a reader's drop, and stops a drag before SVAR starts one", async () => {
    const post = vi.spyOn(client, 'POST')
    mountBoard(TASKS, false)
    await flushPromises()

    await drop('PMT-TA-2', 'in_progress')
    const down = new PointerEvent('pointerdown', { bubbles: true, cancelable: true })
    const reached = vi.fn()
    card('PMT-TA-2').addEventListener('pointerdown', reached)
    card('PMT-TA-2').dispatchEvent(down)

    expect(post).not.toHaveBeenCalled()
    expect(inColumn('In progress')).not.toContain('PMT-TA-2')
    expect(reached).not.toHaveBeenCalled()
  })

  it('adds no card on a double-click in a column (tasks are made elsewhere)', async () => {
    mountBoard()
    await flushPromises()
    const before = document.querySelectorAll('article[role=button]').length
    const kanban = wrapper.findComponent(Kanban).vm as unknown as {
      exec: (action: string, data: object) => void
    }

    kanban.exec('add-card', { card: { label: 'New card', status: 'todo' } })
    await flushPromises()

    expect(document.querySelectorAll('article[role=button]')).toHaveLength(before)
  })

  it('marks the card open in the panel, in its words and as current, keeping the selection (DL-324)', async () => {
    mountBoard()
    await flushPromises()
    await select('PMT-TA-2')

    await wrapper.setProps({ openNumber: 2 })
    await flushPromises()

    expect(card('PMT-TA-2').textContent).toContain('Open')
    expect(card('PMT-TA-2').querySelector('.font-semibold')!.textContent).toBe('Tax codes')
    expect(card('PMT-TA-2').getAttribute('aria-current')).toBe('true')
    expect(card('PMT-TA-1').hasAttribute('aria-current')).toBe(false)
    // The selection the Open button acted on stays.
    expect(card('PMT-TA-2').classList).toContain('wl-selected')

    await wrapper.setProps({ openNumber: null })
    await flushPromises()
    expect(card('PMT-TA-2').hasAttribute('aria-current')).toBe(false)
    expect(card('PMT-TA-2').querySelector('.font-semibold')).toBeNull()
    expect(card('PMT-TA-2').classList).toContain('wl-selected')
  })

  it('opens the selected card for those who may move it too', async () => {
    mountBoard()
    await flushPromises()
    await select('PMT-TA-1')

    ;[...document.querySelectorAll('button')]
      .find((b) => b.textContent!.trim() === 'Open PMT-TA-1')!
      .click()

    expect(wrapper.emitted('open')).toEqual([[1]])
  })

  describe('a drop', () => {
    it.each([
      [
        'before a card in another column',
        'in_progress',
        'PMT-TA-3',
        { before_id: id(3), status: 'in_progress' },
        'In progress',
        ['PMT-TA-2', 'PMT-TA-3'],
      ],
      [
        'at the end of another column',
        'in_progress',
        undefined,
        { after_id: id(3), status: 'in_progress' },
        'In progress',
        ['PMT-TA-3', 'PMT-TA-2'],
      ],
      ['in an empty column', 'done', undefined, { status: 'done' }, 'Done', ['PMT-TA-2']],
      [
        'at the end of its own column',
        'todo',
        undefined,
        { after_id: id(4) },
        'To do',
        ['PMT-TA-1', 'PMT-TA-4', 'PMT-TA-2'],
      ],
    ] as const)(
      '%s asks the server first, then moves the card',
      async (_, status, beforeCard, body, title, after) => {
        const post = vi.spyOn(client, 'POST').mockResolvedValue(moved(status))
        mountBoard()
        await flushPromises()

        await drop(
          'PMT-TA-2',
          status,
          beforeCard ? card(beforeCard).dataset.id!.slice(1) : undefined,
        )

        expect(post).toHaveBeenCalledWith('/api/projects/{key}/tasks/{number}/move', {
          params: { path: { key: 'PMT', number: 2 } },
          body,
        })
        expect(inColumn(title)).toEqual(after)
      },
    )

    it('leaves the card where it was while the server is asked (UI-SVR-5)', async () => {
      let answer: (value: never) => void = () => {}
      vi.spyOn(client, 'POST').mockReturnValue(new Promise((resolve) => (answer = resolve)))
      mountBoard()
      await flushPromises()

      await drop('PMT-TA-2', 'done')

      expect(inColumn('To do')).toEqual(['PMT-TA-1', 'PMT-TA-2', 'PMT-TA-4'])
      expect(inColumn('Done')).toEqual([])
      answer(moved('done'))
      await flushPromises()
      expect(inColumn('Done')).toEqual(['PMT-TA-2'])
    })

    it('leaves the card where it was after a refusal (UI-SVR-5)', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(FORBIDDEN)
      mountBoard()
      await flushPromises()

      await drop('PMT-TA-2', 'done')

      expect(inColumn('To do')).toEqual(['PMT-TA-1', 'PMT-TA-2', 'PMT-TA-4'])
      expect(inColumn('Done')).toEqual([])
      expect(document.querySelector('[role=alert]')!.textContent).toContain(
        "You can't move PMT-TA-2 to Done.",
      )
    })
  })

  describe('the status menu', () => {
    it("lists the board's columns for the selected card, its own marked current (DL-395)", async () => {
      mountBoard()
      await flushPromises()
      await select('PMT-TA-3')

      const button = menuButton(/^Change status$/)
      expect(button.getAttribute('aria-label')).toBe('Change status of PMT-TA-3')
      button.click()
      await flushPromises()

      expect(menuItems().map((li) => li.textContent!.trim())).toEqual([
        'To do',
        'In progress (current)',
        'Blocked',
        'In review',
        'Done',
      ])
      expect(menuItems()[1]!.getAttribute('aria-disabled')).toBe('true')
    })

    it('moves the card to the end of that column once the server agrees, keeping focus on it', async () => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(moved('in_progress'))
      mountBoard()
      await flushPromises()
      await select('PMT-TA-1')

      await choose(/^Change status$/, 'In progress')
      vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
      await flushPromises()

      expect(post).toHaveBeenCalledWith('/api/projects/{key}/tasks/{number}/move', {
        params: { path: { key: 'PMT', number: 1 } },
        body: { status: 'in_progress' },
      })
      expect(inColumn('In progress')).toEqual(['PMT-TA-3', 'PMT-TA-1'])
      expect(inColumn('To do')).toEqual(['PMT-TA-2', 'PMT-TA-4'])
      expect(document.activeElement).toBe(card('PMT-TA-1'))
      expect(live()).toBe('PMT-TA-1 moved to In progress.')
      expect(card('PMT-TA-1').getAttribute('aria-label')).toBe(
        'PMT-TA-1 Invoice run. In progress. Unassigned. Selected',
      )
    })

    it('marks the new column current when reopened after a move', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(moved('in_progress'))
      mountBoard()
      await flushPromises()
      await select('PMT-TA-1')
      await choose(/^Change status$/, 'In progress')

      menuButton(/^Change status$/).click()
      await flushPromises()

      expect(menuItems().map((li) => li.textContent!.trim())).toContain('In progress (current)')
      expect(menuItems().map((li) => li.textContent!.trim())).toContain('To do')
    })
  })

  describe('the Move menu', () => {
    it.each([
      ['Move to top', 'PMT-TA-4', 4, { before_id: id(1) }, ['PMT-TA-4', 'PMT-TA-1', 'PMT-TA-2']],
      ['Move up', 'PMT-TA-4', 4, { before_id: id(2) }, ['PMT-TA-1', 'PMT-TA-4', 'PMT-TA-2']],
      ['Move down', 'PMT-TA-1', 1, { after_id: id(2) }, ['PMT-TA-2', 'PMT-TA-1', 'PMT-TA-4']],
      ['Move to bottom', 'PMT-TA-1', 1, { after_id: id(4) }, ['PMT-TA-2', 'PMT-TA-4', 'PMT-TA-1']],
    ] as const)(
      '%s asks the server, then moves the card within its column',
      async (label, displayId, number, body, after) => {
        const post = vi.spyOn(client, 'POST').mockResolvedValue(moved('todo'))
        mountBoard()
        await flushPromises()
        await select(displayId)

        await choose(/^Move PMT-TA-\d$/, label)

        expect(post).toHaveBeenCalledWith('/api/projects/{key}/tasks/{number}/move', {
          params: { path: { key: 'PMT', number } },
          body,
        })
        expect(inColumn('To do')).toEqual(after)
        expect(document.activeElement).toBe(card(displayId))
      },
    )

    it('makes a second move from where the first one put the card', async () => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(moved('todo'))
      mountBoard()
      await flushPromises()
      await select('PMT-TA-4')
      await choose(/^Move PMT-TA-4$/, 'Move to top')

      menuButton(/^Move PMT-TA-4$/).click()
      await flushPromises()
      const disabled = menuItems()
        .filter((li) => li.getAttribute('aria-disabled') === 'true')
        .map((li) => li.textContent!.trim())
      expect(disabled).toEqual(['Move to top (already first)', 'Move up (already first)'])
      menuItems()
        .find((li) => li.textContent!.trim() === 'Move down')!
        .querySelector<HTMLElement>('[data-pc-section=itemcontent]')!
        .click()
      await flushPromises()

      expect(post).toHaveBeenLastCalledWith('/api/projects/{key}/tasks/{number}/move', {
        params: { path: { key: 'PMT', number: 4 } },
        body: { after_id: id(1) },
      })
      expect(inColumn('To do')).toEqual(['PMT-TA-1', 'PMT-TA-4', 'PMT-TA-2'])
    })

    it.each([
      ['PMT-TA-1', ['Move to top (already first)', 'Move up (already first)']],
      ['PMT-TA-4', ['Move down (already last)', 'Move to bottom (already last)']],
      ['PMT-TA-3', ['Move to top (already first)', 'Move after… (no other task in this column)']],
    ])("disables the moves %s's place rules out, saying why", async (displayId, blocked) => {
      mountBoard()
      await flushPromises()
      await select(displayId)

      menuButton(/^Move PMT-TA-\d$/).click()
      await flushPromises()

      const disabled = menuItems()
        .filter((li) => li.getAttribute('aria-disabled') === 'true')
        .map((li) => li.textContent!.trim())
      expect(disabled).toEqual(expect.arrayContaining(blocked))
    })

    it('Move after… offers the column’s other cards and places it after the one chosen', async () => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(moved('todo'))
      mountBoard()
      await flushPromises()
      await select('PMT-TA-1')

      await choose(/^Move PMT-TA-1$/, 'Move after…')
      const picker = document.querySelector<HTMLSelectElement>('#move-picker')!
      expect([...picker.options].map((o) => o.textContent)).toEqual([
        'PMT-TA-2 Tax codes',
        'PMT-TA-4 Credit notes',
      ])
      picker.value = id(4)
      picker.dispatchEvent(new Event('change'))
      document.querySelector('dialog form')!.dispatchEvent(new Event('submit'))
      await flushPromises()

      expect(post).toHaveBeenCalledWith('/api/projects/{key}/tasks/{number}/move', {
        params: { path: { key: 'PMT', number: 1 } },
        body: { after_id: id(4) },
      })
      expect(inColumn('To do')).toEqual(['PMT-TA-2', 'PMT-TA-4', 'PMT-TA-1'])
    })
  })

  describe('a refused move', () => {
    it.each([
      [403, FORBIDDEN, "You don't have permission to move this task.", ['refused']],
      [404, failed(404, { code: 'not_found', message: '', details: {} }), STALE, ['stale']],
      [
        422,
        failed(422, { code: 'validation_error', message: 'The request is invalid.', details: {} }),
        STALE,
        ['stale'],
      ],
      [
        500,
        failed(500, { code: 'internal_error', message: '', details: {} }),
        "Couldn't move the task. Try again in a moment.",
        [],
      ],
    ] as const)(
      '(%s) moves nothing, says why, and tells the page',
      async (_, answer, message, events) => {
        vi.spyOn(client, 'POST').mockResolvedValue(answer)
        mountBoard()
        await flushPromises()
        await select('PMT-TA-4')

        await choose(/^Move PMT-TA-4$/, 'Move up')

        expect(inColumn('To do')).toEqual(['PMT-TA-1', 'PMT-TA-2', 'PMT-TA-4'])
        expect(document.querySelector('[role=alert]')!.textContent).toContain(message)
        expect(['refused', 'stale'].filter((name) => wrapper.emitted(name))).toEqual(events)
      },
    )

    it('says a lost connection is the reason', async () => {
      vi.spyOn(client, 'POST').mockRejectedValue(new TypeError('Failed to fetch'))
      mountBoard()
      await flushPromises()
      await select('PMT-TA-4')

      await choose(/^Move PMT-TA-4$/, 'Move up')

      expect(document.querySelector('[role=alert]')!.textContent).toContain(
        "Couldn't move the task. Check your connection and try again.",
      )
    })

    it.each([
      ['the Move menu', /^Move PMT-TA-4$/, 'Move up'],
      ['Change status', /^Change status$/, 'Done'],
    ])(
      'dismissing the message returns focus to %s, where the move came from (UI-FBK-13)',
      async (_, button, item) => {
        vi.spyOn(client, 'POST').mockResolvedValue(FORBIDDEN)
        mountBoard()
        await flushPromises()
        await select('PMT-TA-4')
        await choose(button, item)

        await dismissAlert()

        expect(document.querySelector('[role=alert]')).toBeNull()
        expect(document.activeElement).toBe(menuButton(button))
        // Said too (UI-FBK-13, DL-448).
        await vi.waitFor(() =>
          expect(
            [...document.querySelectorAll('[aria-live=polite]')].map((p) => p.textContent!.trim()),
          ).toContain('Alert dismissed'),
        )
      },
    )

    it("dismissing a refused drag's message returns focus to the card", async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(FORBIDDEN)
      mountBoard()
      await flushPromises()
      await drop('PMT-TA-2', 'done')

      await dismissAlert()

      expect(document.activeElement).toBe(card('PMT-TA-2'))
    })

    it('a reload that takes the dragged card puts focus on the message, its dismiss on Change status', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(
        failed(404, { code: 'not_found', message: '', details: {} }),
      )
      mountBoard()
      await flushPromises()
      card('PMT-TA-2').focus()
      await drop('PMT-TA-2', 'done')

      await wrapper.setProps({ tasks: TASKS.filter((t) => t.number !== 2) })
      await flushPromises()
      expect(document.activeElement).toBe(document.querySelector('[role=alert]'))
      await dismissAlert()

      expect(document.activeElement).toBe(menuButton(/^Change status$/))
    })

    it('moves focus to the message when a reload after a 403 takes the menus away', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(FORBIDDEN)
      mountBoard()
      await flushPromises()
      await select('PMT-TA-4')
      await choose(/^Move PMT-TA-4$/, 'Move up')
      menuButton(/^Move PMT-TA-4$/).focus()

      await wrapper.setProps({ movable: false })
      await flushPromises()

      expect(document.activeElement).toBe(document.querySelector('[role=alert]'))
    })

    it('dismissing the message once the menus have gone focuses the card, still there', async () => {
      const heading = vi.spyOn(routeFocus, 'focusHeading').mockResolvedValue()
      vi.spyOn(client, 'POST').mockResolvedValue(FORBIDDEN)
      mountBoard()
      await flushPromises()
      await select('PMT-TA-4')
      await choose(/^Move PMT-TA-4$/, 'Move up')
      await wrapper.setProps({ movable: false })
      await flushPromises()

      await dismissAlert()

      expect(document.activeElement).toBe(card('PMT-TA-4'))
      expect(heading).not.toHaveBeenCalled()
    })

    it('dismissing it with the card gone too focuses Open, which readers keep', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(FORBIDDEN)
      mountBoard()
      await flushPromises()
      await select('PMT-TA-4')
      await choose(/^Move PMT-TA-4$/, 'Move up')
      await wrapper.setProps({ movable: false, tasks: TASKS.filter((t) => t.number !== 4) })
      await flushPromises()

      await dismissAlert()

      expect(document.activeElement!.textContent!.trim()).toBe('Open')
    })
  })
})
