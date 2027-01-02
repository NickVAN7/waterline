import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { client } from '@/api/client'
import type { components } from '@/api/schema'
import { SEVERITY } from '@/app/labels'
import { ANNOUNCE_DELAY_MS } from '@/composables/useAnnouncer'
import { expectNoA11yViolations } from '@/test/a11y'
import { failed, ok } from '@/test/api'

import ItemHistory from './ItemHistory.vue'

type Entry = components['schemas']['ActivityEntry']

const BEN = { changed_by_id: 'u-ben', changed_by_name: 'Ben Ortiz', changed_by_is_active: true }
function entry(id: string, fields: Partial<Entry> = {}): Entry {
  return {
    id,
    entity_type: 'requirement',
    entity_id: 'r-7',
    entity_name: 'ERP-RQ-7',
    entity_is_active: true,
    action: 'updated',
    field_changed: null,
    old_value: null,
    new_value: null,
    changed_at: '2026-11-03T14:30:00Z',
    ...BEN,
    old_value_name: null,
    old_value_is_active: null,
    new_value_name: null,
    new_value_is_active: null,
    ...fields,
  }
}
const feed = (items: Entry[], next_cursor: string | null = null) => ok({ items, next_cursor })
const NETWORK = failed(503, { code: 'network_error', message: '', details: {} })
const SERVER = failed(500, { code: 'internal_error', message: '', details: {} })

function mountHistory(...answers: unknown[]) {
  const get = vi.spyOn(client, 'GET')
  for (const answer of answers) get.mockResolvedValueOnce(answer as never)
  const focusHeading = vi.fn()
  const wrapper = mount(ItemHistory, {
    props: { kind: 'requirement' as const, projectKey: 'ERP', number: 7, stamp: '1', focusHeading },
    attachTo: document.body,
  })
  return { wrapper, get, focusHeading }
}

const lines = () =>
  [...document.querySelectorAll('ol > li > div > p')].map((p) =>
    p.textContent!.replace(/\s+/g, ' ').trim(),
  )
const entries = () => [...document.querySelectorAll<HTMLElement>('ol > li')]
const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent!.trim() === name,
  )
const live = () => document.querySelector('p[aria-live=polite]')!.textContent!.trim()

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  vi.useRealTimers()
})
enableAutoUnmount(afterEach)

describe('ItemHistory', () => {
  it('shows each entry on one line with its time at the end', async () => {
    mountHistory(feed([entry('1')]))
    await flushPromises()

    const line = document.querySelector('ol > li > div')!
    expect(line.className).toBe('flex flex-wrap items-baseline gap-x-2')
    expect([...line.children].map((c) => c.tagName)).toEqual(['P', 'TIME'])
    expect(line.querySelector('time')!.className).toBe(
      'ml-auto text-sm whitespace-nowrap text-text-muted',
    )
  })

  it("says each change in plain language, newest first, with when, and the requirement's feed asked for", async () => {
    const { get } = mountHistory(
      feed([
        entry('3', {
          field_changed: 'status',
          old_value: 'draft',
          new_value: 'in_progress',
          changed_at: '2026-11-03T14:30:00Z',
        }),
        entry('2', { field_changed: 'priority', old_value: 'medium', new_value: 'high' }),
        entry('1', { action: 'created' }),
      ]),
    )
    await flushPromises()

    expect(lines()).toEqual([
      'Ben Ortiz changed the status from Draft to In progress',
      'Ben Ortiz changed the priority from Medium to High',
      'Ben Ortiz created the requirement',
    ])
    expect(document.querySelector('time')!.getAttribute('datetime')).toBe('2026-11-03T14:30:00Z')
    expect(get).toHaveBeenCalledWith('/api/projects/{key}/requirements/{number}/activity', {
      params: { path: { key: 'ERP', number: 7 }, query: { before: undefined } },
    })
    await expectNoA11yViolations(document.body)
  })

  it('names a deactivated actor with the badge, and an app command\'s change as "System" (DL-160, DL-274)', async () => {
    mountHistory(
      feed([
        entry('2', { action: 'deleted', changed_by_name: 'Gus Gone', changed_by_is_active: false }),
        entry('1', {
          action: 'restored',
          changed_by_id: null,
          changed_by_name: null,
          changed_by_is_active: null,
        }),
      ]),
    )
    await flushPromises()

    expect(lines()).toEqual(['Gus Gone Deactivated deleted it', 'System restored it'])
  })

  it('names the users in a reporter change, a deactivated one badged', async () => {
    mountHistory(
      feed([
        entry('1', {
          field_changed: 'reporter_id',
          old_value: 'u-ann',
          old_value_name: 'Ann Lee',
          old_value_is_active: true,
          new_value: 'u-cal',
          new_value_name: 'Cal Moss',
          new_value_is_active: false,
        }),
      ]),
    )
    await flushPromises()

    expect(lines()).toEqual(['Ben Ortiz changed the reporter from Ann Lee to Cal Moss Deactivated'])
  })

  it("says its approval requests' steps in their own words (DL-388, DL-395)", async () => {
    const request = { entity_type: 'approval_request' } as const
    const status = (new_value: string) =>
      ({ ...request, field_changed: 'status', old_value: 'pending', new_value }) as const
    mountHistory(
      feed([
        entry('5', {
          ...request,
          field_changed: 'approver_id',
          old_value: 'u-ann',
          old_value_name: 'Ann Lee',
          old_value_is_active: false,
          new_value: 'u-ben',
          new_value_name: 'Ben Ortiz',
          new_value_is_active: true,
        }),
        entry('5b', status('approved')),
        entry('4', status('cancelled')),
        entry('3', status('rejected')),
        entry('2', { ...request, action: 'created' }),
        entry('1', { action: 'created' }),
      ]),
    )
    await flushPromises()

    expect(lines()).toEqual([
      'Ben Ortiz replaced approver Ann Lee Deactivated with Ben Ortiz',
      'Ben Ortiz approved the approval request',
      'Ben Ortiz cancelled the approval request',
      'Ben Ortiz rejected the approval request',
      'Ben Ortiz requested approval',
      'Ben Ortiz created the requirement',
    ])
    await expectNoA11yViolations(document.body)
  })

  it("words any other request entry as a change to the request, never as the requirement's", async () => {
    // Were the server to log another field, or a status the words above don't cover, it mustn't
    // read "changed the status from … to …" as though the requirement's, nor as a rejection
    // because its value is one.
    const request = { entity_type: 'approval_request' } as const
    mountHistory(
      feed([
        entry('4', { ...request, field_changed: 'priority', new_value: 'approved' }),
        entry('3', { ...request, field_changed: 'priority', new_value: 'rejected' }),
        entry('2', { ...request, field_changed: 'priority', new_value: 'cancelled' }),
        entry('1', { ...request, field_changed: 'status', new_value: 'pending' }),
      ]),
    )
    await flushPromises()

    expect(lines()).toEqual([
      'Ben Ortiz made a change to the approval request',
      'Ben Ortiz made a change to the approval request',
      'Ben Ortiz made a change to the approval request',
      'Ben Ortiz made a change to the approval request',
    ])
  })

  it('names a parent by its ID, "Deleted" while it is in the trash, and no parent as the top level (DL-276)', async () => {
    mountHistory(
      feed([
        entry('2', {
          field_changed: 'parent_requirement_id',
          old_value: 'r-3',
          old_value_name: 'ERP-RQ-3',
          old_value_is_active: false,
          new_value: null,
        }),
        entry('1', {
          field_changed: 'parent_requirement_id',
          old_value: null,
          new_value: 'r-4',
          new_value_name: 'ERP-RQ-4',
          new_value_is_active: true,
        }),
      ]),
    )
    await flushPromises()

    expect(lines()).toEqual([
      'Ben Ortiz changed the parent from ERP-RQ-3 Deleted to the top level',
      'Ben Ortiz changed the parent from the top level to ERP-RQ-4',
    ])
  })

  it('names a workstream by its name, and none as none (TD-132)', async () => {
    mountHistory(
      feed([
        entry('2', {
          field_changed: 'workstream_id',
          old_value: 'w-1',
          old_value_name: 'Finance',
          old_value_is_active: true,
          new_value: null,
        }),
        entry('1', {
          field_changed: 'workstream_id',
          old_value: null,
          new_value: 'w-1',
          new_value_name: 'Finance',
          new_value_is_active: true,
        }),
      ]),
    )
    await flushPromises()

    expect(lines()).toEqual([
      'Ben Ortiz changed the workstream from Finance to none',
      'Ben Ortiz changed the workstream from none to Finance',
    ])
  })

  it('names the task an unlink detached, "Deleted" while it is in the trash (TD-134)', async () => {
    mountHistory(
      feed([
        entry('2', {
          action: 'unlinked',
          old_value: 't-5',
          old_value_name: 'ERP-TA-5',
          old_value_is_active: false,
        }),
        entry('1', {
          action: 'unlinked',
          old_value: 't-4',
          old_value_name: 'ERP-TA-4',
          old_value_is_active: true,
        }),
      ]),
    )
    await flushPromises()

    expect(lines()).toEqual([
      'Ben Ortiz unlinked task ERP-TA-5 Deleted',
      'Ben Ortiz unlinked task ERP-TA-4',
    ])
  })

  it('says "unlinked a task" when the task has no name', async () => {
    mountHistory(feed([entry('1', { action: 'unlinked', old_value: 't-9' })]))
    await flushPromises()

    expect(lines()).toEqual(['Ben Ortiz unlinked a task'])
  })

  it('names an approval by its revision (DL-276)', async () => {
    mountHistory(
      feed([
        entry('1', {
          field_changed: 'approved_revision_id',
          new_value: 'rev-3',
          new_value_name: '3',
        }),
      ]),
    )
    await flushPromises()

    expect(lines()).toEqual(['Ben Ortiz approved revision 3'])
  })

  it("words a restriction level's change, none as the project's level", async () => {
    mountHistory(
      feed([
        entry('1', {
          field_changed: 'restriction_level',
          old_value: null,
          new_value: 'confidential',
        }),
      ]),
    )
    await flushPromises()

    expect(lines()).toEqual([
      "Ben Ortiz changed the restriction level from the project's level to Confidential",
    ])
  })

  // R0k.1, DL-485: no entry names a category. Export control is the project's only, so no item's
  // entry has it.
  it.each([
    ['', 'financial,pii'],
    ['proprietary', ''],
  ])(
    "a hidden category's change says only that the restriction changed ('%s' to '%s')",
    async (old_value, new_value) => {
      mountHistory(
        feed([entry('1', { field_changed: 'restriction_categories', old_value, new_value })]),
      )
      await flushPromises()

      expect(lines()).toEqual(['Ben Ortiz changed the restriction'])
    },
  )

  it('shows more with "Show more", focused on the first new entry and announced (UI-TBL-9)', async () => {
    const { get } = mountHistory(
      feed([entry('3', { action: 'created' })], 'cursor-3'),
      feed([entry('2', { action: 'deleted' }), entry('1', { action: 'restored' })]),
    )
    await flushPromises()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })

    button('Show more')!.click()
    await flushPromises()

    expect(get).toHaveBeenLastCalledWith('/api/projects/{key}/requirements/{number}/activity', {
      params: { path: { key: 'ERP', number: 7 }, query: { before: 'cursor-3' } },
    })
    expect(lines()).toEqual([
      'Ben Ortiz created the requirement',
      'Ben Ortiz deleted it',
      'Ben Ortiz restored it',
    ])
    expect(document.activeElement).toBe(entries()[1])
    expect(button('Show more')).toBeUndefined()
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
    await flushPromises()
    expect(live()).toBe('2 more entries')
  })

  it('says "Show more" failed without blaming the connection when the server erred (UI-FRM-7)', async () => {
    mountHistory(feed([entry('1', { action: 'created' })], 'cursor-1'), SERVER)
    await flushPromises()

    button('Show more')!.click()
    await flushPromises()

    expect(document.querySelector('[role=alert]')!.textContent).toContain(
      "Couldn't load more entries. Try again in a moment.",
    )
  })

  it('drops a "Show more" that answers after a reload, so nothing is lost or doubled', async () => {
    let answer: (value: unknown) => void = () => {}
    const get = vi
      .spyOn(client, 'GET')
      .mockResolvedValueOnce(feed([entry('2', { action: 'restored' })], 'cursor-2') as never)
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)) as never)
      .mockResolvedValueOnce(
        feed(
          [entry('3', { action: 'deleted' }), entry('2', { action: 'restored' })],
          'cursor-2',
        ) as never,
      )
    const wrapper = mount(ItemHistory, {
      props: {
        kind: 'requirement' as const,
        projectKey: 'ERP',
        number: 7,
        stamp: '1',
        focusHeading: vi.fn(),
      },
      attachTo: document.body,
    })
    await flushPromises()

    button('Show more')!.click()
    await flushPromises()
    await wrapper.setProps({ stamp: '2' })
    await flushPromises()
    answer(feed([entry('1', { action: 'created' })]))
    await flushPromises()

    expect(get).toHaveBeenCalledTimes(3)
    expect(lines()).toEqual(['Ben Ortiz deleted it', 'Ben Ortiz restored it'])
    expect(button('Show more')).toBeDefined()
  })

  it('drops a "Show more" clicked while a reload runs, once the reload has answered', async () => {
    let reloaded: (value: unknown) => void = () => {}
    let more: (value: unknown) => void = () => {}
    vi.spyOn(client, 'GET')
      .mockResolvedValueOnce(feed([entry('2', { action: 'restored' })], 'cursor-2') as never)
      .mockReturnValueOnce(new Promise((resolve) => (reloaded = resolve)) as never)
      .mockReturnValueOnce(new Promise((resolve) => (more = resolve)) as never)
    const wrapper = mount(ItemHistory, {
      props: {
        kind: 'requirement' as const,
        projectKey: 'ERP',
        number: 7,
        stamp: '1',
        focusHeading: vi.fn(),
      },
      attachTo: document.body,
    })
    await flushPromises()

    await wrapper.setProps({ stamp: '2' })
    button('Show more')!.click()
    await flushPromises()
    reloaded(feed([entry('3', { action: 'deleted' }), entry('2', { action: 'restored' })]))
    await flushPromises()
    more(feed([entry('1', { action: 'created' })]))
    await flushPromises()

    expect(lines()).toEqual(['Ben Ortiz deleted it', 'Ben Ortiz restored it'])
  })

  it('says when "Show more" fails, keeps what it has, and dismissing returns focus to the button', async () => {
    mountHistory(feed([entry('1', { action: 'created' })], 'cursor-1'), NETWORK)
    await flushPromises()

    button('Show more')!.click()
    await flushPromises()

    expect(document.querySelector('[role=alert]')!.textContent).toContain(
      "Couldn't load more entries. Check your connection, then try again.",
    )
    expect(lines()).toEqual(['Ben Ortiz created the requirement'])
    document.querySelector<HTMLButtonElement>('button[aria-label="Dismiss alert"]')!.click()
    await flushPromises()
    expect(document.querySelector('[role=alert]')).toBeNull()
    expect(document.activeElement).toBe(button('Show more'))
  })

  it("shows the error state when the history fails, and Try again goes to the host's heading (UI-FBK-15)", async () => {
    const { focusHeading } = mountHistory(NETWORK, feed([entry('1', { action: 'created' })]))
    await flushPromises()

    expect(document.body.textContent).toContain("Couldn't load the history")
    button('Try again')!.click()
    await flushPromises()

    expect(lines()).toEqual(['Ben Ortiz created the requirement'])
    expect(focusHeading).toHaveBeenCalledOnce()
  })

  it('is busy, and says so, while the history loads', async () => {
    vi.spyOn(client, 'GET').mockReturnValue(new Promise(() => {}) as never)
    mount(ItemHistory, {
      props: {
        kind: 'requirement' as const,
        projectKey: 'ERP',
        number: 7,
        stamp: '1',
        focusHeading: vi.fn(),
      },
      attachTo: document.body,
    })
    await flushPromises()

    expect(document.querySelector('[aria-busy=true]')).not.toBeNull()
    expect(live()).toBe('Loading the history…')
  })

  it('says so when there is no history yet', async () => {
    mountHistory(feed([]))
    await flushPromises()

    expect(document.querySelector('h3')!.textContent!.trim()).toBe('No history yet')
    expect(button('Show more')).toBeUndefined()
  })

  it('clears "N more entries" when it reloads', async () => {
    const { wrapper } = mountHistory(
      feed([entry('2', { action: 'restored' })], 'cursor-2'),
      feed([entry('1', { action: 'created' })]),
      feed([entry('3', { action: 'deleted' })]),
    )
    await flushPromises()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    button('Show more')!.click()
    await flushPromises()
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
    await flushPromises()
    expect(live()).toBe('1 more entry')

    await wrapper.setProps({ stamp: '2' })
    await flushPromises()

    expect(live()).toBe('')
  })

  it('reloads when the requirement changes on the page', async () => {
    const { wrapper } = mountHistory(
      feed([entry('1', { action: 'created' })]),
      feed([entry('2', { action: 'deleted' }), entry('1', { action: 'created' })]),
    )
    await flushPromises()

    await wrapper.setProps({ stamp: '2' })
    await flushPromises()

    expect(lines()).toEqual(['Ben Ortiz deleted it', 'Ben Ortiz created the requirement'])
  })
})

describe("ItemHistory: a task's (S3-C24, DL-439)", () => {
  const taskEntry = (id: string, fields: Partial<Entry> = {}) =>
    entry(id, { entity_type: 'task', entity_id: 't-5', entity_name: 'ERP-TA-5', ...fields })
  function mountTaskHistory(answer: unknown) {
    const get = vi.spyOn(client, 'GET').mockResolvedValueOnce(answer as never)
    mount(ItemHistory, {
      props: { kind: 'task', projectKey: 'ERP', number: 5, stamp: '1', focusHeading: vi.fn() },
      attachTo: document.body,
    })
    return get
  }

  it("asks for the task's feed and says its fields' changes in the task's words", async () => {
    const get = mountTaskHistory(
      feed([
        taskEntry('9', { field_changed: 'status', old_value: 'todo', new_value: 'in_review' }),
        taskEntry('8', { field_changed: 'severity', old_value: null, new_value: 's2' }),
        taskEntry('7', { field_changed: 'due_date', old_value: null, new_value: '2026-12-09' }),
        taskEntry('6', { field_changed: 'time_estimate', old_value: '3', new_value: '1250.5' }),
        taskEntry('5', {
          field_changed: 'assignee_id',
          old_value: 'u-ann',
          old_value_name: 'Ann Lee',
          old_value_is_active: false,
          new_value: null,
        }),
        taskEntry('4', {
          field_changed: 'requirement_id',
          old_value: null,
          new_value: 'r-3',
          new_value_name: 'ERP-RQ-3',
          new_value_is_active: false,
        }),
        taskEntry('3', {
          field_changed: 'phase_id',
          old_value: 'p-gone',
          new_value: 'p-2',
          new_value_name: 'Build',
          new_value_is_active: true,
        }),
        taskEntry('2', {
          action: 'unlinked',
          old_value: 'r-3',
          old_value_name: 'ERP-RQ-3',
          old_value_is_active: false,
        }),
        taskEntry('1', { action: 'created' }),
      ]),
    )
    await flushPromises()

    const due = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(
      new Date(2026, 11, 9),
    )
    expect(lines()).toEqual([
      'Ben Ortiz changed the status from To do to In review',
      `Ben Ortiz changed the severity from none to ${SEVERITY.s2.label}`,
      `Ben Ortiz changed the due date from none to ${due}`,
      `Ben Ortiz changed the estimate from 3 to ${(1250.5).toLocaleString()}`,
      'Ben Ortiz changed the assignee from Ann Lee Deactivated to none',
      'Ben Ortiz changed the requirement from none to ERP-RQ-3 Deleted',
      'Ben Ortiz changed the phase from a deleted phase to Build',
      'Ben Ortiz unlinked requirement ERP-RQ-3 Deleted',
      'Ben Ortiz created the task',
    ])
    expect(get).toHaveBeenCalledWith('/api/projects/{key}/tasks/{number}/activity', {
      params: { path: { key: 'ERP', number: 5 }, query: { before: undefined } },
    })
    await expectNoA11yViolations(document.body)
  })

  it('says what fills an empty one', async () => {
    mountTaskHistory(feed([]))
    await flushPromises()

    expect(document.body.textContent).toContain('Changes to this task show here.')
  })
})
