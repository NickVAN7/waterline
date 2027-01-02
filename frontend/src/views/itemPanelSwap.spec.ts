// What a list page itself adds to `useItemPanel` when another item swaps into the open panel, the
// same on both pages: the last item's title and status go before the next one has loaded.
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { client } from '@/api/client'
import { useCurrentUserStore } from '@/stores/currentUser'
import { me, ok } from '@/test/api'
import { stubDialog, stubResizeObserver, stubWidth } from '@/test/overlay'
import { project } from '@/test/projects'
import { requirementRead } from '@/test/requirements'
import { withTrailRoutes } from '@/test/router'
import { taskRead } from '@/test/tasks'
import RequirementsView from '@/views/requirement/RequirementsView.vue'
import TasksView from '@/views/task/TasksView.vue'

beforeEach(() => {
  setActivePinia(createPinia())
  stubResizeObserver()
  stubDialog()
  stubWidth(false)
})
afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('another item swapped into the side panel', () => {
  // Bug: focus lands on a heading that still names the last item, until the next one loads.
  it.each([
    ['task', 'TA', 'project-backlog', TasksView, taskRead(2, 'Tax codes')],
    ['requirement', 'RQ', 'project-requirements', RequirementsView, requirementRead(2, 'Payments')],
  ])("never shows the last %s's title or status", async (_, prefix, name, component, second) => {
    useCurrentUserStore().me = me()
    const reader = project({
      allowed_actions: ['project.view', 'task.view', 'requirement.view'],
    })
    vi.spyOn(client, 'GET').mockImplementation(((
      path: string,
      init: { params: { path: { number?: number } } },
    ) => {
      if (path === '/api/projects/{key}') return Promise.resolve(ok(reader))
      if (/\/(tasks|requirements)\/\{number\}$/.test(path))
        // The second item loads; the first never answers.
        return init.params.path.number === 2 ? Promise.resolve(ok(second)) : new Promise(() => {})
      return Promise.resolve(ok({ items: [], total: 0, truncated: false, next_cursor: null }))
    }) as never)
    const router = createRouter({
      history: createMemoryHistory(),
      routes: withTrailRoutes([
        { path: '/:orgSlug/projects/:key/list', name, component },
        { path: '/:orgSlug/projects/:key/tasks/:number', name: 'project-task', component: {} },
        {
          path: '/:orgSlug/projects/:key/requirements/:number',
          name: 'project-requirement',
          component: {},
        },
        { path: '/:orgSlug/projects/:key/trash', name: 'project-trash', component: {} },
      ]),
    })
    await router.push(`/acme/projects/ERP/list?open=${prefix}-2`)
    const wrapper = mount(
      { template: '<main><RouterView /></main>' },
      { global: { plugins: [router, PrimeVue] }, attachTo: document.body },
    )
    await flushPromises()
    const heading = () => document.querySelector('dialog[open] h2')!
    // The ID and status, which describe the title (UI-SHL-11).
    const meta = () => document.getElementById(heading().getAttribute('aria-describedby')!)!
    expect(heading().textContent!.trim()).toBe(second.title)
    expect(meta().textContent).toContain('Status:')

    await router.push(`/acme/projects/ERP/list?open=${prefix}-1`)
    await flushPromises()

    expect(heading().textContent!.trim()).toBe(`ERP-${prefix}-1`)
    expect(meta().textContent).not.toContain('Status:')
    wrapper.unmount()
  })
})
