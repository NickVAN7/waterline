import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { client } from '@/api/client'
import type { components } from '@/api/schema'
import { expectNoA11yViolations } from '@/test/a11y'
import { failed, ok } from '@/test/api'
import { taskId, taskRead } from '@/test/tasks'

import RequirementTasks from './RequirementTasks.vue'

type Subtask = components['schemas']['SubtaskItem']

const TASKS = [
  taskRead(4, 'Load vendors', {
    status: 'done',
    assignee_name: 'Ana Ruiz',
    assignee_is_active: true,
  }),
  taskRead(9, 'Map fields', {
    status: 'in_progress',
    assignee_name: 'Gus Gone',
    assignee_is_active: false,
  }),
  taskRead(12, 'Old approach', { status: 'cancelled' }),
]
const list = (items = TASKS, truncated = false) => ok({ items, truncated })
const SERVER = failed(500, {
  code: 'internal_error',
  message: '',
  details: {},
  request_id: 'abc12345',
})
const subtask = (number: number, title: string, is_done: boolean): Subtask => ({
  id: taskId(200 + number),
  number,
  title,
  description: '',
  is_done,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
})

async function mountTasks(subtasks: boolean, ...answers: unknown[]) {
  return mountAt(3, subtasks, ...answers)
}
async function mountAt(level: 2 | 3, subtasks: boolean, ...answers: unknown[]) {
  const get = vi.spyOn(client, 'GET')
  for (const answer of answers) get.mockResolvedValueOnce(answer as never)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      {
        path: '/:orgSlug/projects/:key/tasks/:number',
        name: 'project-task',
        component: { template: '<div />' },
      },
    ],
  })
  await router.push('/acme/projects/ERP/tasks/1')
  const focusHeading = vi.fn()
  mount(RequirementTasks, {
    props: { projectKey: 'ERP', number: 7, level, subtasks, focusHeading },
    global: { plugins: [router] },
    attachTo: document.body,
  })
  await flushPromises()
  return { get, focusHeading }
}

const rows = () =>
  [...document.querySelectorAll('section > ul > li > div:first-child')].map((row) =>
    [...row.children]
      .map((part) => part.textContent!.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join(' | '),
  )
const toggle = (id: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="Subtasks of ${id}"]`)!

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})
enableAutoUnmount(afterEach)

describe('RequirementTasks (DL-440)', () => {
  it("lists the requirement's tasks, each linked to its page, with done of the live ones", async () => {
    const { get } = await mountTasks(false, list())

    expect(get).toHaveBeenCalledWith('/api/projects/{key}/requirements/{number}/tasks', {
      params: { path: { key: 'ERP', number: 7 } },
    })
    expect(rows()).toEqual([
      'ERP-TA-4 | Load vendors | Status: Done | Ana Ruiz',
      'ERP-TA-9 | Map fields | Status: In progress | Gus Gone Deactivated',
      'ERP-TA-12 | Old approach | Status: Cancelled | Unassigned',
    ])
    // Cancelled left out, as the tree's coverage (design-doc §6).
    expect(document.querySelector('h3 + p')!.textContent!.trim()).toBe(
      '1 of 2 done · 1 cancelled, not counted',
    )
    const link = document.querySelector('a')!
    expect(link.getAttribute('href')).toBe('/acme/projects/ERP/tasks/4')
    expect(document.querySelector('button')).toBeNull()
    await expectNoA11yViolations(document.body)
  })

  it('says when every task is cancelled, none counted', async () => {
    await mountTasks(false, list([TASKS[2]!]))

    expect(document.querySelector('h3 + p')!.textContent!.trim()).toBe('1 cancelled, not counted')
  })

  it('says none deliver it, with no count', async () => {
    await mountTasks(false, list([]))

    expect(document.body.textContent).toContain('No tasks deliver this requirement yet.')
    expect(document.querySelector('h3 + p')).toBeNull()
  })

  it('shows a failed load with Try again, which loads it and moves focus on', async () => {
    const { focusHeading } = await mountTasks(false, SERVER, list())

    ;[...document.querySelectorAll('button')]
      .find((b) => b.textContent!.includes('Try again'))!
      .click()
    await flushPromises()

    expect(rows()).toHaveLength(3)
    // In the review, its own heading, beside the other sections' (UI-FBK-15).
    expect(document.activeElement).toBe(document.querySelector('h3'))
    expect(focusHeading).not.toHaveBeenCalled()
  })

  it("in the tab, an empty list is the tabs' empty state, and Try again goes to the host's heading", async () => {
    const { focusHeading } = await mountAt(2, false, SERVER, list([]))

    ;[...document.querySelectorAll('button')]
      .find((b) => b.textContent!.includes('Try again'))!
      .click()
    await flushPromises()

    expect(focusHeading).toHaveBeenCalledOnce()
    expect(document.querySelector('h3')!.textContent!.trim()).toBe('No tasks yet')
    expect(document.body.textContent).toContain('No tasks deliver this requirement yet.')
  })

  it('says a truncated list shows only the first ones', async () => {
    await mountTasks(false, list(TASKS, true))

    expect(document.body.textContent).toContain('Showing the first 3 tasks.')
  })

  it('says it is loading, outside the busy region (WCAG 4.1.3)', async () => {
    vi.spyOn(client, 'GET').mockReturnValueOnce(new Promise(() => {}) as never)
    await mountAt(3, false)

    expect(document.querySelector('p[aria-live=polite]')!.textContent).toBe('Loading the tasks…')
  })

  it('in the review, opens a task to its subtasks, loaded once, read as done or not', async () => {
    const { get } = await mountTasks(
      true,
      list(),
      ok({ items: [subtask(1, 'Pull list', true), subtask(2, 'Dedupe', false)], truncated: false }),
    )
    const button = toggle('ERP-TA-9')
    expect(button.getAttribute('aria-expanded')).toBe('false')

    button.click()
    await flushPromises()

    expect(get).toHaveBeenLastCalledWith('/api/projects/{key}/tasks/{number}/subtasks', {
      params: { path: { key: 'ERP', number: 9 } },
    })
    expect(button.getAttribute('aria-expanded')).toBe('true')
    const shown = document.getElementById(button.getAttribute('aria-controls')!)!
    expect([...shown.querySelectorAll('li')].map((li) => li.textContent!.trim())).toEqual([
      'Done: Pull listERP-TA-9.1',
      'Not done: DedupeERP-TA-9.2',
    ])
    await expectNoA11yViolations(document.body)

    button.click()
    await flushPromises()
    button.click()
    await flushPromises()
    expect(get).toHaveBeenCalledTimes(2)
  })

  it("says when a task's subtasks fail to load, focus kept on its toggle, and tries again", async () => {
    await mountTasks(true, list(), SERVER, ok({ items: [], truncated: false }))

    toggle('ERP-TA-4').focus()
    toggle('ERP-TA-4').click()
    await flushPromises()
    expect(document.body.textContent).toContain('the subtasks')
    expect(document.body.textContent).toContain('Reference: abc12345')
    // The first failure came from opening it: focus stays where it was.
    expect(document.activeElement).toBe(toggle('ERP-TA-4'))
    ;[...document.querySelectorAll('button')]
      .find((b) => b.textContent!.includes('Try again'))!
      .click()
    await flushPromises()

    expect(document.body.textContent).toContain('No subtasks.')
    expect(document.activeElement).toBe(toggle('ERP-TA-4'))
  })

  it('keeps Try again, pending and focused, while it runs', async () => {
    await mountTasks(true, list(), SERVER)
    toggle('ERP-TA-4').click()
    await flushPromises()
    vi.mocked(client.GET).mockReturnValueOnce(new Promise(() => {}) as never)
    const retry = [...document.querySelectorAll('button')].find((b) =>
      b.textContent!.includes('Try again'),
    )!
    retry.focus()

    retry.click()
    await flushPromises()

    const shown = [...document.querySelectorAll('button')].find((b) =>
      b.closest('[id$=-subtasks-4]'),
    )!
    expect(document.activeElement).toBe(shown)
    expect(shown.getAttribute('aria-disabled')).toBe('true')
  })

  it('treats a failed task opened again as a first opening: focus stays on its toggle', async () => {
    await mountTasks(true, list(), SERVER, SERVER)
    toggle('ERP-TA-4').click()
    await flushPromises()
    toggle('ERP-TA-4').click()
    await flushPromises()

    toggle('ERP-TA-4').focus()
    toggle('ERP-TA-4').click()
    await flushPromises()

    expect(document.activeElement).toBe(toggle('ERP-TA-4'))
    expect(document.querySelector('[role=alert]')).toBeNull()
  })

  it("keeps focus on Try again when a task's subtasks fail again", async () => {
    await mountTasks(true, list(), SERVER, SERVER)
    toggle('ERP-TA-4').click()
    await flushPromises()

    ;[...document.querySelectorAll('button')]
      .find((b) => b.textContent!.includes('Try again'))!
      .click()
    await flushPromises()

    expect(document.activeElement!.textContent).toContain('Try again')
    expect(document.querySelector('[role=alert]')).not.toBeNull()
  })
})
