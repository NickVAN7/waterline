import { flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { client } from '@/api/client'
import type { components } from '@/api/schema'
import { expectNoA11yViolations } from '@/test/a11y'
import { ok } from '@/test/api'
import { stubResizeObserver } from '@/test/overlay'
import { choosePerson, typeInPicker } from '@/test/picker'
import { project } from '@/test/projects'
import { requirementId, requirementItem } from '@/test/requirements'

import CreateTaskForm from './CreateTaskForm.vue'

type Task = components['schemas']['TaskRead']

beforeEach(stubResizeObserver)
afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

// The rest of the form is tested through its dialog and its page.
describe('CreateTaskForm', () => {
  const ID = 'create-task-requirement'
  async function mountForm() {
    mount(CreateTaskForm, {
      props: {
        project: project(),
        readsRequirements: true,
        requirements: [requirementItem(1, 'Invoicing'), requirementItem(2, 'Vendor master')],
      },
      global: { plugins: [PrimeVue] },
      attachTo: document.body,
    })
    const title = document.querySelector<HTMLInputElement>('#create-task-title')!
    title.value = 'Post the ledger'
    title.dispatchEvent(new Event('input'))
    await flushPromises()
  }
  async function sentRequirement() {
    const post = vi.spyOn(client, 'POST').mockResolvedValue(ok({ number: 7 } as Task))
    document.querySelector('form')!.requestSubmit()
    await flushPromises()
    return (post.mock.calls[0]![1] as { body: { requirement_id: string | null } }).body
      .requirement_id
  }

  it('chooses a requirement by typing part of its title (R14.11)', async () => {
    await mountForm()

    await choosePerson(ID, 'dor mas')
    await expectNoA11yViolations(document.body)

    expect(await sentRequirement()).toBe(requirementId(2))
  })

  it('sends the requirement it had when text is typed but nothing chosen', async () => {
    await mountForm()
    await choosePerson(ID, 'dor mas')

    await typeInPicker(ID, 'invo')

    expect(await sentRequirement()).toBe(requirementId(2))
  })
})
