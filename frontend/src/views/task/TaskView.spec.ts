import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { client } from '@/api/client'
import type { components } from '@/api/schema'
import { installRouteFocus } from '@/app/routeFocus'
import { useCurrentUserStore } from '@/stores/currentUser'
import { expectNoA11yViolations } from '@/test/a11y'
import { failed, me, ok } from '@/test/api'
import { stubDialog, stubResizeObserver, stubWidth } from '@/test/overlay'
import { project } from '@/test/projects'
import { withTrailRoutes } from '@/test/router'
import { choosePerson } from '@/test/picker'
import { requirementId, requirementItem } from '@/test/requirements'
import { phase, taskId, taskRead, workstream } from '@/test/tasks'
import { trail } from '@/test/trail'

import TaskDetail from './TaskDetail.vue'
import TaskView from './TaskView.vue'

type Project = components['schemas']['ProjectRead']
type TaskRead = components['schemas']['TaskRead']

const Page = { template: '<h1>page</h1>' }
const PAGE = '/acme/projects/ERP/tasks/7'
const READER = project({ allowed_actions: ['project.view', 'task.view'] })
const EDITABLE: TaskRead = taskRead(7, 'Post the ledger', {
  type: 'bug',
  status: 'in_progress',
  priority: 'high',
  severity: 's2',
  assignee_id: taskId(50),
  assignee_name: 'Ana Ruiz',
  assignee_is_active: true,
  requirement_id: requirementId(3),
  requirement: { number: 3, title: 'Vendor master', deleted: false },
  phase_id: taskId(40),
  workstream_id: taskId(60),
  phase_name: 'Build',
  workstream_name: 'Finance',
  start_date: '2026-12-01',
  due_date: '2026-12-15',
  time_estimate: '12.50',
  time_taken: '3',
  description_md: '## Steps\n\nPost it.',
  branch_name: 'erp-ta-7-post-the-ledger',
  version: 4,
  allowed_actions: [
    'task.view',
    'task.update',
    'requirement.view',
    'phase.view',
    'workstream.view',
  ],
  allowed_transitions: ['todo', 'blocked', 'in_review'],
})

// What the Edit form's fields choose from (S3-C23a), and the subtasks and History below the
// description (S3-C24): every spec's answer unless it says otherwise.
const LISTS = {
  '/api/projects/{key}/tasks/{number}/subtasks': ok({ items: [], truncated: false }),
  '/api/projects/{key}/tasks/{number}/activity': ok({ items: [], next_cursor: null }),
  '/api/projects/{key}/phases': ok({
    items: [phase(40, 'Build'), phase(41, 'Test')],
    truncated: false,
  }),
  // Live ones only: the task's Finance is archived.
  '/api/projects/{key}/workstreams': ok({
    items: [workstream(61, 'Payroll')],
    truncated: false,
  }),
  '/api/projects/{key}/requirements': ok({
    items: [requirementItem(3, 'Vendor master'), requirementItem(4, 'Refunds')],
    truncated: false,
  }),
  '/api/projects/{key}/task-person-candidates': ok({
    items: [{ user_id: taskId(51), name: 'Ben Ode', email: 'ben@acme.test', username: 'ben' }],
    total: 1,
    limit: 20,
    offset: 0,
  }),
}

/** Mounts the page from a link; `projects` and `tasks` answer the GETs in turn. */
async function mountAt(
  projects: Project[],
  tasks: unknown[],
  others: Record<string, unknown> = LISTS,
) {
  useCurrentUserStore().me = me()
  const answers = { project: projects.map((p) => ok(p)), task: [...tasks] }
  const next = (list: unknown[]) => (list.length > 1 ? list.shift() : list[0])
  const get = vi
    .spyOn(client, 'GET')
    .mockImplementation(((path: string) =>
      Promise.resolve(
        path in others
          ? others[path]
          : path === '/api/projects/{key}/tasks/{number}'
            ? next(answers.task)
            : next(answers.project),
      )) as never)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: withTrailRoutes([
      { path: '/', name: 'my-work', component: Page },
      { path: '/status', name: 'status', component: Page },
      {
        path: '/:orgSlug/projects/:key/tasks/:number',
        name: 'project-task',
        component: TaskView,
        meta: { settlesItself: true },
      },
      { path: '/:orgSlug/projects/:key/tasks/backlog', name: 'project-backlog', component: Page },
    ]),
  })
  installRouteFocus(router)
  await router.push('/')
  const wrapper = mount(
    { template: '<main><RouterView /></main>' },
    { global: { plugins: [router, PrimeVue] }, attachTo: document.body },
  )
  await router.push(PAGE)
  await flushPromises()
  return { wrapper, get, router }
}

const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('main button')].find(
    (b) => b.textContent!.trim() === label,
  )
const facts = () =>
  [...document.querySelectorAll('main dl > div')].map((d) =>
    [...d.children].map((c) => c.textContent!.replace(/\s+/g, ' ').trim()),
  )
// A term beside its value on one line (DL-491 (6)).
const isInline = (pair: Element) =>
  ['flex', 'gap-2'].every((c) => pair.classList.contains(c)) &&
  !pair.classList.contains('flex-col') &&
  ['min-w-28', 'shrink-0'].every((c) => pair.querySelector('dt')!.classList.contains(c))
// The details group a field or fact is in (DL-451).
const groupOf = (selector: string) =>
  document.querySelector(selector)!.closest('section')!.querySelector('h3')!.textContent
// Each details group's heading and its terms, in order.
const groups = () =>
  [...document.querySelectorAll('main details section:has(> dl)')].map((group) => [
    group.querySelector('h3')!.textContent!.trim(),
    [...group.querySelectorAll('dt')].map((dt) => dt.textContent!.trim()),
  ])
const live = () =>
  [...document.querySelectorAll('main p[aria-live=polite]')].map((p) => p.textContent!.trim())
const menuItems = () => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')]
const actions = () => document.querySelector<HTMLButtonElement>('main button[aria-label="Actions"]')
const statusButton = () =>
  document.querySelector<HTMLButtonElement>('main button[aria-label="Change status of ERP-TA-7"]')
async function chooseFrom(menuButton: HTMLButtonElement, label: string) {
  menuButton.click()
  await flushPromises()
  menuItems()
    .find((li) => li.textContent!.trim() === label)!
    .querySelector<HTMLElement>('[data-pc-section=itemcontent]')!
    .click()
  await flushPromises()
}
const chooseAction = (label: string) => chooseFrom(actions()!, label)
const chooseStatus = (label: string) => chooseFrom(statusButton()!, label)

beforeEach(() => {
  setActivePinia(createPinia())
  stubResizeObserver()
  stubDialog()
  // PrimeVue's DatePicker asks `matchMedia` as it mounts; jsdom has none.
  stubWidth(false)
})
afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  vi.useRealTimers()
})
enableAutoUnmount(afterEach)

describe('TaskView', () => {
  // Proves R16.11 (TD-118).
  it("caps a full page's width, not the panel's", async () => {
    const { router } = await mountAt([READER], [ok(EDITABLE)])

    expect(document.querySelector('main .\\@container')!.classList).toContain(
      'max-w-(--content-prose)',
    )
    const panel = mount(TaskDetail, {
      props: {
        project: READER,
        number: 7,
        inPanel: true,
        reloadProject: () => Promise.resolve(true),
        focusHeading: () => {},
      },
      global: { plugins: [router, PrimeVue] },
    })
    await flushPromises()
    expect(panel.get('.\\@container').classes()).not.toContain('max-w-(--content-prose)')
  })

  // Proves R16.2.
  it('shows Type, Priority, Assignee and Phase in the summary, the rest in More details', async () => {
    await mountAt([READER], [ok(EDITABLE)])

    const terms = (root: Element) => [...root.querySelectorAll('dt')].map((dt) => dt.textContent)
    expect(terms(document.querySelector('main section > dl')!)).toEqual([
      'Type',
      'Priority',
      'Assignee',
      'Phase',
    ])
    const more = document.querySelector('main details')!
    expect(more.querySelector('summary')!.textContent!.trim()).toBe('More details')
    expect(terms(more)).toContain('Reviewer')
    expect(terms(more)).not.toContain('Assignee')
  })

  it('is the task on its own page: its title the h1, its trail, ID and status, every fact (DL-436)', async () => {
    const { wrapper } = await mountAt(
      [READER],
      [ok({ ...EDITABLE, allowed_actions: ['task.view'], allowed_transitions: [] })],
    )

    expect(wrapper.get('h1').text()).toBe('Post the ledger')
    expect(document.activeElement).toBe(wrapper.get('h1').element)
    expect(document.title).toBe('ERP-TA-7 · Waterline')
    expect(trail()).toEqual({
      links: [
        ['Acme Manufacturing', '/acme/projects'],
        ['ERP rollout', '/acme/projects/ERP'],
        ['Tasks', '/acme/projects/ERP/tasks/backlog'],
      ],
      current: 'ERP-TA-7',
    })
    expect(wrapper.text()).toContain('Status: In progress')
    // Under labelled groups (DL-448, DL-451).
    expect(groups()).toEqual([
      ['Overview', ['Severity', 'Requirement', 'Restriction']],
      ['People', ['Reviewer', 'Reporter']],
      ['Planning', ['Workstream', 'Start date', 'Due date', 'Estimate', 'Time taken']],
    ])
    expect(facts()).toEqual([
      // A bug is a Defect on an ERP project (design-doc §1.1).
      ['Type', 'Defect'],
      ['Priority', 'High'],
      ['Assignee', 'Ana Ruiz'],
      ['Phase', 'Build'],
      ['Severity', 'S2'],
      ['Requirement', 'ERP-RQ-3 Vendor master'],
      ['Restriction', 'None'],
      ['Reviewer', 'None'],
      ['Reporter', 'Rita Reporter'],
      ['Workstream', 'Finance'],
      // The calendar day, not UTC midnight's (the day before west of UTC).
      [
        'Start date',
        new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(2026, 11, 1)),
      ],
      [
        'Due date',
        new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(2026, 11, 15)),
      ],
      ['Estimate', (12.5).toLocaleString()],
      ['Time taken', '3'],
    ])
    expect(
      wrapper
        .findAll('a')
        .find((a) => a.text() === 'ERP-RQ-3')!
        .attributes('href'),
    ).toBe('/acme/projects/ERP/requirements/3')
    expect(wrapper.findAll('h3').map((h) => h.text())).toContain('Steps')
    // A reader: no Edit, no status menu.
    expect(actions()).toBeNull()
    expect(statusButton()).toBeNull()
    await expectNoA11yViolations(wrapper)
  })

  // R0j.6, DL-491 (6). Bug: a pair left stacked (Severity is the view's own), or the edit form
  // losing its spacing.
  it('puts each term in More details beside its value; the edit form keeps them stacked', async () => {
    await mountAt([READER], [ok(EDITABLE)])

    const pairs = [...document.querySelectorAll('main details dl > div')]
    expect(pairs.map((pair) => pair.querySelector('dt')!.textContent)).toContain('Severity')
    expect(pairs.filter((pair) => !isInline(pair)).map((pair) => pair.textContent)).toEqual([])
    await chooseAction('Edit')
    const kept = [...document.querySelectorAll('main form dl > div')]
    expect(kept.map((pair) => [pair.querySelector('dt')!.textContent, isInline(pair)])).toEqual([
      ['Restriction', false],
      ['Reporter', false],
    ])
  })

  it('marks History with the accent bar', async () => {
    const { wrapper } = await mountAt([READER], [ok(taskRead(7, 'Post the ledger'))])

    expect(wrapper.get('[role=tab]').classes()).toContain('border-accent')
  })

  it("shows no Severity for a task that isn't a bug", async () => {
    await mountAt([READER], [ok(taskRead(7, 'Post the ledger'))])

    expect(facts().map(([term]) => term)).not.toContain('Severity')
  })

  it('is the not-found page for a task missing or hidden (UI-FBK-14)', async () => {
    const { wrapper } = await mountAt(
      [READER],
      [failed(404, { code: 'not_found', message: '', details: {} })],
    )

    expect(wrapper.get('h1').text()).toBe('Page not found')
    expect(document.activeElement).toBe(wrapper.get('h1').element)
  })

  it('shows an error with Try again when it fails to load, and loads it again', async () => {
    const { wrapper } = await mountAt(
      [READER],
      [failed(500, { code: 'x', message: '', details: {} }), ok(EDITABLE)],
    )
    expect(wrapper.get('h1').text()).toBe('ERP-TA-7')

    button('Try again')!.click()
    await flushPromises()

    expect(wrapper.get('h1').text()).toBe('Post the ledger')
  })

  it("is the 403 page for someone who can't read the project's tasks", async () => {
    const { wrapper, get } = await mountAt([project({ allowed_actions: ['project.view'] })], [])

    expect(wrapper.text()).toContain("Ask one of the project's admins")
    expect(get.mock.calls.some((c) => c[0] === '/api/projects/{key}/tasks/{number}')).toBe(false)
  })

  it('has no Copy branch name', async () => {
    await mountAt([READER], [ok(EDITABLE)])

    expect(button('Copy branch name')).toBeUndefined()
    expect(document.body.textContent).not.toContain('branch name')
  })

  describe('the Actions menu (R16.8)', () => {
    it('offers Edit and the other actions in one Actions menu, the statuses not among them (DL-489)', async () => {
      await mountAt(
        [READER],
        [
          ok({
            ...EDITABLE,
            allowed_actions: [...EDITABLE.allowed_actions, 'task.raise_restriction'],
          }),
        ],
      )

      expect(document.querySelectorAll('main button[aria-label="Actions"]')).toHaveLength(1)
      expect(document.querySelector('main button[aria-label^="More actions"]')).toBeNull()
      actions()!.click()
      await flushPromises()
      expect(menuItems().map((li) => li.textContent!.trim())).toEqual([
        'Edit',
        'Change restriction…',
      ])
    })

    it('hides Actions and the status button while editing', async () => {
      await mountAt([READER], [ok(EDITABLE)])
      expect(statusButton()).not.toBeNull()
      await chooseAction('Edit')

      expect(actions()).toBeNull()
      expect(statusButton()).toBeNull()
    })

    it('focuses Actions after Edit is closed', async () => {
      await mountAt([READER], [ok(EDITABLE)])
      await chooseAction('Edit')
      button('Cancel')!.click()
      await flushPromises()

      expect(document.activeElement).toBe(actions())
    })
  })

  describe('the status menu (design-doc §5, DL-489)', () => {
    it('status is changed from its own button', async () => {
      const patch = vi
        .spyOn(client, 'PATCH')
        .mockResolvedValue(ok({ ...EDITABLE, status: 'in_review', version: 5 }))
      const { wrapper } = await mountAt([READER], [ok(EDITABLE)])
      // Before Actions, beside the title (R0j.5).
      expect(
        [...wrapper.get('h1').element.closest('header')!.querySelectorAll('button')]
          .filter((b) => !b.closest('nav'))
          .map((b) => b.getAttribute('aria-label') ?? b.textContent!.trim()),
      ).toEqual(['Change status of ERP-TA-7', 'Actions'])
      expect(statusButton()!.textContent!.trim()).toBe('Change status')
      statusButton()!.click()
      await flushPromises()
      // The statuses the server allows, and its own.
      expect(menuItems().map((li) => li.textContent!.trim())).toEqual([
        'To do',
        // Its own, marked (DL-395).
        'In progress (current)',
        'Blocked',
        'In review',
      ])
      menuItems()
        .find((li) => li.textContent!.trim() === 'In review')!
        .querySelector<HTMLElement>('[data-pc-section=itemcontent]')!
        .click()
      await flushPromises()

      expect(patch).toHaveBeenCalledWith('/api/projects/{key}/tasks/{number}', {
        params: { path: { key: 'ERP', number: 7 } },
        body: { version: 4, status: 'in_review' },
      })
      expect(wrapper.text()).toContain('Status: In review')
      expect(document.activeElement).toBe(statusButton())
    })

    it('is only for those who may update the task, Actions staying for what else they may do', async () => {
      await mountAt([READER], [ok({ ...EDITABLE, allowed_actions: ['task.view', 'task.delete'] })])

      expect(statusButton()).toBeNull()
      actions()!.click()
      await flushPromises()
      expect(menuItems().map((li) => li.textContent!.trim())).toEqual(['Delete…'])
    })

    it('a change under way shows on the button (UI-FRM-8)', async () => {
      vi.spyOn(client, 'PATCH').mockReturnValue(new Promise(() => {}) as never)
      await mountAt([READER], [ok(EDITABLE)])

      await chooseStatus('Blocked')

      const pending = [...document.querySelectorAll('main button:not([aria-label])')].find(
        (b) => b.textContent!.trim() === 'Changing…',
      )!
      expect(pending.getAttribute('aria-disabled')).toBe('true')
      expect(actions()!.getAttribute('aria-disabled')).toBeNull()
    })

    // Bug: a form opened on the version the change is about to replace, its save a 409.
    it("doesn't open the form while a status change is under way", async () => {
      vi.spyOn(client, 'PATCH').mockReturnValue(new Promise(() => {}) as never)
      const { wrapper } = await mountAt([READER], [ok(EDITABLE)])

      await chooseStatus('Blocked')
      await chooseAction('Edit')

      expect(wrapper.get('h1').text()).toBe('Post the ledger')
    })

    it('reloads History after a move, so its entry shows (DL-439)', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        ok({ ...EDITABLE, status: 'in_review', version: 5 }),
      )
      const { get } = await mountAt([READER], [ok(EDITABLE)])
      const feeds = () =>
        get.mock.calls.filter(
          (call) => (call as unknown[])[0] === '/api/projects/{key}/tasks/{number}/activity',
        )
      expect(feeds()).toHaveLength(1)

      await chooseStatus('In review')

      expect(feeds()).toHaveLength(2)
    })

    it('says why a refused move was refused, after reloading what the user may do', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(403, { code: 'forbidden', message: '', details: {} }),
      )
      const { wrapper, get } = await mountAt([READER, READER], [ok(EDITABLE)])

      await chooseStatus('Blocked')

      expect(get.mock.calls.filter((c) => c[0] === '/api/projects/{key}')).toHaveLength(2)
      expect(wrapper.get('[role=alert]').text()).toContain("You can't move ERP-TA-7 to Blocked.")
    })

    it('a 409 reloads the task and says the page shows the latest', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(409, { code: 'conflict', message: '', details: {} }),
      )
      const { wrapper } = await mountAt(
        [READER],
        [ok(EDITABLE), ok({ ...EDITABLE, title: 'Post the new ledger', version: 5 })],
      )

      await chooseStatus('Blocked')

      expect(wrapper.get('h1').text()).toBe('Post the new ledger')
      expect(wrapper.get('[role=alert]').text()).toContain(
        'Someone changed this task since you opened it.',
      )
    })

    // Bug: the dismissal unsaid, or focus left where the alert was (UI-FBK-13, DL-448).
    it('dismissing the failure says so and returns focus to the status button', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(500, { code: 'internal_error', message: '', details: {} }),
      )
      const { wrapper } = await mountAt([READER], [ok(EDITABLE)])
      await chooseStatus('Blocked')

      await wrapper.get('[role=alert] button[aria-label="Dismiss alert"]').trigger('click')
      await flushPromises()

      expect(wrapper.find('[role=alert]').exists()).toBe(false)
      expect(document.activeElement).toBe(statusButton())
      await vi.waitFor(() => expect(live()).toContain('Alert dismissed'))
    })

    // Bug: focus sent to the status button that went with the permission, so it's lost.
    it('dismissing it returns focus to Actions once the status button is gone', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(403, { code: 'forbidden', message: '', details: {} }),
      )
      const { wrapper } = await mountAt(
        [READER, READER],
        [ok(EDITABLE), ok({ ...EDITABLE, allowed_actions: ['task.view', 'task.delete'] })],
      )
      await chooseStatus('Blocked')
      expect(statusButton()).toBeNull()

      await wrapper.get('[role=alert] button[aria-label="Dismiss alert"]').trigger('click')
      await flushPromises()

      expect(document.activeElement).toBe(actions())
    })

    // Bug: focus sent to a menu that, with nothing to show, has no button, so it's lost.
    it('dismissing it returns focus to the heading once Actions has nothing to show', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(403, { code: 'forbidden', message: '', details: {} }),
      )
      const { wrapper } = await mountAt(
        [READER, READER],
        [ok(EDITABLE), ok({ ...EDITABLE, allowed_actions: ['task.view'] })],
      )
      await chooseStatus('Blocked')
      expect(statusButton()).toBeNull()
      expect(actions()).toBeNull()

      await wrapper.get('[role=alert] button[aria-label="Dismiss alert"]').trigger('click')
      await flushPromises()

      expect(document.activeElement).toBe(wrapper.get('h1').element)
    })
  })

  describe('Edit (DL-436, as the requirement, DL-263)', () => {
    async function startEditing() {
      const mounted = await mountAt([READER], [ok(EDITABLE)])
      await chooseAction('Edit')
      return mounted
    }
    const field = <T extends HTMLElement>(id: string) => document.querySelector<T>(id)!

    it('turns the title, type, priority, severity, and description into a form, the facts kept beside', async () => {
      const { wrapper } = await startEditing()

      expect(wrapper.get('h1').text()).toBe('Editing ERP-TA-7')
      expect(document.activeElement).toBe(field('#edit-task-title'))
      expect(field<HTMLInputElement>('#edit-task-title').value).toBe('Post the ledger')
      expect(field<HTMLSelectElement>('#edit-task-type').value).toBe('bug')
      expect(field<HTMLSelectElement>('#edit-task-severity').value).toBe('s2')
      // The facts that stay as they are, in the grid beside the fields (F17).
      expect(facts().map(([term]) => term)).toEqual(['Restriction', 'Reporter'])
      expect(actions()).toBeNull()
      await expectNoA11yViolations(wrapper)
    })

    it('sends only what changed, with the version it started from, then shows it', async () => {
      const patch = vi
        .spyOn(client, 'PATCH')
        .mockResolvedValue(
          ok({ ...EDITABLE, title: 'Post the ledger twice', severity: 's1', version: 5 }),
        )
      const { wrapper } = await startEditing()
      const title = field<HTMLInputElement>('#edit-task-title')
      title.value = 'Post the ledger twice'
      title.dispatchEvent(new Event('input'))
      const severity = field<HTMLSelectElement>('#edit-task-severity')
      severity.value = 's1'
      severity.dispatchEvent(new Event('change'))

      document.querySelector<HTMLFormElement>('main form')!.requestSubmit()
      await flushPromises()

      expect(patch).toHaveBeenCalledWith('/api/projects/{key}/tasks/{number}', {
        params: { path: { key: 'ERP', number: 7 } },
        body: { version: 4, title: 'Post the ledger twice', severity: 's1' },
      })
      expect(wrapper.get('h1').text()).toBe('Post the ledger twice')
      expect(document.activeElement).toBe(actions())
    })

    it('hides Severity once the type is no longer a bug, and sends no severity change, even one made first', async () => {
      const patch = vi.spyOn(client, 'PATCH').mockResolvedValue(ok({ ...EDITABLE, type: 'chore' }))
      await startEditing()
      // A bug's Severity is beside its Priority, in Overview (DL-451).
      expect(groupOf('#edit-task-severity')).toBe('Overview')
      const severity = field<HTMLSelectElement>('#edit-task-severity')
      severity.value = 's1'
      severity.dispatchEvent(new Event('change'))
      const type = field<HTMLSelectElement>('#edit-task-type')
      type.value = 'chore'
      type.dispatchEvent(new Event('change'))
      await flushPromises()
      expect(document.querySelector('#edit-task-severity')).toBeNull()

      document.querySelector<HTMLFormElement>('main form')!.requestSubmit()
      await flushPromises()

      expect((patch.mock.calls[0]![1] as { body: object }).body).toEqual({
        version: 4,
        type: 'chore',
      })
    })

    it.each([
      ['still may edit: the form stays, with what was typed', ['task.view', 'task.update'], true],
      ['may no longer edit: the form goes, the page saying why', ['task.view'], false],
    ])('a refused save reloads what the user may do; %s (UI-FRM-7)', async (_, actions, stays) => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(403, { code: 'forbidden', message: '', details: {} }),
      )
      await mountAt([READER, READER], [ok(EDITABLE), ok({ ...EDITABLE, allowed_actions: actions })])
      await chooseAction('Edit')
      const title = field<HTMLInputElement>('#edit-task-title')
      title.value = 'Post the ledger twice'
      title.dispatchEvent(new Event('input'))

      document.querySelector<HTMLFormElement>('main form')!.requestSubmit()
      await flushPromises()

      expect(document.querySelector<HTMLInputElement>('#edit-task-title')?.value).toBe(
        stays ? 'Post the ledger twice' : undefined,
      )
      expect(
        document.body.textContent!.includes("You don't have permission to edit this task."),
      ).toBe(!stays)
      // Either way the alert saying so has focus (UI-FRM-7).
      expect(document.activeElement!.closest('[role=alert]')).not.toBeNull()
    })

    it('closes with nothing changed, sending nothing, focus back on Actions', async () => {
      const patch = vi.spyOn(client, 'PATCH')
      const { wrapper } = await startEditing()

      document.querySelector<HTMLFormElement>('main form')!.requestSubmit()
      await flushPromises()

      expect(patch).not.toHaveBeenCalled()
      expect(wrapper.get('h1').text()).toBe('Post the ledger')
      expect(document.activeElement).toBe(actions())
    })

    it('a 409 says someone saved since, offering Reload, what was typed kept', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(409, { code: 'conflict', message: '', details: {} }),
      )
      await startEditing()
      const title = field<HTMLInputElement>('#edit-task-title')
      title.value = 'Mine'
      title.dispatchEvent(new Event('input'))

      document.querySelector<HTMLFormElement>('main form')!.requestSubmit()
      await flushPromises()

      expect(document.querySelector('main form [role=alert]')!.textContent).toContain(
        'Someone else changed this while you were editing.',
      )
      expect(field<HTMLInputElement>('#edit-task-title').value).toBe('Mine')
    })

    it('a 404 on save: the task is gone, and the page becomes not found', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(404, { code: 'not_found', message: '', details: {} }),
      )
      const gone = failed(404, { code: 'not_found', message: '', details: {} })
      const { wrapper, get } = await mountAt([READER], [ok(EDITABLE), gone])
      void get
      await chooseAction('Edit')
      const title = field<HTMLInputElement>('#edit-task-title')
      title.value = 'Mine'
      title.dispatchEvent(new Event('input'))

      document.querySelector<HTMLFormElement>('main form')!.requestSubmit()
      await flushPromises()

      expect(wrapper.get('h1').text()).toBe('Page not found')
    })
  })

  describe('Edit: people and planning (S3-C23a, DL-436, DL-438)', () => {
    async function editWith(
      tasks: unknown[] = [ok(EDITABLE)],
      others: Record<string, unknown> = LISTS,
    ) {
      const mounted = await mountAt([READER, READER], tasks, others)
      await chooseAction('Edit')
      return mounted
    }
    const field = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
    const optionsOf = (id: string) =>
      [...field<HTMLSelectElement>(id).options].map((o) => o.textContent!.trim())
    const choose = async (id: string, value: string) => {
      const select = field<HTMLSelectElement>(id)
      select.value = value
      select.dispatchEvent(new Event('change'))
      await flushPromises()
    }
    const save = async () => {
      document.querySelector<HTMLFormElement>('main form')!.requestSubmit()
      await flushPromises()
    }
    const sentBody = (patch: { mock: { calls: unknown[][] } }) =>
      (patch.mock.calls[0]![1] as { body: object }).body

    it("fills each field with the task's, the reporter and restriction kept as facts in their places", async () => {
      await editWith()

      expect(field<HTMLInputElement>('edit-task-assignee_id').value).toBe('Ana Ruiz')
      expect(field<HTMLInputElement>('edit-task-reviewer_id').value).toBe('')
      expect(field<HTMLInputElement>('edit-task-requirement_id').value).toMatch(/^ERP-RQ-3 /)
      expect(field<HTMLSelectElement>('edit-task-phase_id').value).toBe(taskId(40))
      // The archived one is kept while it's the task's, named so; only live ones are offered.
      expect(optionsOf('edit-task-workstream_id')).toEqual([
        'None',
        'Finance (archived)',
        'Payroll',
      ])
      expect(field<HTMLInputElement>('edit-task-start_date').value).toBe('2026-12-01')
      expect(field<HTMLInputElement>('edit-task-time_estimate').value).toBe('12.5')
      expect(facts().map(([term]) => term)).toEqual(['Restriction', 'Reporter'])
      // Each field and fact in its value's group, as in view mode (F17, DL-451).
      expect(
        [
          '#edit-task-type',
          '#edit-task-requirement_id',
          '#edit-task-assignee_id',
          '#edit-task-reviewer_id',
          '#edit-task-phase_id',
          '#edit-task-workstream_id',
          '#edit-task-start_date',
          '#edit-task-due_date',
          '#edit-task-time_estimate',
          '#edit-task-time_taken',
        ].map(groupOf),
      ).toEqual([
        'Overview',
        'Overview',
        'People',
        'People',
        'Planning',
        'Planning',
        'Planning',
        'Planning',
        'Planning',
        'Planning',
      ])
      expect(
        [...document.querySelectorAll('main form dt')].map((dt) => [
          dt.textContent!.trim(),
          dt.closest('section')!.querySelector('h3')!.textContent,
        ]),
      ).toEqual([
        ['Restriction', 'Overview'],
        ['Reporter', 'People'],
      ])
      await expectNoA11yViolations(document.body)
    })

    // TD-144, the task's half.
    it('lets someone with task.reassign_reporter change the reporter', async () => {
      const editor = {
        ...EDITABLE,
        allowed_actions: [...EDITABLE.allowed_actions, 'task.reassign_reporter'],
      }
      const patch = vi.spyOn(client, 'PATCH').mockResolvedValue(ok({ ...editor, version: 5 }))
      await editWith([ok(editor)])
      expect(field<HTMLInputElement>('edit-task-reporter_id').value).toBe('Rita Reporter')

      await choosePerson('edit-task-reporter_id', 'ben', 'Ben Ode')
      await save()

      expect(sentBody(patch)).toEqual({ version: 4, reporter_id: taskId(51) })
    })

    // Bug: an emptied Reporter sent as `reporter_id: null`, met by the API's 422, not the form's own.
    it('refuses an empty Reporter before sending', async () => {
      const editor = {
        ...EDITABLE,
        allowed_actions: [...EDITABLE.allowed_actions, 'task.reassign_reporter'],
      }
      const patch = vi.spyOn(client, 'PATCH')
      await editWith([ok(editor)])
      const reporter = field<HTMLInputElement>('edit-task-reporter_id')
      reporter.focus()
      reporter.value = ''
      reporter.dispatchEvent(new Event('input'))
      await flushPromises()

      await save()

      expect(patch).not.toHaveBeenCalled()
      expect(reporter.getAttribute('aria-invalid')).toBe('true')
      expect(document.activeElement).toBe(reporter)
    })

    it('shows the reporter read-only without it', async () => {
      await editWith()

      expect(field('edit-task-reporter_id')).toBeNull()
      expect(facts().map(([term]) => term)).toContain('Reporter')
    })

    it("sends the people and planning changed, and only them, in the API's shapes", async () => {
      const patch = vi.spyOn(client, 'PATCH').mockResolvedValue(ok({ ...EDITABLE, version: 5 }))
      await editWith()

      await choosePerson('edit-task-reviewer_id', 'ben', 'Ben Ode')
      const assignee = field<HTMLInputElement>('edit-task-assignee_id')
      assignee.focus()
      assignee.value = ''
      assignee.dispatchEvent(new Event('input'))
      await flushPromises()
      await choose('edit-task-phase_id', taskId(41))
      await choosePerson('edit-task-requirement_id', 'none')
      const due = field<HTMLInputElement>('edit-task-due_date')
      due.value = '2026-12-20'
      due.dispatchEvent(new Event('input'))
      due.dispatchEvent(new Event('blur'))
      const taken = field<HTMLInputElement>('edit-task-time_taken')
      taken.value = '4.25'
      taken.dispatchEvent(new Event('blur'))
      await flushPromises()

      await save()

      expect(sentBody(patch)).toEqual({
        version: 4,
        assignee_id: null,
        reviewer_id: taskId(51),
        requirement_id: null,
        phase_id: taskId(41),
        due_date: '2026-12-20',
        time_taken: '4.25',
      })
    })

    it('a 422 on a person shows at that field, focused (UI-FRM-5)', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(422, {
          code: 'validation_error',
          message: 'The request is invalid.',
          details: {
            fields: [
              {
                loc: ['body', 'reviewer_id'],
                message: "Ben can't update tasks here.",
                type: 'not_allowed',
              },
            ],
          },
        }),
      )
      await editWith()
      await choosePerson('edit-task-reviewer_id', 'ben', 'Ben Ode')

      await save()

      expect(document.body.textContent).toContain("Ben can't update tasks here.")
      expect(document.activeElement).toBe(field('edit-task-reviewer_id'))
    })

    it('a 404 with a phase chosen and gone: the lists reload, the phase goes back, saying why', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(404, { code: 'not_found', message: '', details: {} }),
      )
      const { get } = await editWith([ok(EDITABLE)], {
        ...LISTS,
        '/api/projects/{key}/phases': ok({ items: [phase(40, 'Build')], truncated: false }),
      })
      // The list loaded before Test was deleted elsewhere: offered once, then gone.
      const select = field<HTMLSelectElement>('edit-task-phase_id')
      select.add(new Option('Test', taskId(41)))
      await choose('edit-task-phase_id', taskId(41))

      await save()

      expect(field<HTMLSelectElement>('edit-task-phase_id').value).toBe(taskId(40))
      expect(document.body.textContent).toContain("What you chose isn't there any more.")
      expect(document.activeElement).toBe(field('edit-task-phase_id'))
      expect(get.mock.calls.filter((c) => c[0] === '/api/projects/{key}/phases')).toHaveLength(2)
    })

    it('a 404 with a phase chosen, the task itself gone: the page becomes not found', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(404, { code: 'not_found', message: '', details: {} }),
      )
      const gone = failed(404, { code: 'not_found', message: '', details: {} })
      const { wrapper } = await editWith([ok(EDITABLE), gone])
      await choose('edit-task-phase_id', taskId(41))

      await save()

      expect(wrapper.get('h1').text()).toBe('Page not found')
    })

    it("lists that couldn't load say so, with Try again; the fields offer the task's own meanwhile", async () => {
      const down = failed(500, { code: 'internal_error', message: '', details: {} })
      await editWith([ok(EDITABLE)], { ...LISTS, '/api/projects/{key}/phases': down })

      expect(document.body.textContent).toContain(
        "Couldn't load the phases, workstreams, and requirements",
      )
      expect(optionsOf('edit-task-phase_id')).toEqual(['None', 'Build'])
    })

    it('saves nothing for a task with no estimate or time taken, nothing changed (the null pair)', async () => {
      const patch = vi.spyOn(client, 'PATCH')
      const { wrapper } = await editWith([
        ok({ ...EDITABLE, time_estimate: null, time_taken: null }),
      ])

      await save()

      expect(patch).not.toHaveBeenCalled()
      expect(wrapper.get('h1').text()).toBe('Post the ledger')
    })

    it("Try again loads the lists, then focuses the first field they fill (Phase, for one who can't read requirements)", async () => {
      const down = failed(500, { code: 'internal_error', message: '', details: {} })
      const others: Record<string, unknown> = { ...LISTS, '/api/projects/{key}/phases': down }
      await editWith(
        [
          ok({
            ...EDITABLE,
            allowed_actions: ['task.view', 'task.update', 'phase.view', 'workstream.view'],
          }),
        ],
        others,
      )
      expect(document.body.textContent).toContain("Couldn't load the phases and workstreams")
      others['/api/projects/{key}/phases'] = LISTS['/api/projects/{key}/phases']
      const retry = button('Try again')!
      retry.focus()

      retry.click()
      await flushPromises()

      expect(document.activeElement).toBe(field('edit-task-phase_id'))
    })

    it.each([
      ['may change it: where to', ['task.raise_restriction'], true],
      ['may not: nothing', [], false],
    ])('the restriction in edit mode says how it changes to one who %s', async (_, more, said) => {
      await editWith([ok({ ...EDITABLE, allowed_actions: [...EDITABLE.allowed_actions, ...more] })])

      expect(document.body.textContent!.includes('Changed from Actions once')).toBe(said)
    })

    it("shows the requirement as a fact to one who can't read requirements, and doesn't load them", async () => {
      const { get } = await editWith([
        ok({
          ...EDITABLE,
          allowed_actions: ['task.view', 'task.update', 'phase.view', 'workstream.view'],
        }),
      ])

      expect(field('edit-task-requirement_id')).toBeNull()
      expect(facts().map(([term]) => term)).toEqual(['Requirement', 'Restriction', 'Reporter'])
      expect(get.mock.calls.some((c) => c[0] === '/api/projects/{key}/requirements')).toBe(false)
    })
  })

  describe("the restriction (DL-251, as the requirement's)", () => {
    it("is changed from More actions for those who may raise it, through the task's own PUT", async () => {
      const restricted = { ...EDITABLE, restriction_level: 'confidential' as const, version: 5 }
      const put = vi.spyOn(client, 'PUT').mockResolvedValue(ok(restricted))
      await mountAt(
        [READER],
        [
          ok({
            ...EDITABLE,
            allowed_actions: [...EDITABLE.allowed_actions, 'task.raise_restriction'],
          }),
        ],
      )

      await chooseAction('Change restriction…')
      expect(document.querySelector('dialog[open] h2')!.textContent!.trim()).toBe(
        'Restriction of ERP-TA-7',
      )
      const level = document.querySelector<HTMLInputElement>(
        'dialog[open] input[value="confidential"]',
      )!
      level.click()
      document.querySelector<HTMLFormElement>('dialog[open] form')!.requestSubmit()
      await flushPromises()

      expect(put).toHaveBeenCalledWith('/api/projects/{key}/tasks/{number}/restriction', {
        params: { path: { key: 'ERP', number: 7 } },
        body: { level: 'confidential', categories: [] },
      })
      expect(document.querySelector('dialog[open]')).toBeNull()
    })

    // R0k.1, DL-485. Bugs: the group left in the dialog; or a save that clears what it holds unseen.
    it('saving a level sends the stored categories back', async () => {
      const stored: TaskRead = {
        ...EDITABLE,
        allowed_actions: [...EDITABLE.allowed_actions, 'task.raise_restriction'],
        restriction_categories: ['financial', 'pii'],
      }
      const put = vi
        .spyOn(client, 'PUT')
        .mockResolvedValue(ok({ ...stored, restriction_level: 'confidential' }))
      await mountAt([READER], [ok(stored)])

      await chooseAction('Change restriction…')
      const dialog = document.querySelector('dialog[open]')!
      expect([...dialog.querySelectorAll('legend')].map((l) => l.textContent)).toEqual([
        'Restriction',
      ])
      dialog.querySelector<HTMLInputElement>('input[type=radio][value=confidential]')!.click()
      dialog.querySelector('form')!.requestSubmit()
      await flushPromises()

      expect(put).toHaveBeenCalledWith('/api/projects/{key}/tasks/{number}/restriction', {
        params: { path: { key: 'ERP', number: 7 } },
        body: { level: 'confidential', categories: ['financial', 'pii'] },
      })
    })

    // UI-FRM-7, DL-485. Bug: the categories kept from when the dialog opened, so one added since is
    // refused as a lowering on every try.
    it("after a refused save, sends the categories the page's reload returned", async () => {
      const stored: TaskRead = {
        ...EDITABLE,
        allowed_actions: [...EDITABLE.allowed_actions, 'task.raise_restriction'],
        restriction_categories: ['financial'],
      }
      const reloaded: TaskRead = { ...stored, restriction_categories: ['financial', 'pii'] }
      const put = vi
        .spyOn(client, 'PUT')
        .mockResolvedValueOnce(failed(403, { code: 'forbidden', message: '', details: {} }))
        .mockResolvedValueOnce(ok({ ...reloaded, restriction_level: 'confidential' }))
      await mountAt([READER], [ok(stored), ok(reloaded)])

      await chooseAction('Change restriction…')
      document
        .querySelector<HTMLInputElement>('dialog[open] input[type=radio][value=confidential]')!
        .click()
      document.querySelector<HTMLFormElement>('dialog[open] form')!.requestSubmit()
      await flushPromises()
      document.querySelector<HTMLFormElement>('dialog[open] form')!.requestSubmit()
      await flushPromises()

      expect(put).toHaveBeenCalledTimes(2)
      expect(put).toHaveBeenLastCalledWith('/api/projects/{key}/tasks/{number}/restriction', {
        params: { path: { key: 'ERP', number: 7 } },
        body: { level: 'confidential', categories: ['financial', 'pii'] },
      })
    })

    // R0k.1. Bug: the fact left empty, its badge hiding itself while the page counts categories.
    it('reads "None" with only hidden categories', async () => {
      await mountAt(
        [READER],
        [ok({ ...EDITABLE, effective_restriction_categories: ['financial', 'pii'] })],
      )

      expect(facts()).toContainEqual(['Restriction', 'None'])
    })

    it('is offered to no one who may neither raise nor lower it', async () => {
      await mountAt([READER], [ok(EDITABLE)])

      actions()!.click()
      await flushPromises()
      expect(menuItems().map((li) => li.textContent!.trim())).not.toContain('Change restriction…')
    })
  })

  it('names a requirement in the trash, marked Deleted, its ID not a link to a page it has no more (DL-438)', async () => {
    await mountAt(
      [READER],
      [ok({ ...EDITABLE, requirement: { number: 3, title: 'Vendor master', deleted: true } })],
    )

    expect(facts()).toContainEqual(['Requirement', 'ERP-RQ-3 Vendor master Deleted'])
    expect(document.querySelector('main a[href$="/requirements/3"]')).toBeNull()
  })

  describe('deleting (R17.2, DL-287)', () => {
    const deletable: TaskRead = {
      ...EDITABLE,
      allowed_actions: [...EDITABLE.allowed_actions, 'task.delete'],
    }

    it('offers Delete… last, only with task.delete', async () => {
      await mountAt([READER], [ok(EDITABLE)])
      actions()!.click()
      await flushPromises()
      expect(menuItems().map((li) => li.textContent!.trim())).not.toContain('Delete…')
      actions()!.click()
      await flushPromises()
      document.body.innerHTML = ''
      await mountAt([READER], [ok(deletable)])
      actions()!.click()
      await flushPromises()
      expect(
        menuItems()
          .map((li) => li.textContent!.trim())
          .at(-1),
      ).toBe('Delete…')
    })

    it('leaves the page for the backlog, which is told what was deleted', async () => {
      const del = vi.spyOn(client, 'DELETE').mockResolvedValue(ok(undefined))
      const { router } = await mountAt([READER], [ok(deletable)])

      await chooseAction('Delete…')
      document.querySelector<HTMLFormElement>('dialog[open] form')!.requestSubmit()
      await flushPromises()

      expect(del).toHaveBeenCalledWith('/api/projects/{key}/tasks/{number}', {
        params: { path: { key: 'ERP', number: 7 } },
      })
      expect(router.currentRoute.value.name).toBe('project-backlog')
      expect(router.options.history.state.deleted).toBe('ERP-TA-7')
    })

    it('a 404: the task was already deleted, and the page becomes not found', async () => {
      vi.spyOn(client, 'DELETE').mockResolvedValue(
        failed(404, { code: 'not_found', message: '', details: {} }),
      )
      const gone = failed(404, { code: 'not_found', message: '', details: {} })
      const { wrapper } = await mountAt([READER], [ok(deletable), gone])

      await chooseAction('Delete…')
      document.querySelector<HTMLFormElement>('dialog[open] form')!.requestSubmit()
      await flushPromises()

      expect(wrapper.get('h1').text()).toBe('Page not found')
    })
  })
})
