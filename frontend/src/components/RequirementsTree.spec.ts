import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Router } from 'vue-router'

import { client } from '@/api/client'
import * as routeFocus from '@/app/routeFocus'
import type { components } from '@/api/schema'
import { expectNoA11yViolations } from '@/test/a11y'
import { failed, ok } from '@/test/api'
import { stubDialog, stubResizeObserver } from '@/test/overlay'
import { testRouter } from '@/test/router'
import { ANNOUNCE_DELAY_MS } from '@/composables/useAnnouncer'

import RequirementsTree from './RequirementsTree.vue'

type Item = components['schemas']['RequirementItem']

const id = (n: number) => `0190f0a0-0000-7000-8000-${String(n).padStart(12, '0')}`
function item(number: number, title: string, parent: number | null = null): Item {
  return {
    id: id(number),
    number,
    parent_id: parent === null ? null : id(parent),
    title,
    status: 'draft',
    priority: 'medium',
    restriction_level: null,
    restriction_categories: [],
    current_revision_id: null,
    approved_revision_id: null,
    awaiting_approval: false,
    task_count: 0,
    tasks_done: 0,
    context: false,
  }
}
// Top level RQ-1, RQ-2, RQ-3; RQ-4 and RQ-5 under RQ-2, in rank order.
const TREE = [
  item(1, 'Invoicing'),
  item(2, 'Payments'),
  item(4, 'Card payments', 2),
  item(5, 'Bank transfers', 2),
  item(3, 'Reporting'),
]
const FORBIDDEN = failed(403, { code: 'forbidden', message: '', details: {} })
// The move's 422s are `ValidationFailedError.on`: the generic message, the reason in a field.
const NOT_SIBLING = failed(422, {
  code: 'validation_error',
  message: 'The request is invalid.',
  details: {
    fields: [
      {
        loc: ['body', 'before_id'],
        message: "That requirement isn't a sibling here.",
        type: 'not_sibling',
      },
    ],
  },
})
const STALE = "This requirement's place had changed, so the tree has been reloaded."

let router: Router

function mountTree(items: Item[] = TREE, movable = true) {
  return mount(RequirementsTree, {
    props: { projectKey: 'PMT', items, movable },
    global: { plugins: [PrimeVue, router], stubs: { transition: false } },
    attachTo: document.body,
  })
}

const rows = () => [...document.querySelectorAll<HTMLElement>('tbody tr[role=row]')]
const shown = () => rows().map((row) => row.querySelector('td')!.textContent!.trim())
const row = (title: string) => rows().find((r) => r.textContent!.includes(title))!
// `null` until a requirement is selected (S5-C0i).
const expandButton = () =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
    b.textContent!.includes('Expand'),
  ) ?? null!
const moveButton = () => document.querySelector<HTMLButtonElement>('button[aria-haspopup=menu]')!
const menuItems = () => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')]
const key = (target: HTMLElement, code: string) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true }))

async function select(title: string) {
  row(title).click()
  await flushPromises()
}
async function choose(label: string) {
  moveButton().click()
  await flushPromises()
  menuItems()
    .find((li) => li.textContent!.trim() === label)!
    .querySelector<HTMLElement>('[data-pc-section=itemcontent]')!
    .click()
  await flushPromises()
}

beforeEach(async () => {
  stubResizeObserver()
  stubDialog()
  router = await testRouter('/acme/projects/PMT/requirements')
})
afterEach(() => {
  document.body.innerHTML = ''
})
enableAutoUnmount(afterEach)

describe('RequirementsTree', () => {
  it('opens with only the top-level rows, in rank order, each with its ID (DL-175)', async () => {
    mountTree()
    await flushPromises()

    expect(shown()).toEqual(['Invoicing', 'Payments', 'Reporting'])
    expect(rows().map((r) => r.querySelectorAll('td')[1]!.textContent!.trim())).toEqual([
      'PMT-RQ-1',
      'PMT-RQ-2',
      'PMT-RQ-3',
    ])
  })

  it('shows each row\'s task coverage as "done of live", or none (DL-440)', async () => {
    mountTree([{ ...item(1, 'Invoicing'), task_count: 5, tasks_done: 2 }, item(2, 'Payments')])
    await flushPromises()

    const tasks = rows().map((r) => r.querySelectorAll('td')[3]!)
    // "done" is heard, not shown: the cell reads "2 of 5" (DL-440).
    expect(tasks.map((cell) => cell.textContent!.trim())).toEqual(['2 of 5 done', '–None'])
    expect(tasks[0]!.querySelector('.sr-only')!.textContent).toBe(' done')
    // The dash is for the eye; a screen reader hears "None".
    expect(tasks[1]!.querySelector('[aria-hidden=true]')!.textContent).toBe('–')
  })

  it("nests children under their parent, in the list's order", async () => {
    mountTree()
    await flushPromises()

    key(row('Payments'), 'ArrowRight')
    await flushPromises()

    expect(shown()).toEqual([
      'Invoicing',
      'Payments',
      'Card payments',
      'Bank transfers',
      'Reporting',
    ])
    expect(row('Card payments').getAttribute('aria-level')).toBe('2')
  })

  it('shows a requirement whose parent is past the cap at the top, not dropped (DL-159)', async () => {
    mountTree([item(1, 'Invoicing'), item(9, 'Orphan', 8)])
    await flushPromises()

    expect(shown()).toEqual(['Invoicing', 'Orphan'])
  })

  it('is a named treegrid with no axe violations, a branch open and a row selected', async () => {
    mountTree()
    await flushPromises()
    key(row('Payments'), 'ArrowRight')
    await flushPromises()
    await select('Card payments')

    expect(document.querySelector('table')!.getAttribute('aria-label')).toBe('Requirements')
    expect(
      [...document.querySelectorAll('thead th')].map((th) => th.getAttribute('scope')),
    ).toEqual(['col', 'col', 'col', 'col'])
    expect(row('Card payments').getAttribute('aria-selected')).toBe('true')
    await expectNoA11yViolations(document.body)
  })

  it('scrolls a tree wider than its room in a named region in the Tab order (UI-TBL-1)', async () => {
    mountTree()
    await flushPromises()

    const region = document.querySelector('[role=region]')!
    expect(region.getAttribute('aria-label')).toBe('Requirements')
    expect(region.getAttribute('tabindex')).toBe('0')
    expect(region.contains(document.querySelector('table'))).toBe(true)
  })

  it('links each ID to its requirement, open in the side panel (DL-264, UI-SHL-11)', async () => {
    mountTree()
    await flushPromises()

    const link = row('Payments').querySelector('a')!
    expect(link.textContent).toBe('PMT-RQ-2')
    expect(link.getAttribute('href')).toBe('/acme/projects/PMT/requirements?open=RQ-2')
  })

  it("puts only the focused row's link in the Tab order (DL-266)", async () => {
    mountTree()
    await flushPromises()
    const tabbable = () =>
      [...document.querySelectorAll<HTMLElement>('tbody a')]
        .filter((a) => a.tabIndex === 0)
        .map((a) => a.textContent)

    // Before any row has focus, no link is a Tab stop: Tab reaches the row first.
    expect(tabbable()).toEqual([])
    row('Payments').focus()
    await flushPromises()
    expect(tabbable()).toEqual(['PMT-RQ-2'])
    row('Reporting').focus()
    await flushPromises()
    expect(tabbable()).toEqual(['PMT-RQ-3'])
  })

  it("puts a one-row tree's link in the Tab order once its row has focus (DL-266)", async () => {
    // One row: the link's memo matches between renders, so only its focus key re-renders it.
    mountTree([TREE[0]!])
    await flushPromises()

    row('Invoicing').focus()
    await flushPromises()

    expect(row('Invoicing').querySelector('a')!.tabIndex).toBe(0)
  })

  it.each([
    ['draft', null, null, 'Draft'],
    ['approved', 'r1', 'r1', 'Approved'],
    ['approved', 'r1', 'r2', 'Approved · modified'],
    ['deferred', null, null, 'Deferred'],
  ] as const)(
    'shows a %s requirement (approved %s, current %s) as %s (DL-148, DL-252)',
    async (status, approved, current, label) => {
      mountTree([
        {
          ...item(1, 'Invoicing'),
          status,
          approved_revision_id: approved,
          current_revision_id: current,
        },
      ])
      await flushPromises()

      const cell = row('Invoicing').querySelectorAll('td')[2]!
      expect(cell.textContent!.trim()).toBe(label)
      // A badge, icon and text together, never the text alone (UI-FBK-5).
      expect(cell.querySelector('span.border svg')).not.toBeNull()
    },
  )

  it('shows "Awaiting approval" beside the status of a requirement with a pending request (Q12b)', async () => {
    const tree = mountTree([
      { ...item(1, 'Invoicing'), awaiting_approval: true },
      { ...item(2, 'Payments'), awaiting_approval: false },
    ])
    await flushPromises()

    const cell = (title: string) => row(title).querySelectorAll('td')[2]!
    const badges = (title: string) =>
      [...cell(title).querySelectorAll('span.border')].map((b) => b.textContent!.trim())
    expect(badges('Invoicing')).toEqual(['Draft', 'Awaiting approval'])
    expect(cell('Invoicing').querySelectorAll('span.border svg')).toHaveLength(2)
    expect(badges('Payments')).toEqual(['Draft'])

    // A request decided in the side panel takes it away.
    tree.vm.update({ id: item(1, 'Invoicing').id, awaiting_approval: false })
    await flushPromises()
    expect(badges('Invoicing')).toEqual(['Draft'])
  })

  it('marks the selected row with the leading bar, not color alone (UI-TOK-9)', async () => {
    mountTree()
    await flushPromises()

    await select('Payments')

    // On the first cell: a `tr`'s border isn't drawn in a separate-borders table. The drawn
    // result is S2-C17's end-to-end theme audit's (jsdom draws nothing).
    expect([...row('Payments').classList]).toEqual(
      expect.arrayContaining(['*:first:border-l-3', '*:first:border-accent']),
    )
    expect([...row('Invoicing').classList].filter((c) => c.includes('border'))).toEqual([])
  })

  it('opens the ancestors of the requirement open in the panel', async () => {
    mount(RequirementsTree, {
      props: {
        projectKey: 'PMT',
        items: [...TREE, item(6, 'SEPA', 5)],
        movable: true,
        openNumber: 6,
      },
      global: { plugins: [PrimeVue, router], stubs: { transition: false } },
      attachTo: document.body,
    })
    await flushPromises()

    expect(shown()).toContain('SEPA')
  })

  describe('the actions of the selected requirement (S5-C0i, TD-158)', () => {
    it('no actions until a requirement is selected', async () => {
      mountTree()
      await flushPromises()
      expect(expandButton()).toBeNull()
      expect(moveButton()).toBeNull()
      // Nor a hint in their place.
      expect(document.body.textContent).not.toContain('Select a requirement')

      await select('Payments')

      expect(expandButton().textContent!.trim()).toBe('Expand requirement')
      expect(expandButton().getAttribute('aria-disabled')).toBeNull()
      expect(moveButton().textContent!.trim()).toBe('Move PMT-RQ-2')
      expect(moveButton().getAttribute('aria-disabled')).toBeNull()
      expect(document.body.textContent).not.toContain('Select a requirement')
      await expectNoA11yViolations(document.body)
    })

    it('Expand alone, and only once one is selected, for someone who may not move', async () => {
      mountTree(TREE, false)
      await flushPromises()
      expect(expandButton()).toBeNull()
      expect(document.body.textContent).not.toContain('Select a requirement')

      await select('Payments')

      expect(expandButton().textContent!.trim()).toBe('Expand requirement')
      expect(moveButton()).toBeNull()
    })

    describe("focus isn't lost when the selection ends", () => {
      const reload = { items: [item(1, 'Invoicing'), item(2, 'Payments'), item(3, 'Reporting')] }
      const filter = { items: [item(2, 'Payments'), item(3, 'Reporting')], filtered: true }
      // In the tree, on something Tab reaches too: after a selection ends, PrimeVue leaves every
      // row at `tabindex="-1"`, so a row given focus has to be made the Tab stop again.
      const expectOnTabStop = () => {
        const focused = document.activeElement as HTMLElement
        expect(document.querySelector('[role=region]')!.contains(focused)).toBe(true)
        expect(focused.tabIndex).toBe(0)
      }

      it.each([
        ['a reload', 'Move', moveButton, reload],
        ['a reload', 'Expand requirement', expandButton, reload],
        ['a filter', 'Move', moveButton, filter],
        ['a filter', 'Expand requirement', expandButton, filter],
      ])("%s, focus on %s: to the tree's Tab stop", async (_, __, button, props) => {
        const wrapper = mountTree()
        await flushPromises()
        await select('Payments')
        button().focus()
        expect(document.activeElement).toBe(button())

        await wrapper.setProps(props)
        await flushPromises()

        expect(moveButton()).toBeNull()
        expect(expandButton()).toBeNull()
        expectOnTabStop()
      })

      // The refused move's message shows while Move still has focus; the reload it asks for then
      // takes the selection, and Move with it.
      it("a refused move's reload: to the tree's Tab stop, the message kept", async () => {
        vi.spyOn(client, 'POST').mockResolvedValue(NOT_SIBLING)
        const wrapper = mountTree()
        await flushPromises()
        await select('Reporting')
        await choose('Move up')
        expect(document.activeElement).toBe(moveButton())

        await wrapper.setProps(reload)
        await flushPromises()

        expect(moveButton()).toBeNull()
        expectOnTabStop()
        expect(document.querySelector('[role=alert]')!.textContent).toContain(STALE)
      })

      it('focus elsewhere stays where it is', async () => {
        const wrapper = mountTree()
        await flushPromises()
        await select('Payments')
        const elsewhere = document.body.appendChild(document.createElement('button'))
        elsewhere.focus()

        await wrapper.setProps(reload)
        await flushPromises()

        expect(moveButton()).toBeNull()
        expect(document.activeElement).toBe(elsewhere)
      })
    })

    it("dismissing a refusal once Move has gone puts focus on the page's heading (UI-FBK-13)", async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(NOT_SIBLING)
      const heading = vi.spyOn(routeFocus, 'focusHeading').mockResolvedValue()
      const wrapper = mountTree()
      await flushPromises()
      await select('Reporting')
      await choose('Move up')
      await wrapper.setProps({ items: [item(1, 'Invoicing'), item(3, 'Reporting')] })
      await flushPromises()
      heading.mockClear()

      document.querySelector<HTMLButtonElement>('[aria-label="Dismiss alert"]')!.click()
      await flushPromises()

      expect(heading).toHaveBeenCalledOnce()
    })

    it("closing a move's picker once Move has gone puts focus on the page's heading (UI-FRM-14)", async () => {
      const heading = vi.spyOn(routeFocus, 'focusHeading').mockResolvedValue()
      const wrapper = mountTree()
      await flushPromises()
      await select('Payments')
      await choose('Move to…')
      await wrapper.setProps({ items: [item(1, 'Invoicing'), item(2, 'Payments')] })
      await flushPromises()
      heading.mockClear()

      ;[...document.querySelectorAll<HTMLButtonElement>('dialog[open] button')]
        .find((b) => b.textContent!.trim() === 'Cancel')!
        .click()
      await flushPromises()

      expect(heading).toHaveBeenCalledOnce()
    })
  })

  describe('the keyboard (WAI treegrid)', () => {
    // Without the fix, TreeTable's own jump to the next row throws in jsdom (it reads
    // `event.currentTarget` after the event): Vitest fails the run on that unhandled error, not
    // on this assertion.
    it('opens a closed row with Right and keeps focus on it', async () => {
      mountTree()
      await flushPromises()
      row('Payments').focus()

      key(row('Payments'), 'ArrowRight')
      await flushPromises()

      expect(row('Payments').getAttribute('aria-expanded')).toBe('true')
      expect(document.activeElement).toBe(row('Payments'))
    })

    it('closes an open row with Left', async () => {
      mountTree()
      await flushPromises()
      key(row('Payments'), 'ArrowRight')
      await flushPromises()

      key(row('Payments'), 'ArrowLeft')
      await flushPromises()

      expect(shown()).toEqual(['Invoicing', 'Payments', 'Reporting'])
    })

    it('moves focus to the next row with Down', async () => {
      mountTree()
      await flushPromises()
      row('Invoicing').focus()

      key(row('Invoicing'), 'ArrowDown')
      await flushPromises()

      expect(document.activeElement).toBe(row('Payments'))
    })
  })

  describe('moving (UI-SVR-5, UI-SVR-6)', () => {
    it.each([
      [
        'Move up',
        'Reporting',
        3,
        { parent_id: null, before_id: id(2), seen: { parent_id: null, after_id: id(2) } },
        ['Invoicing', 'Reporting', 'Payments'],
      ],
      [
        'Move down',
        'Invoicing',
        1,
        { parent_id: null, after_id: id(2), seen: { parent_id: null, after_id: null } },
        ['Payments', 'Invoicing', 'Reporting'],
      ],
    ])(
      '%s asks the server, then moves the row and keeps focus on it',
      async (label, title, number, body, after) => {
        const post = vi.spyOn(client, 'POST').mockResolvedValue(ok(item(1, 'x')))
        mountTree()
        await flushPromises()
        await select(title)

        await choose(label)

        expect(post).toHaveBeenCalledWith('/api/projects/{key}/requirements/{number}/move', {
          params: { path: { key: 'PMT', number } },
          body,
        })
        expect(shown()).toEqual(after)
        expect(document.activeElement).toBe(row(title))
      },
    )

    it('moves a child among its siblings, naming its parent', async () => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(ok(item(5, 'x')))
      mountTree()
      await flushPromises()
      key(row('Payments'), 'ArrowRight')
      await flushPromises()
      await select('Bank transfers')

      await choose('Move up')

      expect(post.mock.calls[0]![1]).toEqual({
        params: { path: { key: 'PMT', number: 5 } },
        body: { parent_id: id(2), before_id: id(4), seen: { parent_id: id(2), after_id: id(4) } },
      })
      expect(shown()).toEqual([
        'Invoicing',
        'Payments',
        'Bank transfers',
        'Card payments',
        'Reporting',
      ])
    })

    it.each([
      [403, FORBIDDEN, "You don't have permission to move this requirement."],
      [404, failed(404, { code: 'not_found', message: '', details: {} }), STALE],
      [409, failed(409, { code: 'stale_version', message: '', details: {} }), STALE],
      [422, NOT_SIBLING, STALE],
      [
        503,
        failed(503, { code: 'network_error', message: '', details: {} }),
        "Couldn't move the requirement. Check your connection and try again.",
      ],
      [
        500,
        failed(500, { code: 'internal_error', message: '', details: {} }),
        "Couldn't move the requirement. Try again in a moment.",
      ],
    ])('a refused move (%s) moves nothing and says why', async (_, answer, message) => {
      vi.spyOn(client, 'POST').mockResolvedValue(answer)
      mountTree()
      await flushPromises()
      await select('Reporting')

      await choose('Move up')

      expect(shown()).toEqual(['Invoicing', 'Payments', 'Reporting'])
      expect(document.querySelector('[role=alert]')!.textContent).toContain(message)
    })

    it.each([
      [403, FORBIDDEN, 'refused'],
      [404, failed(404, { code: 'not_found', message: '', details: {} }), 'stale'],
      [409, failed(409, { code: 'stale_version', message: '', details: {} }), 'stale'],
      [422, NOT_SIBLING, 'stale'],
    ])('tells the page about a %s, so it reloads (TD-85)', async (_, answer, event) => {
      vi.spyOn(client, 'POST').mockResolvedValue(answer)
      const wrapper = mountTree()
      await flushPromises()
      await select('Reporting')

      await choose('Move up')

      expect(Object.keys(wrapper.emitted())).toContain(event)
      expect(Object.keys(wrapper.emitted())).not.toContain(event === 'stale' ? 'refused' : 'stale')
    })

    it('does not tell the page about a failure a reload would not fix', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(
        failed(500, { code: 'internal_error', message: '', details: {} }),
      )
      const wrapper = mountTree()
      await flushPromises()
      await select('Reporting')

      await choose('Move up')

      expect(wrapper.emitted('stale')).toBeUndefined()
      expect(wrapper.emitted('refused')).toBeUndefined()
    })

    it('announces a second refusal as a new alert (UI-FBK-2)', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(FORBIDDEN)
      mountTree()
      await flushPromises()
      await select('Reporting')
      await choose('Move up')
      const first = document.querySelector('[role=alert]')

      await choose('Move up')

      expect(document.querySelector('[role=alert]')).not.toBe(first)
    })

    it('dismissing the message returns focus to the Move button (UI-FBK-13)', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(FORBIDDEN)
      mountTree()
      await flushPromises()
      await select('Reporting')
      await choose('Move up')

      document.querySelector<HTMLButtonElement>('[aria-label="Dismiss alert"]')!.click()
      await flushPromises()

      expect(document.querySelector('[role=alert]')).toBeNull()
      expect(document.activeElement).toBe(moveButton())
      // UI-FBK-13 (TD-129): the dismissal is said.
      await vi.waitFor(() =>
        expect(
          [...document.querySelectorAll('[aria-live=polite]')].map((region) => region.textContent),
        ).toContain('Alert dismissed'),
      )
    })

    it.each([
      ['Invoicing', 'Move up (already first)'],
      ['Reporting', 'Move down (already last)'],
    ])("disables the move %s's place rules out, saying why", async (title, label) => {
      const post = vi.spyOn(client, 'POST')
      mountTree()
      await flushPromises()
      await select(title)
      moveButton().click()
      await flushPromises()

      const disabled = menuItems().find((li) => li.textContent!.trim() === label)!
      disabled.querySelector<HTMLElement>('[data-pc-section=itemcontent]')!.click()
      await flushPromises()

      expect(moveButton().textContent!.trim()).toMatch(/^Move PMT-RQ-\d$/)
      expect(disabled.getAttribute('aria-disabled')).toBe('true')
      expect(post).not.toHaveBeenCalled()
    })

    it("blocks moving a requirement shown at the top because its parent isn't shown", async () => {
      const post = vi.spyOn(client, 'POST')
      mountTree([item(1, 'Invoicing'), item(9, 'Orphan', 8), item(3, 'Reporting')])
      await flushPromises()
      await select('Orphan')
      moveButton().click()
      await flushPromises()

      expect(menuItems().map((li) => li.textContent!.trim())).toEqual([
        "Move to top (its parent isn't shown)",
        "Move up (its parent isn't shown)",
        "Move down (its parent isn't shown)",
        "Move to bottom (its parent isn't shown)",
        "Move after… (its parent isn't shown)",
        'Move to…',
      ])
      menuItems()[0]!.querySelector<HTMLElement>('[data-pc-section=itemcontent]')!.click()
      await flushPromises()
      expect(post).not.toHaveBeenCalled()
    })

    it('moves a top-level row past one whose parent is past the cap, to its real sibling', async () => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(ok(item(1, 'x')))
      mountTree([item(1, 'Invoicing'), item(9, 'Orphan', 8), item(3, 'Reporting')])
      await flushPromises()
      await select('Invoicing')

      await choose('Move down')

      expect(post.mock.calls[0]![1]).toEqual({
        params: { path: { key: 'PMT', number: 1 } },
        body: { parent_id: null, after_id: id(3), seen: { parent_id: null, after_id: null } },
      })
      expect(shown()).toEqual(['Orphan', 'Reporting', 'Invoicing'])
    })

    it('reaches a blocked move and its reason with the keyboard (UI-TOK-10)', async () => {
      mountTree()
      await flushPromises()
      await select('Invoicing')
      moveButton().focus()

      moveButton().click()
      await flushPromises()
      const list = document.querySelector<HTMLElement>('[role=menu]')!
      key(list, 'ArrowDown')
      await flushPromises()

      const focused = document.getElementById(list.getAttribute('aria-activedescendant')!)!
      expect(focused.textContent!.trim()).toBe('Move to top (already first)')
      expect(focused.getAttribute('aria-disabled')).toBe('true')
      // On the content, whose own color would win over the item's (drawn: S2-C17's audit).
      expect(focused.querySelector('[data-pc-section=itemcontent]')!.classList).toContain(
        'text-disabled-text',
      )
    })

    it('selects a row with Enter, so the keyboard can move it', async () => {
      mountTree()
      await flushPromises()
      row('Payments').focus()

      key(row('Payments'), 'Enter')
      await flushPromises()

      expect(row('Payments').getAttribute('aria-selected')).toBe('true')
      expect(moveButton().textContent!.trim()).toBe('Move PMT-RQ-2')
    })

    it('shows the move pending on its button and sends it once', async () => {
      let answer: (value: unknown) => void = () => {}
      const post = vi
        .spyOn(client, 'POST')
        .mockReturnValue(new Promise((resolve) => (answer = resolve)) as never)
      mountTree()
      await flushPromises()
      await select('Reporting')
      await choose('Move up')

      moveButton().click()
      await flushPromises()

      expect(moveButton().getAttribute('aria-expanded')).toBe('false')
      expect(moveButton().textContent!.trim()).toBe('Moving…')
      expect(moveButton().getAttribute('aria-disabled')).toBe('true')
      answer(ok(item(3, 'x')))
      await flushPromises()
      expect(post).toHaveBeenCalledOnce()
      expect(shown()).toEqual(['Invoicing', 'Reporting', 'Payments'])
    })

    it('clears a refusal once a move succeeds', async () => {
      vi.spyOn(client, 'POST')
        .mockResolvedValueOnce(FORBIDDEN)
        .mockResolvedValueOnce(ok(item(3, 'x')))
      mountTree()
      await flushPromises()
      await select('Reporting')
      await choose('Move up')

      await choose('Move up')

      expect(document.querySelector('[role=alert]')).toBeNull()
    })

    it('has no Move button when the user may not move requirements', async () => {
      mountTree(TREE, false)
      await flushPromises()
      await select('Payments')

      expect(moveButton()).toBeNull()
    })

    it('clears the selection when a new list arrives', async () => {
      const wrapper = mountTree()
      await flushPromises()
      await select('Payments')

      await wrapper.setProps({ items: [item(1, 'Invoicing'), item(2, 'Payments')] })
      await flushPromises()

      expect(shown()).toEqual(['Invoicing', 'Payments'])
      expect(document.querySelector('tr[aria-selected=true]')).toBeNull()
      expect(moveButton()).toBeNull()
    })

    it('keeps the refusal when the reloaded list arrives: it says what happened', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(NOT_SIBLING)
      const wrapper = mountTree()
      await flushPromises()
      await select('Reporting')
      await choose('Move up')

      await wrapper.setProps({ items: [item(1, 'Invoicing')] })
      await flushPromises()

      expect(document.querySelector('[role=alert]')!.textContent).toContain(STALE)
    })

    it('keeps the refusal, with focus on it, when a reload takes away the right to move', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(FORBIDDEN)
      const heading = vi.spyOn(routeFocus, 'focusHeading').mockResolvedValue()
      const wrapper = mountTree()
      await flushPromises()
      await select('Reporting')
      await choose('Move up')

      await wrapper.setProps({ movable: false })
      await flushPromises()

      const alert = document.querySelector<HTMLElement>('[role=alert]')!
      expect(moveButton()).toBeNull()
      expect(alert.textContent).toContain("You don't have permission")
      expect(alert.contains(document.activeElement)).toBe(true)
      document.querySelector<HTMLButtonElement>('[aria-label="Dismiss alert"]')!.click()
      await flushPromises()
      expect(heading).toHaveBeenCalled()
    })

    it.each([
      [
        'Move to top',
        'Reporting',
        3,
        { parent_id: null, before_id: id(1), seen: { parent_id: null, after_id: id(2) } },
        ['Reporting', 'Invoicing', 'Payments'],
      ],
      [
        'Move to bottom',
        'Invoicing',
        1,
        { parent_id: null, seen: { parent_id: null, after_id: null } },
        ['Payments', 'Reporting', 'Invoicing'],
      ],
    ])(
      '%s asks the server, then moves the row and keeps focus on it',
      async (label, title, number, body, after) => {
        const post = vi.spyOn(client, 'POST').mockResolvedValue(ok(item(1, 'x')))
        mountTree()
        await flushPromises()
        await select(title)

        await choose(label)

        expect(post.mock.calls[0]![1]).toEqual({ params: { path: { key: 'PMT', number } }, body })
        expect(shown()).toEqual(after)
        expect(document.activeElement).toBe(row(title))
      },
    )

    it('Move after… offers the siblings, then moves the row after the one chosen', async () => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(ok(item(1, 'x')))
      mountTree()
      await flushPromises()
      await select('Invoicing')

      await choose('Move after…')
      const dialog = document.querySelector('dialog[open]')!
      const picker = dialog.querySelector<HTMLSelectElement>('select')!
      expect(dialog.querySelector('h2')!.textContent).toBe('Move PMT-RQ-1 after…')
      expect([...picker.options].map((o) => o.text)).toEqual([
        'PMT-RQ-2 Payments',
        'PMT-RQ-3 Reporting',
      ])
      await expectNoA11yViolations(dialog)
      picker.value = id(3)
      picker.dispatchEvent(new Event('change'))
      dialog.querySelector('form')!.requestSubmit()
      await flushPromises()

      expect(post.mock.calls[0]![1]).toEqual({
        params: { path: { key: 'PMT', number: 1 } },
        body: { parent_id: null, after_id: id(3), seen: { parent_id: null, after_id: null } },
      })
      expect(shown()).toEqual(['Payments', 'Reporting', 'Invoicing'])
      expect(document.activeElement).toBe(row('Invoicing'))
    })

    it('Move after… is blocked for an only child, saying why', async () => {
      const post = vi.spyOn(client, 'POST')
      mountTree([item(1, 'Invoicing'), item(4, 'Card payments', 1)])
      await flushPromises()
      key(row('Invoicing'), 'ArrowRight')
      await flushPromises()
      await select('Card payments')

      await choose('Move after… (no other requirement at this level)')

      expect(document.querySelector('dialog[open]')).toBeNull()
      expect(post).not.toHaveBeenCalled()
    })

    it('Move to… offers the top level and every other branch, then moves the row under the one chosen', async () => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(ok(item(2, 'x')))
      mountTree()
      await flushPromises()
      await select('Payments')

      await choose('Move to…')
      const dialog = document.querySelector('dialog[open]')!
      const picker = dialog.querySelector<HTMLSelectElement>('select')!
      // Not itself, nor its own children: that would be a cycle.
      // Nor the top level, where it already is: that's Move to bottom.
      expect([...picker.options].map((o) => o.text)).toEqual([
        'PMT-RQ-1 Invoicing',
        'PMT-RQ-3 Reporting',
      ])
      picker.value = id(3)
      picker.dispatchEvent(new Event('change'))
      dialog.querySelector('form')!.requestSubmit()
      await flushPromises()

      expect(post.mock.calls[0]![1]).toEqual({
        params: { path: { key: 'PMT', number: 2 } },
        body: { parent_id: id(3), seen: { parent_id: null, after_id: id(1) } },
      })
      // The new parent opens, so the moved row (and its own children, closed) shows under it.
      expect(shown()).toEqual(['Invoicing', 'Reporting', 'Payments'])
      expect(row('Payments').getAttribute('aria-level')).toBe('2')
      expect(document.activeElement).toBe(row('Payments'))
    })

    it('Move to… the top level sends no parent', async () => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(ok(item(4, 'x')))
      mountTree()
      await flushPromises()
      key(row('Payments'), 'ArrowRight')
      await flushPromises()
      await select('Card payments')

      await choose('Move to…')
      // Its current parent, Payments, isn't offered.
      expect(
        [...document.querySelectorAll<HTMLOptionElement>('dialog[open] option')].map((o) => o.text),
      ).toEqual([
        'Top level (no parent)',
        'PMT-RQ-1 Invoicing',
        'PMT-RQ-5 Bank transfers',
        'PMT-RQ-3 Reporting',
      ])
      document.querySelector<HTMLFormElement>('dialog[open] form')!.requestSubmit()
      await flushPromises()

      expect(post.mock.calls[0]![1]).toEqual({
        params: { path: { key: 'PMT', number: 4 } },
        body: { parent_id: null, seen: { parent_id: id(2), after_id: null } },
      })
      expect(shown()).toEqual([
        'Invoicing',
        'Payments',
        'Bank transfers',
        'Reporting',
        'Card payments',
      ])
    })

    it('Move to… is blocked, saying why, when the only other rows are its own branch', async () => {
      const post = vi.spyOn(client, 'POST')
      mountTree([item(2, 'Payments'), item(4, 'Card payments', 2)])
      await flushPromises()
      await select('Payments')

      await choose('Move to… (nowhere else to put it)')

      expect(document.querySelector('dialog[open]')).toBeNull()
      expect(post).not.toHaveBeenCalled()
    })

    it('cancelling a picker sends nothing and returns focus to the Move button', async () => {
      const post = vi.spyOn(client, 'POST')
      mountTree()
      await flushPromises()
      await select('Payments')
      await choose('Move to…')
      expect(document.querySelector('dialog[open]')!.contains(document.activeElement)).toBe(true)

      ;[...document.querySelectorAll<HTMLButtonElement>('dialog[open] button')]
        .find((b) => b.textContent!.trim() === 'Cancel')!
        .click()
      await flushPromises()

      expect(document.querySelector('dialog[open]')).toBeNull()
      expect(post).not.toHaveBeenCalled()
      expect(document.activeElement).toBe(moveButton())
    })
  })

  describe('Expand requirement (DL-271, DL-272)', () => {
    afterEach(() => {
      vi.unstubAllGlobals()
      // A failed assertion would otherwise leave a test's fake timers to the next.
      vi.useRealTimers()
    })

    // Two top-level branches, each with a child that has children of its own.
    const DEEP = [
      item(1, 'Invoicing'),
      item(11, 'Invoice runs', 1),
      item(111, 'Monthly run', 11),
      item(2, 'Payments'),
      item(21, 'Card payments', 2),
      item(211, 'Refunds', 21),
      item(3, 'Reporting'),
    ]
    // `count` leaves titled `<prefix> <n>` under `parent`, numbered from `from`.
    const leaves = (parent: number, from: number, count: number, prefix: string) =>
      Array.from({ length: count }, (_, n) => item(from + n, `${prefix} ${n + 1}`, parent))
    const note = () => document.querySelector('p[aria-live=polite]')!.textContent!.trim()
    const openByHand = async (title: string) => {
      key(row(title), 'ArrowRight')
      await flushPromises()
    }

    it('Expand is blocked with its reason for one with nothing under it', async () => {
      mountTree(DEEP)
      await flushPromises()

      await select('Reporting')

      const button = expandButton()
      expect(button.getAttribute('aria-disabled')).toBe('true')
      const reason = document.getElementById(button.getAttribute('aria-describedby')!)!
      expect(reason.textContent!.trim()).toBe('PMT-RQ-3 has no requirements under it.')
      await expectNoA11yViolations(document.body)
    })

    it("opens only the selected requirement's branch, its deeper levels over later frames", async () => {
      // The test runs each frame, so what one frame shows is checked exactly.
      const frames: FrameRequestCallback[] = []
      vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run))
      mountTree(DEEP)
      await flushPromises()
      await select('Payments')

      expandButton().click()
      await flushPromises()
      // Its first level at once; the deeper branches wait for a frame.
      expect(shown()).toEqual(['Invoicing', 'Payments', 'Card payments', 'Reporting'])
      expect(expandButton().textContent!.trim()).toBe('Expanding…')
      expect(expandButton().getAttribute('aria-disabled')).toBe('true')
      // Every frame queued so far (PrimeVue queues its own too).
      frames.splice(0).forEach((run) => run(0))
      await flushPromises()

      expect(shown()).toEqual(['Invoicing', 'Payments', 'Card payments', 'Refunds', 'Reporting'])
      expect(expandButton().textContent!.trim()).toBe('Expand requirement')
      expect(expandButton().getAttribute('aria-disabled')).toBeNull()
    })

    it('says how many rows it opened once it has opened the whole branch', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      mountTree(DEEP)
      await flushPromises()
      await select('Payments')

      expandButton().click()
      await vi.waitFor(() => expect(rows()).toHaveLength(5))
      await vi.waitFor(() => expect(expandButton().textContent!.trim()).toBe('Expand requirement'))
      vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
      await flushPromises()

      expect(note()).toBe('Opened all 2 rows under PMT-RQ-2.')
    })

    it('says "1 row" for a branch with one row under it', async () => {
      mountTree(DEEP.slice(0, 1).concat(item(11, 'Invoice runs', 1)))
      await flushPromises()
      await select('Invoicing')

      expandButton().click()
      await vi.waitFor(() => expect(note()).not.toBe(''))

      expect(note()).toBe('Opened 1 row under PMT-RQ-1.')
    })

    it('stays enabled on a branch already open, and changes nothing', async () => {
      mountTree(DEEP)
      await flushPromises()
      await select('Payments')
      expandButton().click()
      await vi.waitFor(() => expect(rows()).toHaveLength(5))

      expandButton().click()
      await vi.waitFor(() => expect(expandButton().textContent!.trim()).toBe('Expand requirement'))

      expect(expandButton().getAttribute('aria-disabled')).toBeNull()
      expect(shown()).toEqual(['Invoicing', 'Payments', 'Card payments', 'Refunds', 'Reporting'])
    })

    // RQ-1 holds A (1 row) and B (600): opening A takes it to 3 rows under RQ-1, and B would
    // take it to 603, past 500. B is the branch left closed, so its rows are never drawn and the
    // spec stays quick: jsdom draws rows slowly.
    const WIDE = [
      item(1, 'Root'),
      item(2, 'Branch A', 1),
      item(3, 'Branch B', 1),
      item(1000, 'A leaf 1', 2),
      ...leaves(3, 2000, 600, 'B leaf'),
    ]

    it('stops before the next branch would pass 500 rows under it, and says so', async () => {
      mountTree(WIDE)
      await flushPromises()
      await select('Root')

      expandButton().click()
      await vi.waitFor(() => expect(note()).not.toBe(''))

      // Root, its two branches, and A's row: the level is partly open, B closed.
      expect(shown()).toEqual(['Root', 'Branch A', 'A leaf 1', 'Branch B'])
      expect(row('Branch B').getAttribute('aria-expanded')).toBe('false')
      expect(note()).toBe(
        'Deeper rows under PMT-RQ-1 stay closed: open them with their arrows or the Right arrow key.',
      )
    })

    it('announces the note again on a second press, after clearing it', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      mountTree(WIDE)
      await flushPromises()
      await select('Root')
      expandButton().click()
      await vi.waitFor(() => expect(note()).not.toBe(''))

      expandButton().click()
      await flushPromises()

      // Cleared at once, then set again after the pause, so a screen reader reads it again.
      expect(note()).toBe('')
      vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
      await flushPromises()
      expect(note()).toBe(
        'Deeper rows under PMT-RQ-1 stay closed: open them with their arrows or the Right arrow key.',
      )
    })

    it('clears the note when another requirement is selected', async () => {
      mountTree(WIDE)
      await flushPromises()
      await select('Root')
      expandButton().click()
      await vi.waitFor(() => expect(note()).not.toBe(''))

      await select('Branch A')

      expect(note()).toBe('')
    })

    it('says nothing if another requirement is selected while it runs', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      const frames: FrameRequestCallback[] = []
      vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run))
      mountTree(WIDE)
      await flushPromises()
      await select('Root')
      expandButton().click()
      await flushPromises()
      expect(expandButton().textContent!.trim()).toBe('Expanding…')

      await select('Branch B')
      frames.splice(0).forEach((run) => run(0))
      await flushPromises()
      vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
      await flushPromises()

      expect(expandButton().textContent!.trim()).toBe('Expand requirement')
      expect(note()).toBe('')
    })

    it('counts the rows already open toward the 500', async () => {
      // A (5 rows) opened by hand: B's 498 would take RQ-1 to 505. Counted from RQ-1's own two
      // children instead, B would come to exactly 500 and open.
      mountTree([
        item(1, 'Root'),
        item(2, 'Branch A', 1),
        item(3, 'Branch B', 1),
        ...leaves(2, 1000, 5, 'A leaf'),
        ...leaves(3, 2000, 498, 'B leaf'),
      ])
      await flushPromises()
      await openByHand('Root')
      await openByHand('Branch A')
      await select('Root')

      expandButton().click()
      await vi.waitFor(() => expect(note()).not.toBe(''))

      // Root, its two branches, and A's 5; B stays closed.
      expect(rows()).toHaveLength(8)
      expect(row('Branch B').getAttribute('aria-expanded')).toBe('false')
    })

    it('opens the first level even when it is over 500 rows, and nothing deeper', async () => {
      mountTree([item(1, 'Root'), ...leaves(1, 1000, 501, 'Child'), item(5000, 'Grandchild', 1000)])
      await flushPromises()
      await select('Root')

      expandButton().click()
      // The only spec that must draw over 500 rows, which jsdom does slowly: 14.7 s on CI's
      // runner and about 65 s in a 4-core machine's full suite, so a 120 s limit (TD-125).
      await vi.waitFor(() => expect(note()).not.toBe(''), { timeout: 115_000 })

      expect(rows()).toHaveLength(502)
      expect(shown()).not.toContain('Grandchild')
    }, 120_000)

    it('is there for someone who may not move requirements', async () => {
      mountTree(DEEP, false)
      await flushPromises()
      await select('Invoicing')

      expandButton().click()

      await vi.waitFor(() =>
        expect(shown()).toEqual([
          'Invoicing',
          'Invoice runs',
          'Monthly run',
          'Payments',
          'Reporting',
        ]),
      )
      await expectNoA11yViolations(document.body)
    })
  })

  describe('filtered (DL-351, DL-442)', () => {
    // RQ-5, RQ-6 (under RQ-5), and RQ-3 match; RQ-2 comes as context, RQ-5's parent. The API's
    // order isn't the tree's: RQ-3 comes before RQ-6.
    const MATCHES = [
      { ...item(2, 'Payments'), context: true },
      item(5, 'Bank transfers', 2),
      item(3, 'Reporting'),
      item(6, 'SEPA', 5),
    ]
    const mountFiltered = (items: Item[] = MATCHES, movable = true) =>
      mount(RequirementsTree, {
        props: { projectKey: 'PMT', items, movable, filtered: true },
        global: { plugins: [PrimeVue, router], stubs: { transition: false } },
        attachTo: document.body,
      })
    // The page telling the tree that Clear ran (DL-443).
    const clearing = (wrapper: { vm: unknown }) =>
      (wrapper.vm as { clearing: () => void }).clearing()
    // A row's parent path as seen (no screen-reader text) and as heard (no hidden separators).
    const path = (title: string, leaveOut: string) => {
      const cell = row(title).querySelector('td .text-xs')?.cloneNode(true) as
        HTMLElement | undefined
      cell?.querySelectorAll(leaveOut).forEach((el) => el.remove())
      return cell?.textContent?.trim() ?? null
    }

    it('lists only the matches, flat, in the tree order, without branches', async () => {
      mountFiltered()
      await flushPromises()

      expect(rows().map((r) => r.querySelector('a')!.textContent)).toEqual([
        'PMT-RQ-5',
        'PMT-RQ-6',
        'PMT-RQ-3',
      ])
      expect(document.querySelector('tr[aria-expanded]')).toBeNull()
    })

    it('shows each match its parent path, top first, under its title', async () => {
      mountFiltered()
      await flushPromises()

      expect(path('SEPA', '.sr-only')).toBe('Under PMT-RQ-2 Payments › PMT-RQ-5 Bank transfers')
      expect(path('SEPA', '[aria-hidden]')).toBe(
        'Under PMT-RQ-2 Payments, then PMT-RQ-5 Bank transfers',
      )
      expect(path('Bank transfers', '.sr-only')).toBe('Under PMT-RQ-2 Payments')
      // Set apart from the row's own title, which is in medium weight over it (DL-443).
      expect(row('SEPA').querySelector('td .font-medium')!.textContent).toBe('SEPA')
      // Each ID in mono, as the tree's own (UI-SHL-14).
      expect(
        [...row('SEPA').querySelectorAll('td .text-xs .font-mono')].map((el) => el.textContent),
      ).toEqual(['PMT-RQ-2', 'PMT-RQ-5'])
      // A top-level match has no path.
      expect(path('Reporting', '.sr-only')).toBeNull()
      await expectNoA11yViolations(document.body)
    })

    it('has no Expand requirement nor move menu, a match selected too, and says why moving is off', async () => {
      mountFiltered()
      await flushPromises()
      await select('SEPA')

      expect(document.querySelector('button[aria-haspopup=menu]')).toBeNull()
      expect(
        [...document.querySelectorAll('button')].some((b) => b.textContent!.includes('Expand')),
      ).toBe(false)
      expect(document.body.textContent).not.toContain('Select a requirement')
      expect(document.querySelector('[role=status]')!.textContent!.trim()).toBe(
        'Moving is off while the tree is filtered: clear the filters to move requirements.',
      )
    })

    it('says nothing about moving to someone who may not move', async () => {
      mountFiltered(MATCHES, false)
      await flushPromises()

      expect(document.body.textContent).not.toContain('Moving is off')
    })

    it('closes every branch again once the filters are cleared', async () => {
      const wrapper = mountFiltered()
      await flushPromises()

      await wrapper.setProps({ items: TREE, filtered: false })
      await flushPromises()

      expect(shown()).toEqual(['Invoicing', 'Payments', 'Reporting'])
      await select('Payments')
      expect(moveButton()).not.toBeNull()
    })

    it('shows the match selected when cleared in the whole tree, its branches open and focus on it (DL-443)', async () => {
      const wrapper = mountFiltered()
      await flushPromises()
      await select('SEPA')

      clearing(wrapper)
      await wrapper.setProps({ items: [...TREE, item(6, 'SEPA', 5)], filtered: false })
      await flushPromises()

      expect(shown()).toEqual([
        'Invoicing',
        'Payments',
        'Card payments',
        'Bank transfers',
        'SEPA',
        'Reporting',
      ])
      expect(row('SEPA').getAttribute('aria-selected')).toBe('true')
      expect(document.activeElement).toBe(row('SEPA'))
      expect(moveButton()).not.toBeNull()
    })

    it('reveals the match without taking focus from where the user went while the tree loaded', async () => {
      const wrapper = mountFiltered()
      await flushPromises()
      await select('SEPA')
      const elsewhere = document.body.appendChild(document.createElement('button'))
      elsewhere.focus()

      clearing(wrapper)
      await wrapper.setProps({ items: [...TREE, item(6, 'SEPA', 5)], filtered: false })
      await flushPromises()

      expect(row('SEPA').getAttribute('aria-selected')).toBe('true')
      expect(document.activeElement).toBe(elsewhere)
    })

    it('reveals and selects the match on another way back to unfiltered (Remove), focus left alone', async () => {
      const wrapper = mountFiltered()
      await flushPromises()
      await select('SEPA')
      ;(document.activeElement as HTMLElement | null)?.blur()

      await wrapper.setProps({ items: [...TREE, item(6, 'SEPA', 5)], filtered: false })
      await flushPromises()

      expect(row('SEPA').getAttribute('aria-selected')).toBe('true')
      expect(document.activeElement).toBe(document.body)
    })

    it("keeps the address's filters on a match's ID, opening it over the filtered list", async () => {
      await router.replace('/acme/projects/PMT/requirements?priority=high')
      mountFiltered()
      await flushPromises()

      expect(row('SEPA').querySelector('a')!.getAttribute('href')).toBe(
        '/acme/projects/PMT/requirements?priority=high&open=RQ-6',
      )
    })
  })
})
