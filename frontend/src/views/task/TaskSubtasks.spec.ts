import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { client } from '@/api/client'
import type { components } from '@/api/schema'
import { ANNOUNCE_DELAY_MS } from '@/composables/useAnnouncer'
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

// Each row as it reads, whatever its layout: the title (and its done or not, without the box),
// then the ID; its buttons' words left out.
const rows = () =>
  [...document.querySelectorAll('[data-subtask]')].map((row) => {
    const copy = row.cloneNode(true) as HTMLElement
    copy.querySelectorAll('button').forEach((button) => button.remove())
    return copy.innerHTML
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  })
const count = () => document.querySelector('h2 + p')?.textContent!.trim()
const box = (title: string) =>
  document.querySelector<HTMLInputElement>(
    `#${CSS.escape(
      [...document.querySelectorAll('label')].find((l) => l.textContent!.trim() === title)!.htmlFor,
    )}`,
  )!
const menuButton = (id: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="Actions for ${id}"]`)!
const menuItems = () =>
  [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].map((li) => li.textContent!.trim())
async function choose(id: string, label: string) {
  menuButton(id).click()
  await flushPromises()
  expect(menuItems()).toContain(label)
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
      'Draft the mapping ERP-TA-5.1',
      'Load the vendors ERP-TA-5.2',
      'Reconcile ERP-TA-5.4',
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
    expect(rows().at(-1)).toBe('Sign off ERP-TA-5.5')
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
    expect(rows()[1]).toBe('Load all vendors ERP-TA-5.2')
    expect(document.activeElement).toBe(menuButton('ERP-TA-5.2'))

    await choose('ERP-TA-5.4', 'Rename')
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.activeElement!.dispatchEvent(esc)
    await flushPromises()
    expect(esc.defaultPrevented).toBe(true)
    expect(rows()[2]).toBe('Reconcile ERP-TA-5.4')
    expect(document.activeElement).toBe(menuButton('ERP-TA-5.4'))
    // The cancelled rename sent nothing: still only the first one's.
    expect(patch.mock.calls).toHaveLength(1)
  })

  // R0k.4, UI-TBL-4. Bug: the bordered button of Timeline's and Workstreams' rows used here too.
  it("has no border on a row's menu button, named with the row", async () => {
    mountChecklist(MANAGER, listOf(THREE))
    await flushPromises()

    const button = document.querySelector('[data-subtask] button[aria-haspopup=menu]')!
    expect([...button.classList].filter((c) => c.startsWith('border'))).toEqual([])
    expect(button.getAttribute('aria-label')).toBe('Actions for ERP-TA-5.1')
  })

  it.each([
    ['', 'Add description'],
    ['Use the vendor sheet.', 'Edit description'],
  ])(
    "lists a row's actions in order, the moves it can't make with their reasons (description '%s')",
    async (description, action) => {
      mountChecklist(MANAGER, listOf([{ ...THREE[0]!, description }, THREE[1]!]))
      await flushPromises()

      menuButton('ERP-TA-5.1').click()
      await flushPromises()

      expect(menuItems()).toEqual([
        'Rename',
        action,
        'Move to top (already first)',
        'Move up (already first)',
        'Move down',
        'Move to bottom',
        'Delete…',
      ])
      await expectNoA11yViolations(document.body)
    },
  )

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
    const id = document.getElementById(described)!
    expect(id.textContent!.trim()).toBe('ERP-TA-5.2')
    // Muted, and only where there's room beside the title (T0j.3).
    expect([...id.classList]).toEqual(
      expect.arrayContaining(['text-text-muted', 'hidden', '@sm:inline']),
    )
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
    const id = (n: number) => `ERP-TA-5.${n}`

    const addTo = (n: number) => choose(id(n), 'Add description')
    const edit = (n: number) => choose(id(n), 'Edit description')
    const rowButtons = (n: number) =>
      [...document.querySelectorAll(`[data-subtask="${taskId(100 + n)}"] button`)].map((button) =>
        button.getAttribute('aria-label'),
      )
    // The control that opened the editor, where focus goes back.
    const opener = (n: number) => menuButton(id(n))

    const section = () => document.querySelector('section')!
    const editor = () => document.querySelector<HTMLTextAreaElement>('textarea')
    // The subtask whose description is in the editor, by the field's label.
    const edited = () => editor()?.labels[0]!.textContent!.trim()
    const press = async (text: string) => {
      ;[...section().querySelectorAll('button')]
        .find((b) => !b.closest('dialog') && b.textContent!.trim() === text)!
        .click()
      await flushPromises()
    }
    const inDialog = async (text: string) => {
      const dialog = document.querySelector('dialog[open]')!
      ;[...dialog.querySelectorAll('button')].find((b) => b.textContent!.trim() === text)!.click()
      await flushPromises()
    }
    const type = async (value: string) => {
      editor()!.value = value
      editor()!.dispatchEvent(new Event('input'))
      await flushPromises()
    }
    const menuOf = async (n: number) => {
      menuButton(id(n)).click()
      await flushPromises()
      return menuItems()
    }

    it('reads a description rendered, and edits it from its own text', async () => {
      mountChecklist(MANAGER, listOf([...WITH, subtask(2, 'Load the vendors')]))
      await flushPromises()

      expect(section().querySelector('strong')!.textContent).toBe('vendor')
      // Read under its title, with no button of its own (T0j.4).
      expect(rowButtons(1)).toEqual(['Actions for ERP-TA-5.1'])
      await expectNoA11yViolations(document.body)

      await edit(1)
      expect(edited()).toBe('Description of ERP-TA-5.1')
      expect(editor()!.value).toBe('Use the **vendor** sheet.')
      expect(document.activeElement).toBe(editor())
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

      await addTo(2)
      expect(document.activeElement).toBe(editor())
      expect(dirty()).toBe(false)
      await type('Needs the new sheet.')
      expect(dirty()).toBe(true)
      await press('Save')

      expect(patch).toHaveBeenCalledWith('/api/projects/{key}/tasks/{number}/subtasks/{n}', {
        params: { path: { key: 'ERP', number: 5, n: 2 } },
        body: { description: 'Needs the new sheet.' },
      })
      expect(editor()).toBeNull()
      expect(section().textContent).toContain('Needs the new sheet.')
      expect(document.activeElement).toBe(opener(2))
      expect(await said()).toContain('ERP-TA-5.2 description saved.')
      expect(dirty()).toBe(false)
    })

    it('cancels with Cancel or Esc, sending nothing, focus back where it was opened', async () => {
      mountChecklist(MANAGER, listOf([...WITH, subtask(2, 'Load the vendors')]))
      await flushPromises()
      const patch = vi.spyOn(client, 'PATCH')

      await addTo(2)
      await type('x')
      await press('Cancel')
      expect(editor()).toBeNull()
      expect(document.activeElement).toBe(opener(2))

      await edit(1)
      const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      editor()!.dispatchEvent(esc)
      await flushPromises()
      // Cancelled here, so the side panel around it stays open.
      expect(esc.defaultPrevented).toBe(true)
      expect(editor()).toBeNull()
      expect(document.activeElement).toBe(opener(1))
      expect(patch).not.toHaveBeenCalled()
    })

    it('offers Add description again once an empty one is saved', async () => {
      mountChecklist(MANAGER, listOf(WITH))
      await flushPromises()
      vi.spyOn(client, 'PATCH').mockResolvedValueOnce(ok({ ...WITH[0]!, description: '' }))

      await edit(1)
      await type('')
      await press('Save')

      expect(editor()).toBeNull()
      expect(section().textContent).not.toContain('vendor')
      expect(await menuOf(1)).toContain('Add description')
    })

    it('a viewer reads a description where there is one, and can change none', async () => {
      mountChecklist(READER, listOf([...WITH, subtask(2, 'Load the vendors')]))
      await flushPromises()

      expect(section().querySelector('strong')!.textContent).toBe('vendor')
      expect(document.querySelector('[data-subtask] button')).toBeNull()
      await expectNoA11yViolations(document.body)
    })

    it.each([
      ['a manager', MANAGER, ['Actions for ERP-TA-5.1']],
      ['a reader', READER, []],
    ])(
      'offers %s Show more only while a description is cut, then Show less',
      async (_who, task, others) => {
        // jsdom lays nothing out: each text is a line of 20 px, and as tall as `full` says.
        let full = 60
        let resize = () => {}
        vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(20)
        vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(() => full)
        vi.stubGlobal(
          'ResizeObserver',
          class {
            constructor(callback: () => void) {
              resize = callback
            }
            observe() {
              resize()
            }
            disconnect() {}
          },
        )
        mountChecklist(task, listOf(WITH))
        await flushPromises()

        expect(rowButtons(1)).toEqual([...others, 'Show more of ERP-TA-5.1'])
        const more = document.querySelector<HTMLButtonElement>('button[aria-label^="Show more"]')!
        const text = document.getElementById(more.getAttribute('aria-controls')!)!
        expect(more.textContent!.trim()).toBe('Show more')
        expect(more.getAttribute('aria-expanded')).toBe('false')
        expect([...more.classList]).toEqual(
          expect.arrayContaining(['text-xs', 'text-text-muted', 'underline']),
        )
        expect(text.textContent).toContain('Use the vendor sheet.')
        expect(text.classList).toContain('line-clamp-1')
        await expectNoA11yViolations(document.body)

        more.click()
        await flushPromises()
        expect(rowButtons(1)).toEqual([...others, 'Show less of ERP-TA-5.1'])
        expect(more.textContent!.trim()).toBe('Show less')
        expect(more.getAttribute('aria-expanded')).toBe('true')
        expect(text.classList).not.toContain('line-clamp-1')

        // Closed in a panel widened meanwhile, all of it on the line: the button keeps its focus.
        full = 20
        more.focus()
        more.click()
        await flushPromises()
        expect(rowButtons(1)).toEqual([...others, 'Show more of ERP-TA-5.1'])
        expect(document.activeElement).toBe(more)

        // The panel's next resize.
        resize()
        await flushPromises()
        expect(rowButtons(1)).toEqual(others)

        // A link in it focused opens it, and it closes after, or a narrower panel would leave it open.
        text.dispatchEvent(new Event('focusin'))
        await flushPromises()
        expect(text.classList).not.toContain('line-clamp-1')
        text.dispatchEvent(new Event('focusout'))
        await flushPromises()
        expect(text.classList).toContain('line-clamp-1')
      },
    )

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
      await addTo(2)
      await type('too long')
      await press('Save')
      expect(section().textContent).toContain('Use fewer characters.')
      expect(editor()!.value).toBe('too long')
      expect(document.activeElement).toBe(editor())

      patch.mockResolvedValueOnce(FORBIDDEN)
      await press('Save')
      expect(reload).toHaveBeenCalled()
      expect(get).toHaveBeenCalledTimes(2)
      expect(document.querySelector('[role=alert]')!.textContent).toContain(
        "You can't change ERP-TA-5.2.",
      )
      expect(editor()).toBeNull()
    })

    it('says any other failed save in the alert, the text kept', async () => {
      mountChecklist(MANAGER, listOf(THREE))
      await flushPromises()
      vi.spyOn(client, 'PATCH').mockResolvedValueOnce(
        failed(500, { code: 'internal_error', message: '', details: {} }),
      )
      await addTo(2)
      await type('x')
      await press('Save')

      expect(document.querySelector('[role=alert]')!.textContent).toContain(
        "Couldn't save the description. Try again in a moment.",
      )
      expect(editor()!.value).toBe('x')
    })

    it("renders a heading in a subtask's description under the Subtasks h2", async () => {
      mountChecklist(MANAGER, listOf([{ ...subtask(1, 'Draft'), description: '# Steps' }]))
      await flushPromises()

      expect(section().querySelector('h3')!.textContent).toBe('Steps')
    })

    it("asks before another row's editor drops typed text, and keeps it on Keep editing", async () => {
      const { wrapper } = mountChecklist(MANAGER, listOf(THREE))
      await flushPromises()
      const dirty = () => (wrapper.vm as unknown as { dirty: boolean }).dirty
      await addTo(2)
      await type('typed for two')

      await addTo(4)
      expect(document.querySelector('dialog[open] h2')!.textContent).toBe('Discard your changes?')
      expect(document.querySelector('dialog[open]')!.textContent).toContain(
        "Your edits to the description of ERP-TA-5.2 aren't saved. Opening the editor of ERP-TA-5.4 discards them.",
      )
      await inDialog('Keep editing')
      expect([edited(), editor()!.value]).toEqual(['Description of ERP-TA-5.2', 'typed for two'])
      expect(dirty()).toBe(true)

      await addTo(4)
      await inDialog('Discard changes')
      expect([edited(), editor()!.value]).toEqual(['Description of ERP-TA-5.4', ''])
      expect(document.activeElement).toBe(editor())
      expect(dirty()).toBe(false)
    })

    it('a 404 on save: the subtask is gone, the list reloads and the alert says so', async () => {
      const { get } = mountChecklist(MANAGER, listOf(THREE), listOf(THREE))
      await flushPromises()
      vi.spyOn(client, 'PATCH').mockResolvedValueOnce(NOT_FOUND)
      await addTo(2)
      await type('x')
      await press('Save')

      expect(get).toHaveBeenCalledTimes(2)
      expect(document.querySelector('[role=alert]')!.textContent).toContain(
        "ERP-TA-5.2 isn't there any more.",
      )
      expect(editor()).toBeNull()
    })

    it('keeps the editor while its save is in flight: another row waits, asking nothing', async () => {
      mountChecklist(MANAGER, listOf(THREE))
      await flushPromises()
      type Patched = Awaited<ReturnType<typeof client.PATCH>>
      let land!: (value: Patched) => void
      vi.spyOn(client, 'PATCH').mockReturnValueOnce(
        new Promise<Patched>((resolve) => (land = resolve)),
      )
      await addTo(2)
      await type('typed for two')
      await press('Save')

      await addTo(4)
      expect(document.querySelector('dialog[open]')).toBeNull()
      expect([edited(), editor()!.value]).toEqual(['Description of ERP-TA-5.2', 'typed for two'])

      land(ok({ ...THREE[1]!, description: 'typed for two' }) as Patched)
      await flushPromises()
      expect(editor()).toBeNull()
      expect(section().textContent).toContain('typed for two')
    })

    it('closes the edit of a subtask deleted from its menu', async () => {
      const { wrapper } = mountChecklist(MANAGER, listOf(THREE), listOf([THREE[0]!, THREE[2]!]))
      await flushPromises()
      const dirty = () => (wrapper.vm as unknown as { dirty: boolean }).dirty
      vi.spyOn(client, 'DELETE').mockResolvedValueOnce(noContent())
      await addTo(2)
      await type('typed for two')

      await choose('ERP-TA-5.2', 'Delete…')
      await inDialog('Delete')

      expect(editor()).toBeNull()
      expect(rows()).toHaveLength(2)
      expect(dirty()).toBe(false)
    })

    it('offers no Rename while the description is in the editor', async () => {
      mountChecklist(MANAGER, listOf(THREE))
      await flushPromises()
      await addTo(2)

      expect(await menuOf(2)).not.toContain('Rename')
    })
  })
})
