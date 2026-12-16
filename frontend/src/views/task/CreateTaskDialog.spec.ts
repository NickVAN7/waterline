import { flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { client } from '@/api/client'
import type { components } from '@/api/schema'
import { expectNoA11yViolations } from '@/test/a11y'
import { failed, ok } from '@/test/api'
import { stubDialog, stubResizeObserver } from '@/test/overlay'
import { project } from '@/test/projects'
import { requirementId, requirementItem } from '@/test/requirements'
import { testRouter } from '@/test/router'

import CreateTaskDialog from './CreateTaskDialog.vue'
import type { TasksTab } from './draft'

type Project = components['schemas']['ProjectRead']
type TaskRead = components['schemas']['TaskRead']

const ERP = project({
  allowed_actions: ['project.view', 'task.view', 'task.create', 'requirement.view'],
})
const SOFTWARE = project({
  type: 'software',
  task_types: ['feature', 'bug', 'chore', 'spike'],
  allowed_actions: ['project.view', 'task.view', 'task.create', 'requirement.view'],
})
const REQUIREMENTS = ok({
  items: [requirementItem(1, 'Invoicing'), requirementItem(2, 'Vendor master')],
  truncated: false,
})
const CREATED = ok({ number: 7 } as TaskRead)
const BACKLOG = '/acme/projects/ERP/tasks/backlog'
let router: Awaited<ReturnType<typeof testRouter>>

async function openDialog(
  {
    at = BACKLOG,
    shown = ERP,
    landOn = 'project-backlog' as TasksTab,
    requirements = [REQUIREMENTS] as unknown[],
  }: { at?: string; shown?: Project; landOn?: TasksTab; requirements?: unknown[] } = {},
  requirement?: string,
) {
  const answers = [...requirements]
  const get = vi
    .spyOn(client, 'GET')
    .mockImplementation((() =>
      Promise.resolve(answers.length > 1 ? answers.shift() : answers[0])) as never)
  router = await testRouter(at)
  const wrapper = mount(CreateTaskDialog, {
    props: { project: shown, landOn },
    global: { plugins: [router, PrimeVue] },
    attachTo: document.body,
  })
  await (wrapper.vm as unknown as { open: (id?: string) => Promise<void> }).open(requirement)
  await flushPromises()
  return { wrapper, get }
}
const path = () => router.currentRoute.value.fullPath
const title = () => document.querySelector<HTMLInputElement>('#create-task-title')!
const type = () => document.querySelector<HTMLSelectElement>('#create-task-type')!
const requirement = () => document.querySelector<HTMLSelectElement>('#create-task-requirement')
const options = (select: HTMLSelectElement) =>
  [...select.options].map((o) => [o.value, o.textContent!.trim()])
const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('dialog[open] button')].find(
    (b) => b.textContent!.trim() === label,
  )!
async function fillTitle(value: string) {
  title().value = value
  title().dispatchEvent(new Event('input'))
  await flushPromises()
}
async function submit() {
  document.querySelector('form')!.requestSubmit()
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

describe('CreateTaskDialog', () => {
  it('opens empty on the title, with the types an ERP project offers by their labels (DL-352)', async () => {
    await openDialog()

    expect(document.querySelector('dialog[open] h2')!.textContent).toBe('Create a task')
    expect(document.activeElement).toBe(title())
    // A bug is a Defect on an ERP project (design-doc §1.1).
    expect(options(type()).map(([, label]) => label)).toEqual([
      'Feature',
      'Defect',
      'Chore',
      'Spike',
      'Configuration',
      'Data',
      'Training',
    ])
    expect(options(requirement()!)).toEqual([
      ['', 'None'],
      [requirementId(1), 'ERP-RQ-1 Invoicing'],
      [requirementId(2), 'ERP-RQ-2 Vendor master'],
    ])
    // No assignee: it's set on the task (DL-434).
    expect(document.querySelector('dialog[open]')!.textContent).not.toContain('Assignee')
    await expectNoA11yViolations(document.body)
  })

  it("offers a software project's four types, a bug by its own name", async () => {
    await openDialog({ shown: SOFTWARE })

    expect(options(type()).map(([, label]) => label)).toEqual(['Feature', 'Bug', 'Chore', 'Spike'])
  })

  it("creates it, sending what was entered, then lands on the tab with it open, the list's search cleared (DL-434)", async () => {
    const { wrapper } = await openDialog({ at: `${BACKLOG}?q=tax` })
    const post = vi.spyOn(client, 'POST').mockResolvedValue(CREATED)
    await fillTitle('Post the ledger')
    type().value = 'bug'
    type().dispatchEvent(new Event('change'))
    requirement()!.value = requirementId(2)
    requirement()!.dispatchEvent(new Event('change'))

    await submit()

    expect(post).toHaveBeenCalledWith('/api/projects/{key}/tasks', {
      params: { path: { key: 'ERP' } },
      body: {
        title: 'Post the ledger',
        description_md: '',
        type: 'bug',
        priority: 'medium',
        requirement_id: requirementId(2),
        restriction_categories: [],
      },
    })
    expect(wrapper.emitted('created')).toHaveLength(1)
    // A new task may not match the search or filters: cleared, it's in the list.
    expect(path()).toBe(`${BACKLOG}?open=TA-7`)
    expect(document.querySelector('dialog[open]')).toBeNull()
  })

  it('lands on the board when it came from there', async () => {
    await openDialog({ at: '/acme/projects/ERP/tasks/board', landOn: 'project-board' })
    vi.spyOn(client, 'POST').mockResolvedValue(CREATED)
    await fillTitle('Post the ledger')

    await submit()

    expect(path()).toBe('/acme/projects/ERP/tasks/board?open=TA-7')
  })

  it("lands on the backlog from a requirement, its requirement pre-filled, sending none if it's cleared", async () => {
    await openDialog({ at: '/acme/projects/ERP/requirements/2' }, requirementId(2))
    const post = vi.spyOn(client, 'POST').mockResolvedValue(CREATED)
    expect(requirement()!.value).toBe(requirementId(2))
    await fillTitle('Post the ledger')
    requirement()!.value = ''
    requirement()!.dispatchEvent(new Event('change'))

    await submit()

    expect(
      (post.mock.calls[0]![1] as { body: { requirement_id: unknown } }).body.requirement_id,
    ).toBe(null)
    expect(path()).toBe(`${BACKLOG}?open=TA-7`)
  })

  it('names the requirement it was opened for under the title', async () => {
    await (async () => {
      router = await testRouter('/acme/projects/ERP/requirements/2')
      vi.spyOn(client, 'GET').mockResolvedValue(REQUIREMENTS as never)
      const wrapper = mount(CreateTaskDialog, {
        props: { project: ERP, landOn: 'project-backlog' },
        global: { plugins: [router, PrimeVue] },
        attachTo: document.body,
      })
      await (wrapper.vm as unknown as { open: (id: string, name: string) => Promise<void> }).open(
        requirementId(2),
        'ERP-RQ-2 Vendor master',
      )
      await flushPromises()
    })()

    expect(document.querySelector('dialog[open]')!.textContent).toContain(
      'For ERP-RQ-2 Vendor master',
    )
    // Chosen None, it isn't for that requirement any more.
    requirement()!.value = ''
    requirement()!.dispatchEvent(new Event('change'))
    await flushPromises()
    expect(document.querySelector('dialog[open]')!.textContent).not.toContain('For ERP-RQ-2')
  })

  it('can be filled while the requirements load, its requirement waiting as "Loading…"', async () => {
    await openDialog({ requirements: [new Promise(() => {})] }, requirementId(2))

    expect(document.activeElement).toBe(title())
    expect(requirement()!.value).toBe(requirementId(2))
    expect(options(requirement()!)).toEqual([
      ['', 'None'],
      [requirementId(2), 'Loading…'],
    ])
    expect(document.querySelector('dialog[open]')!.textContent).toContain(
      'Loading the requirements…',
    )
  })

  it('opens as a full page, carrying what was typed and where it came from (UI-SHL-12)', async () => {
    await openDialog({ at: '/acme/projects/ERP/tasks/board', landOn: 'project-board' })
    await fillTitle('Post the ledger')

    button('Open as a full page').click()
    await flushPromises()

    expect(path()).toBe('/acme/projects/ERP/tasks/new')
    expect(router.options.history.state).toMatchObject({
      draft: {
        title: 'Post the ledger',
        description_md: '',
        type: 'feature',
        priority: 'medium',
        requirement_id: '',
      },
      from: 'project-board',
      back: '/acme/projects/ERP/tasks/board',
    })
  })

  it('asks for a title before sending anything, with focus on it', async () => {
    await openDialog()
    const post = vi.spyOn(client, 'POST')

    await submit()

    expect(post).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(title())
    expect(title().getAttribute('aria-invalid')).toBe('true')
  })

  it('shows a 422 on the type on its field, with focus there (UI-FRM-6)', async () => {
    await openDialog()
    vi.spyOn(client, 'POST').mockResolvedValue(
      failed(422, {
        code: 'validation_error',
        message: 'The request is invalid.',
        details: {
          fields: [
            {
              loc: ['body', 'type'],
              message: "This project doesn't offer that type.",
              type: 'value_error',
            },
          ],
        },
      }),
    )
    await fillTitle('Post the ledger')

    await submit()

    expect(document.activeElement).toBe(type())
    expect(document.querySelector('dialog[open]')!.textContent).toContain(
      "This project doesn't offer that type.",
    )
  })

  it('a 403 says so in the form and tells the page, which reloads what the user may do', async () => {
    const { wrapper } = await openDialog()
    vi.spyOn(client, 'POST').mockResolvedValue(
      failed(403, { code: 'forbidden', message: '', details: {} }),
    )
    await fillTitle('Post the ledger')

    await submit()

    expect(wrapper.emitted('refused')).toHaveLength(1)
    expect(document.querySelector('dialog[open] [role=alert]')!.textContent).toContain(
      "You don't have permission to do that.",
    )
  })

  it('a 404 with a requirement chosen: the list reloads, and the field goes back to none, saying why', async () => {
    const { wrapper, get } = await openDialog()
    vi.spyOn(client, 'POST').mockResolvedValue(
      failed(404, { code: 'not_found', message: '', details: {} }),
    )
    await fillTitle('Post the ledger')
    requirement()!.value = requirementId(1)
    requirement()!.dispatchEvent(new Event('change'))

    await submit()

    expect(wrapper.emitted('stale')).toHaveLength(1)
    expect(get).toHaveBeenCalledTimes(2)
    expect(requirement()!.value).toBe('')
    expect(document.activeElement).toBe(requirement())
    expect(document.querySelector('dialog[open]')!.textContent).toContain(
      "The requirement you chose isn't there any more.",
    )
  })

  it("has no Requirement field, and asks for no requirements, for someone who can't read them", async () => {
    const { get } = await openDialog({
      shown: project({ allowed_actions: ['project.view', 'task.view', 'task.create'] }),
    })

    expect(get).not.toHaveBeenCalled()
    expect(requirement()).toBeNull()
    expect(title()).not.toBeNull()
  })

  it('says when the requirements fail to load, at the field, and Try again loads them, focus on the field', async () => {
    await openDialog({
      requirements: [
        failed(500, { code: 'x', message: '', details: {}, request_id: 'abc12345' }),
        REQUIREMENTS,
      ],
    })
    // The form is there to fill meanwhile; the field says the list failed.
    expect(title()).not.toBeNull()
    expect(document.querySelector('dialog[open]')!.textContent).toContain(
      "Couldn't load the requirements",
    )
    expect(document.querySelector('dialog[open]')!.textContent).toContain(
      "The requirements couldn't be loaded.",
    )
    expect(document.querySelector('dialog[open]')!.textContent).toContain('Reference: abc12345')
    const again = button('Try again')
    again.focus()

    again.click()
    await flushPromises()

    expect(options(requirement()!)).toEqual([
      ['', 'None'],
      [requirementId(1), 'ERP-RQ-1 Invoicing'],
      [requirementId(2), 'ERP-RQ-2 Vendor master'],
    ])
    expect(document.activeElement).toBe(requirement())
    expect(document.querySelector('dialog[open]')!.textContent).not.toContain("Couldn't load")
  })

  it('says a second failure again, focus kept on Try again', async () => {
    const error = failed(500, { code: 'x', message: '', details: {} })
    await openDialog({ requirements: [error, error] })
    const again = button('Try again')
    again.focus()

    again.click()
    await flushPromises()

    const alert = document.querySelector('dialog[open] [role=alert]')!
    expect(alert.textContent).toContain("Couldn't load the requirements")
    expect(document.activeElement!.textContent!.trim()).toBe('Try again')
  })

  it("keeps focus on the title when it opens again after a failed load, announcing nothing it wasn't asked", async () => {
    const error = failed(500, { code: 'x', message: '', details: {} })
    const { wrapper } = await openDialog({ requirements: [error, error] })
    button('Cancel').click()
    await flushPromises()

    await (wrapper.vm as unknown as { open: () => Promise<void> }).open()
    await flushPromises()

    expect(document.activeElement).toBe(title())
    expect(document.querySelector('dialog[open] [role=alert]')).toBeNull()
  })

  it("names a pre-filled requirement the loaded list doesn't have, not as Loading", async () => {
    const router2 = await testRouter('/acme/projects/ERP/requirements/9')
    vi.spyOn(client, 'GET').mockResolvedValue(REQUIREMENTS as never)
    const wrapper = mount(CreateTaskDialog, {
      props: { project: ERP, landOn: 'project-backlog' },
      global: { plugins: [router2, PrimeVue] },
      attachTo: document.body,
    })
    await (wrapper.vm as unknown as { open: (id: string, name: string) => Promise<void> }).open(
      requirementId(9),
      'ERP-RQ-9 Past the cap',
    )
    await flushPromises()

    expect(options(requirement()!)[1]).toEqual([requirementId(9), 'ERP-RQ-9 Past the cap'])
  })
})
