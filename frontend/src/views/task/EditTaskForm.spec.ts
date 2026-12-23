import { flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { client } from '@/api/client'
import { expectNoA11yViolations } from '@/test/a11y'
import { ok } from '@/test/api'
import { stubResizeObserver, stubWidth } from '@/test/overlay'
import { choosePerson } from '@/test/picker'
import { project } from '@/test/projects'
import { requirementId, requirementItem } from '@/test/requirements'
import { testRouter } from '@/test/router'
import { taskRead } from '@/test/tasks'

import EditTaskForm from './EditTaskForm.vue'

beforeEach(() => {
  stubResizeObserver()
  // PrimeVue's DatePicker asks `matchMedia` as it mounts; jsdom has none.
  stubWidth(false)
})
afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

// The rest of the form is tested through the task's page.
describe('EditTaskForm', () => {
  it('chooses a requirement by typing part of its title (R14.11)', async () => {
    const task = taskRead(7, 'Post the ledger', {
      requirement_id: requirementId(3),
      requirement: { number: 3, title: 'Vendor master', deleted: false },
      allowed_actions: ['task.view', 'task.update', 'requirement.view'],
    })
    vi.spyOn(client, 'GET').mockResolvedValue(
      ok({
        items: [requirementItem(3, 'Vendor master'), requirementItem(4, 'Refunds')],
        truncated: false,
      }),
    )
    const patch = vi.spyOn(client, 'PATCH').mockResolvedValue(ok(task))
    mount(EditTaskForm, {
      props: { project: project(), task },
      global: { plugins: [PrimeVue, await testRouter('/')] },
      attachTo: document.body,
    })
    await flushPromises()

    await choosePerson('edit-task-requirement_id', 'fund')
    await expectNoA11yViolations(document.body)
    document.querySelector('form')!.requestSubmit()
    await flushPromises()

    expect((patch.mock.calls[0]![1] as { body: object }).body).toEqual({
      version: task.version,
      requirement_id: requirementId(4),
    })
  })
})
