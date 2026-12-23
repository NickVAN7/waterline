import { flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { client } from '@/api/client'
import { expectNoA11yViolations } from '@/test/a11y'
import { failed, ok } from '@/test/api'
import { stubDialog, stubResizeObserver } from '@/test/overlay'
import { taskRead } from '@/test/tasks'

import DeleteTaskDialog from './DeleteTaskDialog.vue'

async function openDialog(subtasks = 0) {
  const wrapper = mount(DeleteTaskDialog, {
    props: { projectKey: 'ERP' },
    global: { plugins: [PrimeVue] },
    attachTo: document.body,
  })
  await (wrapper.vm as unknown as { open: (task: unknown) => Promise<void> }).open(
    taskRead(7, 'Post the ledger', { subtasks_total: subtasks }),
  )
  await flushPromises()
  return wrapper
}
const dialog = () => document.querySelector<HTMLDialogElement>('dialog[open]')!
async function submit() {
  dialog().querySelector('form')!.requestSubmit()
  await flushPromises()
}

beforeEach(() => {
  stubResizeObserver()
  stubDialog()
})
afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

// Proves R17.2.
describe('DeleteTaskDialog', () => {
  it('is titled with the ID, says where the task goes, and starts on Cancel (UI-FRM-14)', async () => {
    await openDialog()

    expect(dialog().querySelector('h2')!.textContent).toBe('Delete ERP-TA-7?')
    expect(dialog().textContent).toContain(
      "“Post the ledger” moves to the project's Trash, where it can be restored.",
    )
    expect(dialog().textContent).not.toContain('Its subtasks go with it.')
    expect(document.activeElement!.textContent!.trim()).toBe('Cancel')
    expect(dialog().querySelector('button[type=submit]')!.textContent!.trim()).toBe('Delete task')
    await expectNoA11yViolations(dialog())
  })

  it('says its subtasks go with it, only when it has some', async () => {
    await openDialog(2)

    expect(dialog().textContent).toContain('Its subtasks go with it.')
  })

  it('deletes the task and tells the host, closing without returning focus', async () => {
    const del = vi.spyOn(client, 'DELETE').mockResolvedValue(ok(undefined))
    const wrapper = await openDialog()

    await submit()

    expect(del).toHaveBeenCalledWith('/api/projects/{key}/tasks/{number}', {
      params: { path: { key: 'ERP', number: 7 } },
    })
    expect(wrapper.emitted('deleted')).toEqual([['ERP-TA-7']])
    expect(document.querySelector('dialog[open]')).toBeNull()
  })

  it('says a 403 in the dialog and tells the host', async () => {
    vi.spyOn(client, 'DELETE').mockResolvedValue(
      failed(403, { code: 'forbidden', message: '', details: {} }),
    )
    const wrapper = await openDialog()

    await submit()

    expect(dialog().querySelector('[role=alert]')!.textContent).toContain(
      "You don't have permission to do that.",
    )
    expect(dialog().querySelector('[role=alert]')!.contains(document.activeElement)).toBe(true)
    expect(wrapper.emitted('refused')).toHaveLength(1)
    expect(wrapper.emitted('deleted')).toBeUndefined()
  })

  it('closes on a 404 and tells the host, with no message', async () => {
    vi.spyOn(client, 'DELETE').mockResolvedValue(
      failed(404, { code: 'not_found', message: '', details: {} }),
    )
    const wrapper = await openDialog()

    await submit()

    expect(document.querySelector('dialog[open]')).toBeNull()
    expect(wrapper.emitted('gone')).toHaveLength(1)
  })

  it('keeps the dialog open on another failure, with its alert', async () => {
    vi.spyOn(client, 'DELETE').mockResolvedValue(
      failed(500, { code: 'internal', message: '', details: {} }),
    )
    await openDialog()

    await submit()

    expect(dialog().querySelector('[role=alert]')!.contains(document.activeElement)).toBe(true)
  })
})
