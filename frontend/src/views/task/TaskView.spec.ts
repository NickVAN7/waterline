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
import { stubDialog, stubResizeObserver } from '@/test/overlay'
import { project } from '@/test/projects'
import { withTrailRoutes } from '@/test/router'
import { taskRead } from '@/test/tasks'
import { trail } from '@/test/trail'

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
  assignee_name: 'Ana Ruiz',
  assignee_is_active: true,
  requirement: { number: 3, title: 'Vendor master' },
  phase_name: 'Build',
  workstream_name: 'Finance',
  start_date: '2026-12-01',
  due_date: '2026-12-15',
  time_estimate: '12.50',
  time_taken: '3',
  description_md: '## Steps\n\nPost it.',
  branch_name: 'erp-ta-7-post-the-ledger',
  version: 4,
  allowed_actions: ['task.view', 'task.update'],
  allowed_transitions: ['todo', 'blocked', 'in_review'],
})

/** Mounts the page from a link; `projects` and `tasks` answer the GETs in turn. */
async function mountAt(projects: Project[], tasks: unknown[]) {
  useCurrentUserStore().me = me()
  const answers = { project: projects.map((p) => ok(p)), task: [...tasks] }
  const next = (list: unknown[]) => (list.length > 1 ? list.shift() : list[0])
  const get = vi
    .spyOn(client, 'GET')
    .mockImplementation(((path: string) =>
      Promise.resolve(
        path === '/api/projects/{key}/tasks/{number}' ? next(answers.task) : next(answers.project),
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
const live = () =>
  [...document.querySelectorAll('main p[aria-live=polite]')].map((p) => p.textContent!.trim())
const menuItems = () => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')]
async function chooseStatus(label: string) {
  button('Change status')!.click()
  await flushPromises()
  menuItems()
    .find((li) => li.textContent!.trim() === label)!
    .querySelector<HTMLElement>('[data-pc-section=itemcontent]')!
    .click()
  await flushPromises()
}

beforeEach(() => {
  setActivePinia(createPinia())
  stubResizeObserver()
  stubDialog()
})
afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  vi.useRealTimers()
})
enableAutoUnmount(afterEach)

describe('TaskView', () => {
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
    expect(facts()).toEqual([
      // A bug is a Defect on an ERP project (design-doc §1.1).
      ['Type', 'Defect'],
      ['Priority', 'High'],
      ['Assignee', 'Ana Ruiz'],
      ['Reviewer', 'None'],
      ['Reporter', 'Rita Reporter'],
      ['Requirement', 'ERP-RQ-3 Vendor master'],
      ['Phase', 'Build'],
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
      ['Restriction', 'None'],
      ['Severity', 'S2'],
    ])
    expect(
      wrapper
        .findAll('a')
        .find((a) => a.text() === 'ERP-RQ-3')!
        .attributes('href'),
    ).toBe('/acme/projects/ERP/requirements/3')
    expect(wrapper.get('h3').text()).toBe('Steps')
    // A reader: no Edit, no status menu; Copy branch name is for anyone.
    expect(button('Edit')).toBeUndefined()
    expect(button('Change status')).toBeUndefined()
    expect(button('Copy branch name')).toBeDefined()
    await expectNoA11yViolations(wrapper)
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

  describe('Copy branch name (DL-408)', () => {
    it('copies it, and says so beside the button, seen as well as heard', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      const writeText = vi.fn().mockResolvedValue(undefined)
      vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
      await mountAt([READER], [ok(EDITABLE)])

      button('Copy branch name')!.click()
      await flushPromises()
      await vi.runAllTimersAsync()

      expect(writeText).toHaveBeenCalledWith('erp-ta-7-post-the-ledger')
      const said = [...document.querySelectorAll('main p[aria-live=polite]')].find(
        (p) => p.textContent!.trim() === 'Branch name copied.',
      )!
      expect(said.classList.contains('sr-only')).toBe(false)
      vi.unstubAllGlobals()
    })

    it('drops the note once a saved title renames the branch', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      vi.stubGlobal('navigator', {
        ...navigator,
        clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
      })
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        ok({
          ...EDITABLE,
          title: 'Post it twice',
          branch_name: 'erp-ta-7-post-it-twice',
          version: 5,
        }),
      )
      await mountAt([READER], [ok(EDITABLE)])
      button('Copy branch name')!.click()
      await flushPromises()
      await vi.runAllTimersAsync()
      expect(live()).toContain('Branch name copied.')

      button('Edit')!.click()
      await flushPromises()
      const title = document.querySelector<HTMLInputElement>('#edit-task-title')!
      title.value = 'Post it twice'
      title.dispatchEvent(new Event('input'))
      document.querySelector<HTMLFormElement>('main form')!.requestSubmit()
      await flushPromises()
      await vi.runAllTimersAsync()

      expect(live()).not.toContain('Branch name copied.')
      vi.unstubAllGlobals()
    })

    it("says what it is when the browser won't copy, never a false success", async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      vi.stubGlobal('navigator', {
        ...navigator,
        clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
      })
      await mountAt([READER], [ok(EDITABLE)])

      button('Copy branch name')!.click()
      await flushPromises()
      await vi.runAllTimersAsync()

      expect(live()).toContain("Couldn't copy the branch name. It's erp-ta-7-post-the-ledger.")
      vi.unstubAllGlobals()
    })
  })

  describe('the status menu (design-doc §5)', () => {
    it('offers the statuses the server allows and its own, and moves it', async () => {
      const patch = vi
        .spyOn(client, 'PATCH')
        .mockResolvedValue(ok({ ...EDITABLE, status: 'in_review', version: 5 }))
      const { wrapper } = await mountAt([READER], [ok(EDITABLE)])
      button('Change status')!.click()
      await flushPromises()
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
  })

  describe('Edit (DL-436, as the requirement, DL-263)', () => {
    async function startEditing() {
      const mounted = await mountAt([READER], [ok(EDITABLE)])
      button('Edit')!.click()
      await flushPromises()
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
      expect(wrapper.text()).toContain('Vendor master')
      expect(button('Change status')).toBeUndefined()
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
      expect(document.activeElement).toBe(button('Edit'))
    })

    it('hides Severity once the type is no longer a bug, and sends no severity change, even one made first', async () => {
      const patch = vi.spyOn(client, 'PATCH').mockResolvedValue(ok({ ...EDITABLE, type: 'chore' }))
      await startEditing()
      // A bug's Severity is last, after the details: Type's help says so.
      expect(document.body.textContent).toContain('A bug also has a Severity, after the details.')
      const severity = field<HTMLSelectElement>('#edit-task-severity')
      severity.value = 's1'
      severity.dispatchEvent(new Event('change'))
      const type = field<HTMLSelectElement>('#edit-task-type')
      type.value = 'chore'
      type.dispatchEvent(new Event('change'))
      await flushPromises()
      expect(document.querySelector('#edit-task-severity')).toBeNull()
      expect(document.body.textContent).not.toContain('A bug also has a Severity')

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
      button('Edit')!.click()
      await flushPromises()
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

    it('closes with nothing changed, sending nothing, focus back on Edit', async () => {
      const patch = vi.spyOn(client, 'PATCH')
      const { wrapper } = await startEditing()

      document.querySelector<HTMLFormElement>('main form')!.requestSubmit()
      await flushPromises()

      expect(patch).not.toHaveBeenCalled()
      expect(wrapper.get('h1').text()).toBe('Post the ledger')
      expect(document.activeElement).toBe(button('Edit'))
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
      button('Edit')!.click()
      await flushPromises()
      const title = field<HTMLInputElement>('#edit-task-title')
      title.value = 'Mine'
      title.dispatchEvent(new Event('input'))

      document.querySelector<HTMLFormElement>('main form')!.requestSubmit()
      await flushPromises()

      expect(wrapper.get('h1').text()).toBe('Page not found')
    })
  })
})
