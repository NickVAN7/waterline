import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { client } from '@/api/client'
import type { components } from '@/api/schema'
import { ANNOUNCE_DELAY_MS } from '@/composables/useFormErrors'
import { expectNoA11yViolations } from '@/test/a11y'
import { failed, noContent, ok, validationFailed } from '@/test/api'
import { stubDialog, stubResizeObserver } from '@/test/overlay'
import { taskId, taskRead } from '@/test/tasks'

import TaskSubtasks from './TaskSubtasks.vue'

type Subtask = components['schemas']['SubtaskItem']

const subtask = (number: number, title: string, is_done = false): Subtask => ({
  id: taskId(100 + number),
  number,
  title,
  description: '',
  is_done,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
})
const THREE = [
  subtask(1, 'Draft the mapping', true),
  subtask(2, 'Load the vendors'),
  subtask(4, 'Reconcile'),
]
const listOf = (items: Subtask[], truncated = false) => ok({ items, truncated })
const MANAGER = taskRead(5, 'Vendor load', {
  allowed_actions: ['task.view', 'subtask.manage'],
  subtasks_done: 1,
  subtasks_total: 3,
})
const READER = taskRead(5, 'Vendor load', { allowed_actions: ['task.view'] })
const NOT_FOUND = failed(404, { code: 'not_found', message: '', details: {} })
const FORBIDDEN = failed(403, { code: 'forbidden', message: '', details: {} })

function mountChecklist(task = MANAGER, ...lists: unknown[]) {
  const get = vi.spyOn(client, 'GET')
  for (const answer of lists) get.mockResolvedValueOnce(answer as never)
  const reload = vi.fn(async () => {})
  const focusHeading = vi.fn()
  const wrapper = mount(TaskSubtasks, {
    props: { projectKey: 'ERP', task, reload, focusHeading },
    global: { plugins: [PrimeVue], stubs: { transition: false } },
    attachTo: document.body,
  })
  return { wrapper, get, reload, focusHeading }
}

// Each row's parts as they read: the title (and its done or not, without the box), then the ID.
const rows = () =>
  [...document.querySelectorAll('li[data-subtask]')].map((li) =>
    [...li.children]
      .map((part) => part.textContent!.trim())
      .filter(Boolean)
      .join(' '),
  )
const count = () => document.querySelector('h2 + p')?.textContent!.trim()
const box = (title: string) =>
  document.querySelector<HTMLInputElement>(
    `#${CSS.escape(
      [...document.querySelectorAll('label')].find((l) => l.textContent!.trim() === title)!.htmlFor,
    )}`,
  )!
const menuButton = (id: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="More actions for ${id}"]`)!
const menuItems = () =>
  [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].map((li) => li.textContent!.trim())
async function choose(id: string, label: string) {
  menuButton(id).click()
  await flushPromises()
  const item = [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].find(
    (li) => li.textContent!.trim() === label,
  )!
  item.querySelector<HTMLElement>('[data-pc-section=itemcontent]')!.click()
  await flushPromises()
}
const addField = () => document.querySelector<HTMLInputElement>('form input[type=text]')!
const said = async () => {
  await vi.advanceTimersByTimeAsync(ANNOUNCE_DELAY_MS)
  return [...document.querySelectorAll('p[aria-live=polite]')].map((p) => p.textContent!.trim())
}

beforeEach(() => {
  stubResizeObserver()
  stubDialog()
})
afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  vi.useRealTimers()
})
enableAutoUnmount(afterEach)

describe('TaskSubtasks', () => {
  it('lists the titles in order with their IDs and "1 of 3 done", from the task\'s list', async () => {
    const { get } = mountChecklist(MANAGER, listOf(THREE))
    await flushPromises()

    expect(rows()).toEqual([
      'Draft the mapping ERP-TA-5.1 Add description',
      'Load the vendors ERP-TA-5.2 Add description',
      'Reconcile ERP-TA-5.4 Add description',
    ])
    expect(count()).toBe('1 of 3 done')
    expect(box('Draft the mapping').checked).toBe(true)
    expect(box('Load the vendors').checked).toBe(false)
    expect(get).toHaveBeenCalledWith('/api/projects/{key}/tasks/{number}/subtasks', {
      params: { path: { key: 'ERP', number: 5 } },
    })
    await expectNoA11yViolations(document.body)
  })

  it('says there are none, with no count, and still offers Add', async () => {
    mountChecklist(taskRead(5, 'Vendor load', { allowed_actions: ['subtask.manage'] }), listOf([]))
    await flushPromises()

    expect(document.body.textContent).toContain('No subtasks.')
    expect(count()).toBeUndefined()
    expect(addField()).toBeTruthy()
  })

  it('shows a failed load with Try again, which loads it', async () => {
    const { focusHeading } = mountChecklist(
      MANAGER,
      failed(500, { code: 'internal_error', message: '', details: {} }),
      listOf(THREE),
    )
    await flushPromises()

    expect(document.body.textContent).toContain('the subtasks')
    const retry = [...document.querySelectorAll('button')].find((b) =>
      b.textContent!.includes('Try again'),
    )!
    retry.click()
    await flushPromises()
    expect(rows()).toHaveLength(3)
    // Try again went with the failure: focus moves on (UI-FBK-15).
    expect(focusHeading).toHaveBeenCalledOnce()
  })

  it('keeps focus on the new Try again when it fails again', async () => {
    const SERVER = failed(500, { code: 'internal_error', message: '', details: {} })
    const { focusHeading } = mountChecklist(MANAGER, SERVER, SERVER)
    await flushPromises()

    ;[...document.querySelectorAll('button')]
      .find((b) => b.textContent!.includes('Try again'))!
      .click()
    await flushPromises()

    expect(focusHeading).not.toHaveBeenCalled()
    expect(document.activeElement!.textContent).toContain('Try again')
  })

  it('without subtask.manage, reads each done or not in words, with no box, menu, or Add', async () => {
    mountChecklist(READER, listOf(THREE))
    await flushPromises()

    expect(rows()).toEqual([
      'Done: Draft the mapping ERP-TA-5.1',
      'Not done: Load the vendors ERP-TA-5.2',
      'Not done: Reconcile ERP-TA-5.4',
    ])
    expect(document.querySelector('input')).toBeNull()
    expect(document.querySelector('button[aria-haspopup=menu]')).toBeNull()
    await expectNoA11yViolations(document.body)
  })

  it('checks one off through the server, the count following, and says so', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    mountChecklist(MANAGER, listOf(THREE))
    await flushPromises()
    const patch = vi
      .spyOn(client, 'PATCH')
      .mockResolvedValueOnce(ok({ ...THREE[1]!, is_done: true }))

    box('Load the vendors').click()
    await flushPromises()

    expect(patch).toHaveBeenCalledWith('/api/projects/{key}/tasks/{number}/subtasks/{n}', {
      params: { path: { key: 'ERP', number: 5, n: 2 } },
      body: { is_done: true },
    })
    expect(box('Load the vendors').checked).toBe(true)
    expect(count()).toBe('2 of 3 done')
    expect(await said()).toContain('ERP-TA-5.2 done.')
  })

  it('puts the box back and says why when the server refuses, reloading what the user may do', async () => {
    const { reload, get } = mountChecklist(MANAGER, listOf(THREE), listOf(THREE))
    await flushPromises()
    vi.spyOn(client, 'PATCH').mockResolvedValueOnce(FORBIDDEN)

    box('Load the vendors').click()
    await flushPromises()

    expect(box('Load the vendors').checked).toBe(false)
    expect(reload).toHaveBeenCalledOnce()
    expect(get).toHaveBeenCalledTimes(2)
    expect(document.querySelector('[role=alert]')!.textContent).toContain(
      "You can't change ERP-TA-5.2.",
    )
  })

  it('reloads the list when the subtask is gone since it loaded', async () => {
    mountChecklist(MANAGER, listOf(THREE), listOf([THREE[0]!, THREE[2]!]))
    await flushPromises()
    vi.spyOn(client, 'PATCH').mockResolvedValueOnce(NOT_FOUND)

    box('Load the vendors').click()
    await flushPromises()

    expect(rows()).toHaveLength(2)
    expect(document.querySelector('[role=alert]')!.textContent).toContain(
      "ERP-TA-5.2 isn't there any more.",
    )
  })

  it('adds one at the bottom, the field cleared and keeping focus for the next', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    mountChecklist(MANAGER, listOf(THREE))
    await flushPromises()
    const post = vi.spyOn(client, 'POST').mockResolvedValueOnce(ok(subtask(5, 'Sign off'), 201))

    const field = addField()
    field.value = 'Sign off'
    field.dispatchEvent(new Event('input'))
    field.form!.requestSubmit()
    await flushPromises()

    expect(post).toHaveBeenCalledWith('/api/projects/{key}/tasks/{number}/subtasks', {
      params: { path: { key: 'ERP', number: 5 } },
      body: { title: 'Sign off', description: '' },
    })
    expect(rows().at(-1)).toBe('Sign off ERP-TA-5.5 Add description')
    expect(count()).toBe('1 of 4 done')
    expect(addField().value).toBe('')
    expect(document.activeElement).toBe(addField())
    expect(await said()).toContain('Added ERP-TA-5.5.')
  })

  it("shows the server's 422 under the Add field, focus on it", async () => {
    mountChecklist(MANAGER, listOf(THREE))
    await flushPromises()
    vi.spyOn(client, 'POST').mockResolvedValueOnce(
      validationFailed([
        {
          loc: ['body', 'title'],
          message: 'Use 200 characters or fewer.',
          type: 'string_too_long',
        },
      ]),
    )

    addField().value = 'x'.repeat(201)
    addField().dispatchEvent(new Event('input'))
    addField().form!.requestSubmit()
    await flushPromises()

    expect(addField().getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(addField())
    expect(document.body.textContent).toContain('Use 200 characters or fewer.')
    expect(rows()).toHaveLength(3)
  })

  it('sends nothing on an empty Add: the end of typing, not a mistake', async () => {
    mountChecklist(MANAGER, listOf(THREE))
    await flushPromises()
    const post = vi.spyOn(client, 'POST')

    addField().value = '   '
    addField().dispatchEvent(new Event('input'))
    addField().form!.requestSubmit()
    await flushPromises()

    expect(post).not.toHaveBeenCalled()
    expect(document.querySelector('[aria-invalid=true]')).toBeNull()
  })

  it('says a refused Add in the section, the Add form gone with the right to add', async () => {
    const { reload, wrapper } = mountChecklist(MANAGER, listOf(THREE))
    await flushPromises()
    vi.spyOn(client, 'POST').mockResolvedValueOnce(FORBIDDEN)
    reload.mockImplementationOnce(async () => {
      await wrapper.setProps({ task: READER })
    })

    addField().value = 'Sign off'
    addField().dispatchEvent(new Event('input'))
    addField().form!.requestSubmit()
    await flushPromises()

    expect(document.querySelector('input[type=text]')).toBeNull()
    const alert = document.querySelector<HTMLElement>('[role=alert]')!
    expect(alert.textContent).toContain("You can't add subtasks to ERP-TA-5.")
    expect(document.activeElement).toBe(alert)
  })

  it('counts a typed Add title or a changed rename as unsaved, for the panel to ask (DL-323)', async () => {
    const { wrapper } = mountChecklist(MANAGER, listOf(THREE))
    await flushPromises()
    const dirty = () => (wrapper.vm as unknown as { dirty: boolean }).dirty

    expect(dirty()).toBe(false)
    await wrapper.find('form input').setValue('Sign off')
    expect(dirty()).toBe(true)
    await wrapper.find('form input').setValue('  ')
    await choose('ERP-TA-5.2', 'Rename')
    expect(dirty()).toBe(false)
    const field = document.activeElement as HTMLInputElement
    field.value = 'Load all vendors'
    field.dispatchEvent(new Event('input'))
    expect(dirty()).toBe(true)
  })

  it('renames one in place from its menu, focus back on the menu, and Esc cancels', async () => {
    mountChecklist(MANAGER, listOf(THREE))
    await flushPromises()
    const patch = vi
      .spyOn(client, 'PATCH')
      .mockResolvedValueOnce(ok({ ...THREE[1]!, title: 'Load all vendors' }))

    await choose('ERP-TA-5.2', 'Rename')
    const field = document.activeElement as HTMLInputElement
    expect(field.value).toBe('Load the vendors')
    field.value = 'Load all vendors'
    field.dispatchEvent(new Event('input'))
    field.form!.requestSubmit()
    await flushPromises()

    expect(patch).toHaveBeenCalledExactlyOnceWith(
      '/api/projects/{key}/tasks/{number}/subtasks/{n}',
      {
        params: { path: { key: 'ERP', number: 5, n: 2 } },
        body: { title: 'Load all vendors' },
      },
    )
    expect(rows()[1]).toBe('Load all vendors ERP-TA-5.2 Add description')
    expect(document.activeElement).toBe(menuButton('ERP-TA-5.2'))

    await choose('ERP-TA-5.4', 'Rename')
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.activeElement!.dispatchEvent(esc)
    await flushPromises()
    expect(esc.defaultPrevented).toBe(true)
    expect(rows()[2]).toBe('Reconcile ERP-TA-5.4 Add description')
    expect(document.activeElement).toBe(menuButton('ERP-TA-5.4'))
    // The cancelled rename sent nothing: still only the first one's.
    expect(patch.mock.calls).toHaveLength(1)
  })

  it("keeps the first one's Move up and the last one's Move down listed with their reasons", async () => {
    mountChecklist(MANAGER, listOf(THREE))
    await flushPromises()

    menuButton('ERP-TA-5.1').click()
    await flushPromises()

    expect(menuItems()).toEqual([
      'Rename',
      'Move to top (already first)',
      'Move up (already first)',
      'Move down',
      'Move to bottom',
      'Delete…',
    ])
    await expectNoA11yViolations(document.body)
  })

  it('moves one down after its neighbor, the list reloaded, focus kept on its menu', async () => {
    const reordered = [THREE[0]!, THREE[2]!, THREE[1]!]
    const { get } = mountChecklist(MANAGER, listOf(THREE), listOf(reordered))
    await flushPromises()
    const post = vi.spyOn(client, 'POST').mockResolvedValueOnce(ok(THREE[1]!))

    await choose('ERP-TA-5.2', 'Move down')
    await flushPromises()

    expect(post).toHaveBeenCalledWith('/api/projects/{key}/tasks/{number}/subtasks/{n}/move', {
      params: { path: { key: 'ERP', number: 5, n: 2 } },
      body: { after_id: THREE[2]!.id },
    })
    expect(get).toHaveBeenCalledTimes(2)
    expect(rows().map((r) => r.split(' ERP')[0])).toEqual([
      'Draft the mapping',
      'Reconcile',
      'Load the vendors',
    ])
    expect(document.activeElement).toBe(menuButton('ERP-TA-5.2'))
  })

  it.each([
    ['Move up', 'ERP-TA-5.4', { before_id: THREE[1]!.id }],
    ['Move to top', 'ERP-TA-5.4', { before_id: THREE[0]!.id }],
    ['Move to bottom', 'ERP-TA-5.1', {}],
  ])('%s sends its neighbor, or none for the bottom', async (label, id, body) => {
    mountChecklist(MANAGER, listOf(THREE), listOf(THREE))
    await flushPromises()
    const post = vi.spyOn(client, 'POST').mockResolvedValueOnce(ok(THREE[0]!))

    await choose(id, label)
    await flushPromises()

    expect(post).toHaveBeenCalledWith('/api/projects/{key}/tasks/{number}/subtasks/{n}/move', {
      params: { path: { key: 'ERP', number: 5, n: Number(id.split('.')[1]) } },
      body,
    })
  })

  it("dismissing a row's failure goes back to its box, not the top (UI-FBK-13)", async () => {
    const { focusHeading } = mountChecklist(MANAGER, listOf(THREE))
    await flushPromises()
    vi.spyOn(client, 'PATCH').mockResolvedValueOnce(
      failed(500, { code: 'internal_error', message: '', details: {} }),
    )
    box('Load the vendors').click()
    await flushPromises()

    document.querySelector<HTMLButtonElement>('[role=alert] button')!.click()
    await flushPromises()

    expect(document.querySelector('[role=alert]')).toBeNull()
    expect(document.activeElement).toBe(box('Load the vendors'))
    expect(focusHeading).not.toHaveBeenCalled()
    // Said too (UI-FBK-13, DL-448).
    await vi.waitFor(() =>
      expect(
        [...document.querySelectorAll('[aria-live=polite]')].map((p) => p.textContent!.trim()),
      ).toContain('Alert dismissed'),
    )
  })

  it("dismissing a failed move's alert goes back to the row's menu", async () => {
    mountChecklist(MANAGER, listOf(THREE))
    await flushPromises()
    vi.spyOn(client, 'POST').mockResolvedValueOnce(
      failed(500, { code: 'internal_error', message: '', details: {} }),
    )
    await choose('ERP-TA-5.2', 'Move down')

    document.querySelector<HTMLButtonElement>('[role=alert] button')!.click()
    await flushPromises()

    expect(document.activeElement).toBe(menuButton('ERP-TA-5.2'))
  })

  it("ties each box to its row's ID: two subtasks may share a title", async () => {
    mountChecklist(MANAGER, listOf(THREE))
    await flushPromises()

    const described = box('Load the vendors').getAttribute('aria-describedby')!
    expect(document.getElementById(described)!.textContent!.trim()).toBe('ERP-TA-5.2')
  })

  it('refuses an empty rename at its field, sending nothing', async () => {
    mountChecklist(MANAGER, listOf(THREE))
    await flushPromises()
    const patch = vi.spyOn(client, 'PATCH')

    await choose('ERP-TA-5.2', 'Rename')
    const field = document.activeElement as HTMLInputElement
    field.value = '  '
    field.dispatchEvent(new Event('input'))
    field.form!.requestSubmit()
    await flushPromises()

    expect(patch).not.toHaveBeenCalled()
    expect(field.getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(field)
  })

  it("shows a rename's 422 at its field, the form kept", async () => {
    mountChecklist(MANAGER, listOf(THREE))
    await flushPromises()
    vi.spyOn(client, 'PATCH').mockResolvedValueOnce(
      validationFailed([
        {
          loc: ['body', 'title'],
          message: 'Use 200 characters or fewer.',
          type: 'string_too_long',
        },
      ]),
    )

    await choose('ERP-TA-5.2', 'Rename')
    const field = document.activeElement as HTMLInputElement
    field.value = 'x'.repeat(201)
    field.dispatchEvent(new Event('input'))
    field.form!.requestSubmit()
    await flushPromises()

    expect(document.body.textContent).toContain('Use 200 characters or fewer.')
    expect(document.activeElement).toBe(field)
  })

  it("counts from the task's read above the list's cap", async () => {
    const big = taskRead(5, 'Vendor load', {
      allowed_actions: ['subtask.manage'],
      subtasks_done: 1200,
      subtasks_total: 2500,
    })
    mountChecklist(big, listOf(THREE, true))
    await flushPromises()

    expect(count()).toBe('1200 of 2500 done')
    expect(document.body.textContent).toContain('Showing the first 3 subtasks.')
  })

  it('after deleting the last row, puts focus on the one before it', async () => {
    mountChecklist(MANAGER, listOf(THREE), listOf([THREE[0]!, THREE[1]!]))
    await flushPromises()
    vi.spyOn(client, 'DELETE').mockResolvedValueOnce(noContent())

    await choose('ERP-TA-5.4', 'Delete…')
    const dialog = document.querySelector('dialog[open]')!
    ;[...dialog.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Delete')!.click()
    await flushPromises()

    expect(document.activeElement).toBe(menuButton('ERP-TA-5.2'))
  })

  it('deletes one only once confirmed, focus on the next row', async () => {
    mountChecklist(MANAGER, listOf(THREE), listOf([THREE[0]!, THREE[2]!]))
    await flushPromises()
    const del = vi.spyOn(client, 'DELETE').mockResolvedValueOnce(noContent())

    await choose('ERP-TA-5.2', 'Delete…')
    const dialog = document.querySelector('dialog[open]')!
    expect(dialog.textContent).toContain('Delete ERP-TA-5.2?')
    expect(dialog.textContent).toContain('"Load the vendors" is deleted for good.')
    await expectNoA11yViolations(document.body)
    ;[...dialog.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Delete')!.click()
    await flushPromises()

    expect(del).toHaveBeenCalledWith('/api/projects/{key}/tasks/{number}/subtasks/{n}', {
      params: { path: { key: 'ERP', number: 5, n: 2 } },
    })
    expect(rows()).toHaveLength(2)
    expect(document.activeElement).toBe(menuButton('ERP-TA-5.4'))
  })

  it('sends nothing when the delete is cancelled', async () => {
    mountChecklist(MANAGER, listOf(THREE))
    await flushPromises()
    const del = vi.spyOn(client, 'DELETE')

    await choose('ERP-TA-5.2', 'Delete…')
    const dialog = document.querySelector('dialog[open]')!
    ;[...dialog.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Cancel')!.click()
    await flushPromises()

    expect(del).not.toHaveBeenCalled()
    expect(rows()).toHaveLength(3)
  })

  describe('descriptions', () => {
    const WITH = [{ ...subtask(1, 'Draft the mapping'), description: 'Use the **vendor** sheet.' }]
    const li = (n: number) =>
      document.querySelector<HTMLElement>(`li[data-subtask="${taskId(100 + n)}"]`)!
    const inRow = (n: number, text: string) =>
      [...li(n).querySelectorAll<HTMLButtonElement>('button')].find(
        (b) => b.textContent!.trim() === text,
      )!
    const disclosure = (n: number) =>
      li(n).querySelector<HTMLButtonElement>('button[data-description]')!
    const inDialog = async (text: string) => {
      const dialog = document.querySelector('dialog[open]')!
      ;[...dialog.querySelectorAll('button')].find((b) => b.textContent!.trim() === text)!.click()
      await flushPromises()
    }
    const type = async (value: string) => {
      const area = document.querySelector<HTMLTextAreaElement>('textarea')!
      area.value = value
      area.dispatchEvent(new Event('input'))
      await flushPromises()
    }

    it("opens a subtask's description, read with Edit for a manager", async () => {
      mountChecklist(MANAGER, listOf([...WITH, subtask(2, 'Load the vendors')]))
      await flushPromises()

      expect(disclosure(1).textContent!.trim()).toBe('Description')
      expect(disclosure(1).getAttribute('aria-label')).toBe('Description of ERP-TA-5.1')
      expect(disclosure(1).getAttribute('aria-expanded')).toBe('false')
      expect(disclosure(2).getAttribute('aria-label')).toBe('Add description to ERP-TA-5.2')
      disclosure(1).click()
      await flushPromises()

      expect(disclosure(1).getAttribute('aria-expanded')).toBe('true')
      expect(li(1).querySelector('strong')!.textContent).toBe('vendor')
      // Several may be open: each Edit is told apart by its row's ID.
      const described = inRow(1, 'Edit').getAttribute('aria-describedby')!
      expect(document.getElementById(described)!.textContent).toBe('ERP-TA-5.1')
      await expectNoA11yViolations(document.body)
    })

    it('adds a description and saves it', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      const { wrapper } = mountChecklist(MANAGER, listOf(THREE))
      await flushPromises()
      const dirty = () => (wrapper.vm as unknown as { dirty: boolean }).dirty
      const patch = vi
        .spyOn(client, 'PATCH')
        .mockResolvedValueOnce(ok({ ...THREE[1]!, description: 'Needs the new sheet.' }))

      disclosure(2).click()
      await flushPromises()
      expect(document.activeElement).toBe(document.querySelector('textarea'))
      expect(dirty()).toBe(false)
      await type('Needs the new sheet.')
      expect(dirty()).toBe(true)
      inRow(2, 'Save').click()
      await flushPromises()

      expect(patch).toHaveBeenCalledWith('/api/projects/{key}/tasks/{number}/subtasks/{n}', {
        params: { path: { key: 'ERP', number: 5, n: 2 } },
        body: { description: 'Needs the new sheet.' },
      })
      expect(disclosure(2).textContent!.trim()).toBe('Description')
      expect(li(2).textContent).toContain('Needs the new sheet.')
      expect(document.activeElement).toBe(disclosure(2))
      expect(await said()).toContain('ERP-TA-5.2 description saved.')
      expect(dirty()).toBe(false)
    })

    it('cancels with Cancel or Esc, sending nothing, and closes an empty one', async () => {
      mountChecklist(MANAGER, listOf([...WITH, subtask(2, 'Load the vendors')]))
      await flushPromises()
      const patch = vi.spyOn(client, 'PATCH')

      disclosure(2).click()
      await flushPromises()
      await type('x')
      inRow(2, 'Cancel').click()
      await flushPromises()
      expect(li(2).querySelector('textarea')).toBeNull()
      expect(disclosure(2).getAttribute('aria-expanded')).toBe('false')
      expect(document.activeElement).toBe(disclosure(2))

      disclosure(1).click()
      await flushPromises()
      inRow(1, 'Edit').click()
      await flushPromises()
      const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      document.querySelector('textarea')!.dispatchEvent(esc)
      await flushPromises()
      // Cancelled here, so the side panel around it stays open.
      expect(esc.defaultPrevented).toBe(true)
      expect(document.activeElement).toBe(disclosure(1))
      expect(li(1).querySelector('textarea')).toBeNull()
      expect(li(1).querySelector('strong')).toBeTruthy()
      expect(patch).not.toHaveBeenCalled()
    })

    it('closes the row when an empty description is saved, and offers Add description', async () => {
      mountChecklist(MANAGER, listOf(WITH))
      await flushPromises()
      vi.spyOn(client, 'PATCH').mockResolvedValueOnce(ok({ ...WITH[0]!, description: '' }))

      disclosure(1).click()
      await flushPromises()
      inRow(1, 'Edit').click()
      await flushPromises()
      await type('')
      inRow(1, 'Save').click()
      await flushPromises()

      expect(disclosure(1).textContent!.trim()).toBe('Add description')
      expect(disclosure(1).getAttribute('aria-expanded')).toBe('false')
    })

    it('a viewer sees Description only where there is one, and no Edit', async () => {
      mountChecklist(READER, listOf([...WITH, subtask(2, 'Load the vendors')]))
      await flushPromises()

      expect(disclosure(1).textContent!.trim()).toBe('Description')
      expect(li(2).querySelector('button')).toBeNull()
      disclosure(1).click()
      await flushPromises()
      expect(li(1).textContent).toContain('vendor')
      expect(inRow(1, 'Edit')).toBeUndefined()
      await expectNoA11yViolations(document.body)
    })

    it('shows a 422 at the editor with the text kept, then a 403 in the alert with a reload', async () => {
      const { reload, get } = mountChecklist(MANAGER, listOf(THREE), listOf(THREE))
      await flushPromises()
      const patch = vi.spyOn(client, 'PATCH').mockResolvedValueOnce(
        validationFailed([
          {
            loc: ['body', 'description'],
            message: 'Use fewer characters.',
            type: 'string_too_long',
          },
        ]),
      )
      disclosure(2).click()
      await flushPromises()
      await type('too long')
      inRow(2, 'Save').click()
      await flushPromises()
      expect(li(2).textContent).toContain('Use fewer characters.')
      expect(document.querySelector<HTMLTextAreaElement>('textarea')!.value).toBe('too long')

      patch.mockResolvedValueOnce(FORBIDDEN)
      inRow(2, 'Save').click()
      await flushPromises()
      expect(reload).toHaveBeenCalled()
      expect(get).toHaveBeenCalledTimes(2)
      expect(document.querySelector('[role=alert]')!.textContent).toContain(
        "You can't change ERP-TA-5.2.",
      )
      // Refused with no description to read, the row closes rather than show an empty view.
      expect(li(2).querySelector('textarea')).toBeNull()
      expect(disclosure(2).getAttribute('aria-expanded')).toBe('false')
    })

    it('says any other failed save in the alert, the text kept', async () => {
      mountChecklist(MANAGER, listOf(THREE))
      await flushPromises()
      vi.spyOn(client, 'PATCH').mockResolvedValueOnce(
        failed(500, { code: 'internal_error', message: '', details: {} }),
      )
      disclosure(2).click()
      await flushPromises()
      await type('x')
      inRow(2, 'Save').click()
      await flushPromises()

      expect(document.querySelector('[role=alert]')!.textContent).toContain(
        "Couldn't save the description. Try again in a moment.",
      )
      expect(document.querySelector('textarea')!.value).toBe('x')
    })

    it("renders a heading in a subtask's description under the Subtasks h2", async () => {
      mountChecklist(MANAGER, listOf([{ ...subtask(1, 'Draft'), description: '# Steps' }]))
      await flushPromises()
      disclosure(1).click()
      await flushPromises()

      expect(li(1).querySelector('h3')!.textContent).toBe('Steps')
    })

    it("asks before another row's editor drops typed text, and keeps it on Keep editing", async () => {
      const { wrapper } = mountChecklist(MANAGER, listOf(THREE))
      await flushPromises()
      const dirty = () => (wrapper.vm as unknown as { dirty: boolean }).dirty
      disclosure(2).click()
      await flushPromises()
      await type('typed for two')

      disclosure(4).click()
      await flushPromises()
      expect(document.querySelector('dialog[open] h2')!.textContent).toBe('Discard your changes?')
      expect(document.querySelector('dialog[open]')!.textContent).toContain(
        "Your edits to the description of ERP-TA-5.2 aren't saved. Opening the editor of ERP-TA-5.4 discards them.",
      )
      await inDialog('Keep editing')
      expect(li(2).querySelector('textarea')!.value).toBe('typed for two')
      expect(disclosure(4).getAttribute('aria-expanded')).toBe('false')
      expect(dirty()).toBe(true)

      disclosure(4).click()
      await flushPromises()
      await inDialog('Discard changes')
      expect(li(2).querySelector('textarea')).toBeNull()
      expect(disclosure(2).getAttribute('aria-expanded')).toBe('false')
      expect(document.activeElement).toBe(li(4).querySelector('textarea'))
      expect(dirty()).toBe(false)
    })

    it('closes an open editor with its disclosure: at once when untouched, asking first when typed in', async () => {
      const { wrapper } = mountChecklist(MANAGER, listOf([...WITH, subtask(2, 'Load the vendors')]))
      await flushPromises()
      const dirty = () => (wrapper.vm as unknown as { dirty: boolean }).dirty

      disclosure(2).click()
      await flushPromises()
      disclosure(2).click()
      await flushPromises()
      expect(document.querySelector('dialog[open]')).toBeNull()
      expect(li(2).querySelector('textarea')).toBeNull()
      expect(disclosure(2).getAttribute('aria-expanded')).toBe('false')

      disclosure(1).click()
      await flushPromises()
      inRow(1, 'Edit').click()
      await flushPromises()
      await type('changed')
      disclosure(1).click()
      await flushPromises()
      expect(document.querySelector('dialog[open]')!.textContent).toContain(
        'Closing it discards them.',
      )
      await inDialog('Discard changes')
      expect(li(1).querySelector('textarea')).toBeNull()
      expect(disclosure(1).getAttribute('aria-expanded')).toBe('false')
      expect(document.activeElement).toBe(disclosure(1))
      expect(dirty()).toBe(false)
    })

    it('a 404 on save: the subtask is gone, the list reloads and the alert says so', async () => {
      const { get } = mountChecklist(MANAGER, listOf(THREE), listOf(THREE))
      await flushPromises()
      vi.spyOn(client, 'PATCH').mockResolvedValueOnce(
        failed(404, { code: 'not_found', message: '', details: {} }),
      )
      disclosure(2).click()
      await flushPromises()
      await type('x')
      inRow(2, 'Save').click()
      await flushPromises()

      expect(get).toHaveBeenCalledTimes(2)
      expect(document.querySelector('[role=alert]')!.textContent).toContain(
        "ERP-TA-5.2 isn't there any more.",
      )
      expect(document.querySelector('textarea')).toBeNull()
    })

    it('keeps the editor while its save is in flight: another row waits, asking nothing', async () => {
      mountChecklist(MANAGER, listOf(THREE))
      await flushPromises()
      type Patched = Awaited<ReturnType<typeof client.PATCH>>
      let land!: (value: Patched) => void
      vi.spyOn(client, 'PATCH').mockReturnValueOnce(
        new Promise<Patched>((resolve) => (land = resolve)),
      )
      disclosure(2).click()
      await flushPromises()
      await type('typed for two')
      inRow(2, 'Save').click()
      await flushPromises()

      disclosure(4).click()
      await flushPromises()
      expect(document.querySelector('dialog[open]')).toBeNull()
      expect(li(2).querySelector('textarea')!.value).toBe('typed for two')
      expect(disclosure(4).getAttribute('aria-expanded')).toBe('false')

      land(ok({ ...THREE[1]!, description: 'typed for two' }) as Patched)
      await flushPromises()
      expect(li(2).textContent).toContain('typed for two')
    })

    it('closes the edit of a subtask deleted from its menu', async () => {
      const { wrapper } = mountChecklist(MANAGER, listOf(THREE), listOf([THREE[0]!, THREE[2]!]))
      await flushPromises()
      const dirty = () => (wrapper.vm as unknown as { dirty: boolean }).dirty
      vi.spyOn(client, 'DELETE').mockResolvedValueOnce(noContent())
      disclosure(2).click()
      await flushPromises()
      await type('typed for two')

      await choose('ERP-TA-5.2', 'Delete…')
      await inDialog('Delete')

      expect(rows()).toHaveLength(2)
      expect(dirty()).toBe(false)
    })

    it('offers no Rename while the description is in the editor', async () => {
      mountChecklist(MANAGER, listOf(THREE))
      await flushPromises()
      disclosure(2).click()
      await flushPromises()
      menuButton('ERP-TA-5.2').click()
      await flushPromises()

      expect(menuItems()).not.toContain('Rename')
    })
  })
})
