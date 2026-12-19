import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { client } from '@/api/client'
import type { components } from '@/api/schema'
import { installRouteFocus } from '@/app/routeFocus'
import { useCurrentUserStore } from '@/stores/currentUser'
import { openPicker } from '@/test/picker'
import { expectNoA11yViolations } from '@/test/a11y'
import { failed, me, ok } from '@/test/api'
import { stubDialog, stubResizeObserver } from '@/test/overlay'
import { project } from '@/test/projects'
import { requirementId, requirementItem } from '@/test/requirements'
import { withTrailRoutes } from '@/test/router'
import { trail } from '@/test/trail'

import NewTaskView from './NewTaskView.vue'

type Project = components['schemas']['ProjectRead']
type Result = ReturnType<typeof ok>

const Page = { template: '<h1>page</h1>' }
const NEW = '/acme/projects/ERP/tasks/new'
const CREATOR = project({
  allowed_actions: ['project.view', 'task.view', 'task.create', 'requirement.view'],
})
const READER = project({ allowed_actions: ['project.view', 'task.view', 'requirement.view'] })
const REQUIREMENTS = { items: [requirementItem(1, 'Invoicing')], truncated: false }

/** Mounts the page, arrived at from the backlog with `state`; `projects` and `lists` answer the
 * GETs in turn. */
async function mountAt(
  projects: (Project | Result)[],
  lists: unknown[] = [ok(REQUIREMENTS)],
  state = {},
) {
  useCurrentUserStore().me = me()
  const answer = (p: Project | Result) => ('response' in p ? p : ok(p))
  const answers = { project: projects.map(answer), lists: [...lists] }
  const next = (list: unknown[]) => (list.length > 1 ? list.shift() : list[0])
  const get = vi
    .spyOn(client, 'GET')
    .mockImplementation(((path: string) =>
      Promise.resolve(
        path === '/api/projects/{key}/requirements' ? next(answers.lists) : next(answers.project),
      )) as never)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: withTrailRoutes([
      { path: '/', name: 'my-work', component: Page },
      { path: '/status', name: 'status', component: Page },
      { path: '/:orgSlug/projects/:key/tasks/backlog', name: 'project-backlog', component: Page },
      { path: '/:orgSlug/projects/:key/tasks/board', name: 'project-board', component: Page },
      {
        path: '/:orgSlug/projects/:key/tasks/new',
        name: 'project-task-new',
        component: NewTaskView,
        meta: { settlesItself: true },
      },
    ]),
  })
  installRouteFocus(router)
  await router.push('/acme/projects/ERP/tasks/backlog')
  const wrapper = mount(
    { template: '<main><RouterView /></main>' },
    { global: { plugins: [router, PrimeVue] }, attachTo: document.body },
  )
  await router.push({ path: NEW, state })
  await flushPromises()
  return { wrapper, get, router }
}

const title = () => document.querySelector<HTMLInputElement>('#create-task-title')!
const type = () => document.querySelector<HTMLSelectElement>('#create-task-type')!
const requirement = () => document.querySelector<HTMLInputElement>('#create-task-requirement')!
async function submit() {
  document.querySelector<HTMLFormElement>('main form')!.requestSubmit()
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
})
enableAutoUnmount(afterEach)

describe('NewTaskView', () => {
  it('is the create form on its own page, empty, settled on its h1 (DL-434)', async () => {
    const { wrapper } = await mountAt([CREATOR])

    expect(wrapper.get('h1').text()).toBe('Create a task')
    expect(trail()).toEqual({
      links: [
        ['Acme Manufacturing', '/acme/projects'],
        ['ERP rollout', '/acme/projects/ERP'],
        ['Tasks', '/acme/projects/ERP/tasks/backlog'],
      ],
      current: 'Create a task',
    })
    expect(document.title).toBe('Create a task · Waterline')
    expect(document.activeElement).toBe(wrapper.get('h1').element)
    expect(title().value).toBe('')
    expect(type().value).toBe('feature')
    expect(requirement().value).toBe('None')
    await expectNoA11yViolations(wrapper)
  })

  it('keeps what the dialog held when it was expanded (UI-SHL-12, UI-FRM-13)', async () => {
    await mountAt([CREATOR], [ok(REQUIREMENTS)], {
      draft: {
        title: 'Post the ledger',
        description_md: 'Typed',
        type: 'bug',
        priority: 'low',
        requirement_id: requirementId(1),
      },
      from: 'project-board',
    })

    expect(title().value).toBe('Post the ledger')
    expect(type().value).toBe('bug')
    expect(requirement().value).toBe('ERP-RQ-1 Invoicing')
  })

  it('creates it and is replaced by the tab it came from with it open, so Back goes there', async () => {
    const post = vi
      .spyOn(client, 'POST')
      .mockResolvedValue(ok({ number: 7 } as components['schemas']['TaskRead']))
    const { router } = await mountAt([CREATOR], [ok(REQUIREMENTS)], { from: 'project-board' })
    title().value = 'Post the ledger'
    title().dispatchEvent(new Event('input'))

    await submit()

    expect(post).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.fullPath).toBe('/acme/projects/ERP/tasks/board?open=TA-7')
    router.back()
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/acme/projects/ERP/tasks/backlog')
  })

  it('Cancel goes back to where the dialog was opened, a requirement say', async () => {
    const { router } = await mountAt([CREATOR], [ok(REQUIREMENTS)], {
      back: '/acme/projects/ERP/requirements/1',
    })

    expect(document.querySelector('main form a')!.getAttribute('href')).toBe(
      '/acme/projects/ERP/requirements/1',
    )
    expect(router.currentRoute.value.fullPath).toBe(NEW)
  })

  it('Cancel goes back to the tasks, sending nothing', async () => {
    const post = vi.spyOn(client, 'POST')
    const { router } = await mountAt([CREATOR])

    document.querySelector<HTMLAnchorElement>('main form a')!.click()
    await flushPromises()

    expect(post).not.toHaveBeenCalled()
    expect(router.currentRoute.value.fullPath).toBe('/acme/projects/ERP/tasks/backlog')
  })

  it("is the 403 page, without loading the requirements, for someone who can't create tasks", async () => {
    const { wrapper, get } = await mountAt([READER])

    expect(wrapper.text()).toContain("Ask one of the project's admins")
    expect(document.querySelector('form')).toBeNull()
    expect(get.mock.calls.some((c) => c[0] === '/api/projects/{key}/requirements')).toBe(false)
  })

  it('a 403 reloads what the user may do, and the page becomes the 403 page (UI-FRM-7)', async () => {
    vi.spyOn(client, 'POST').mockResolvedValue(
      failed(403, { code: 'forbidden', message: '', details: {} }),
    )
    const { wrapper } = await mountAt([CREATOR, READER])
    title().value = 'Post the ledger'
    title().dispatchEvent(new Event('input'))

    await submit()

    expect(document.querySelector('form')).toBeNull()
    expect(document.activeElement).toBe(wrapper.get('h1').element)
  })

  it('shows an error with Try again when the requirements fail to load, and loads them again', async () => {
    const { wrapper } = await mountAt(
      [CREATOR],
      [
        failed(500, { code: 'x', message: '', details: {}, request_id: 'abc12345' }),
        ok(REQUIREMENTS),
      ],
    )
    expect(wrapper.text()).toContain("Couldn't load the requirements")
    expect(wrapper.text()).toContain('Reference: abc12345')

    ;[...document.querySelectorAll<HTMLButtonElement>('main button')]
      .find((b) => b.textContent!.trim() === 'Try again')!
      .click()
    await flushPromises()

    expect(await openPicker('create-task-requirement')).toEqual(['None', 'ERP-RQ-1 Invoicing'])
  })

  it('becomes the not-found page when a create finds the project gone', async () => {
    const gone = failed(404, { code: 'not_found', message: '', details: {} })
    vi.spyOn(client, 'POST').mockResolvedValue(gone)
    const { wrapper } = await mountAt([CREATOR, gone])
    title().value = 'Post the ledger'
    title().dispatchEvent(new Event('input'))

    await submit()

    expect(wrapper.get('h1').text()).toBe('Page not found')
  })

  it('names a requirement the draft carries that the loaded list lacks as not in the list', async () => {
    await mountAt([CREATOR], [ok(REQUIREMENTS)], {
      draft: {
        title: 'Post the ledger',
        description_md: '',
        type: 'feature',
        priority: 'medium',
        requirement_id: requirementId(9),
      },
    })

    expect(requirement().value).toBe('Not in the list')
    expect(await openPicker('create-task-requirement')).toEqual([
      'None',
      'Not in the list',
      'ERP-RQ-1 Invoicing',
    ])
  })

  it('is the not-found page, settled, for a project missing or hidden (UI-FBK-14)', async () => {
    const { wrapper } = await mountAt([
      failed(404, { code: 'not_found', message: '', details: {} }),
    ])

    expect(wrapper.get('h1').text()).toBe('Page not found')
  })
})
