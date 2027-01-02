import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { client } from '@/api/client'
import type { components } from '@/api/schema'
import { useCurrentOrgStore } from '@/stores/currentOrg'
import { useCurrentUserStore } from '@/stores/currentUser'
import { expectNoA11yViolations } from '@/test/a11y'
import { ACME, failed, me, noContent, ok } from '@/test/api'
import { project } from '@/test/projects'
import { withTrailRoutes } from '@/test/router'

import ProjectHomeView from './ProjectHomeView.vue'

const Page = { template: '<h1>page</h1>' }
const NOT_FOUND = failed(404, { code: 'not_found', message: 'Not found.', details: {} })

async function mountAt(path: string) {
  useCurrentUserStore().me = me()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: withTrailRoutes([
      { path: '/', name: 'my-work', component: Page },
      { path: '/status', name: 'status', component: Page },
      { path: '/:orgSlug/projects/:key', name: 'project-home', component: ProjectHomeView },
      ...['members', 'timeline', 'requirements', 'tasks/backlog'].map((page) => ({
        path: `/:orgSlug/projects/:key/${page}`,
        name: page === 'tasks/backlog' ? 'project-backlog' : `project-${page}`,
        component: Page,
      })),
    ]),
  })
  await router.push(path)
  const wrapper = mount(
    { template: '<main><RouterView :key="$route.path" /></main>' },
    { global: { plugins: [router] }, attachTo: document.body },
  )
  await flushPromises()
  return { wrapper, router }
}

beforeEach(() => {
  setActivePinia(createPinia())
})

afterEach(() => {
  document.body.innerHTML = ''
})

describe('ProjectHomeView', () => {
  it("shows the project's header and makes it the selected project", async () => {
    const get = vi.spyOn(client, 'GET').mockResolvedValue(ok(project()))

    const { wrapper } = await mountAt('/acme/projects/ERP')

    expect(get).toHaveBeenCalledWith('/api/projects/{key}', { params: { path: { key: 'ERP' } } })
    expect(wrapper.get('h1').text()).toBe('ERP rollout')
    // Its trail: the org, then the project, the page itself (DL-327).
    const trail = wrapper.get('nav[aria-label=Breadcrumb]')
    expect(trail.findAll('a').map((a) => [a.text(), a.attributes('href')])).toEqual([
      ['Acme Manufacturing', '/acme/projects'],
    ])
    expect(trail.get('[aria-current=page]').text()).toBe('ERP rollout')
    expect(wrapper.get('header').text()).toContain('ERP')
    expect(wrapper.get('header').text()).toContain('Active')
    expect(wrapper.get('header').text()).toContain('Lead: Liam Lead')
    expect(wrapper.text()).not.toContain('No lead')
    expect(wrapper.get('header').text()).not.toContain('Deactivated')
    // No level and no categories: no restriction badge (UI-FBK-6).
    expect(wrapper.get('header').text()).not.toContain('Internal')
    expect(wrapper.get('header').text()).not.toContain('No restriction level')
    expect(document.title).toBe('ERP · Waterline')
    expect(useCurrentOrgStore().project?.key).toBe('ERP')
    await expectNoA11yViolations(wrapper)
  })

  it('flags a project with no lead, and an archived one', async () => {
    vi.spyOn(client, 'GET').mockResolvedValue(
      ok(project({ lead_id: null, lead_name: null, archived: true })),
    )

    const { wrapper } = await mountAt('/acme/projects/ERP')

    expect(wrapper.get('header').text()).toContain('No lead')
    expect(wrapper.text()).toContain('This project is archived. It is read-only.')
  })

  it('marks a deactivated lead, who stays the lead (design-doc §1.1; TD-45)', async () => {
    vi.spyOn(client, 'GET').mockResolvedValue(ok(project({ lead_is_active: false })))

    const { wrapper } = await mountAt('/acme/projects/ERP')

    expect(wrapper.get('header').text()).toContain('Lead: Liam Lead')
    expect(wrapper.get('header').text()).toContain('Deactivated')
  })

  it('shows the restriction badge in the header, its level as text without the hidden categories (UI-FBK-6, DL-485)', async () => {
    vi.spyOn(client, 'GET').mockResolvedValue(
      ok(
        project({
          restriction_level: 'confidential',
          restriction_categories: ['financial', 'pii'],
        }),
      ),
    )

    const { wrapper } = await mountAt('/acme/projects/ERP')

    expect(wrapper.get('header').text()).toContain('Restriction: Confidential')
    expect(wrapper.get('header').text()).not.toMatch(/Financial|Personal data/)
    await expectNoA11yViolations(wrapper)
  })

  it("shows the not-found page for a project the user can't see", async () => {
    vi.spyOn(client, 'GET').mockResolvedValue(NOT_FOUND)

    const { wrapper } = await mountAt('/acme/projects/SECRET')

    expect(wrapper.get('h1').text()).toBe('Page not found')
    expect(useCurrentOrgStore().project).toBeNull()
  })

  it.each([
    ['a lowercase key', '/acme/projects/erp'],
    ['a stale org slug', '/acme-old/projects/ERP'],
  ])('replaces %s with the project URL', async (_, path) => {
    vi.spyOn(client, 'GET').mockResolvedValue(ok(project()))

    const { router, wrapper } = await mountAt(path)
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/acme/projects/ERP')
    expect(wrapper.get('h1').text()).toBe('ERP rollout')
    expect(useCurrentOrgStore().org?.id).toBe(ACME.id)
  })

  it('shows an error state for another failure, and Try again loads it', async () => {
    vi.spyOn(client, 'GET')
      .mockResolvedValueOnce(failed(503, { code: 'network_error', message: '', details: {} }))
      .mockResolvedValueOnce(ok(project()))
    const { wrapper } = await mountAt('/acme/projects/ERP')
    expect(wrapper.get('h1').text()).toBe('ERP')
    expect(wrapper.text()).toContain("Couldn't load this project")

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Try again')!
      .trigger('click')
    await flushPromises()

    expect(wrapper.get('h1').text()).toBe('ERP rollout')
    expect(document.activeElement).toBe(wrapper.get('h1').element)
    expect(useCurrentOrgStore().project?.key).toBe('ERP')
  })

  describe('Get started (DL-201, DL-449)', () => {
    const STEPS: components['schemas']['GetStarted'] = {
      hidden: false,
      invite_team: true,
      compile_plan: false,
      has_requirement: false,
      has_task: false,
    }
    const section = (wrapper: VueWrapper) => wrapper.find('[aria-labelledby=get-started-heading]')
    const links = (wrapper: VueWrapper) =>
      section(wrapper)
        .findAll('a')
        .map((a) => [a.text(), a.attributes('href')])

    it('lists the three steps, each ticked or not in words, each linking to where it is done', async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(ok(project({ get_started: STEPS })))

      const { wrapper } = await mountAt('/acme/projects/ERP')

      const steps = section(wrapper)
        .findAll('li')
        .map((li) => li.find('.font-semibold').text())
      expect(section(wrapper).text()).toContain('1 of 3 done')
      expect(steps).toEqual([
        'Invite your team, done',
        'Compile your plan, not done',
        'Start your project, not done',
      ])
      expect(links(wrapper)).toEqual([
        ['Add members and set their roles', '/acme/projects/ERP/members'],
        ['Add phases, with dates', '/acme/projects/ERP/timeline'],
        ['Add a requirement', '/acme/projects/ERP/requirements'],
        ['Add a task', '/acme/projects/ERP/tasks/backlog'],
      ])
      await expectNoA11yViolations(wrapper)
    })

    it('ticks Start your project once either part is started (loose ticks)', async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(
        ok(project({ get_started: { ...STEPS, has_task: true } })),
      )

      const { wrapper } = await mountAt('/acme/projects/ERP')

      expect(section(wrapper).text()).toContain('Start your project, done')
    })

    it('is not shown when the read has none, or it is hidden', async () => {
      vi.spyOn(client, 'GET')
        .mockResolvedValueOnce(ok(project()))
        .mockResolvedValueOnce(ok(project({ get_started: { ...STEPS, hidden: true } })))

      expect(section((await mountAt('/acme/projects/ERP')).wrapper).exists()).toBe(false)
      document.body.innerHTML = ''
      expect(section((await mountAt('/acme/projects/ERP')).wrapper).exists()).toBe(false)
    })

    it('Hide hides it, focuses the heading, and says where to show it again', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      vi.spyOn(client, 'GET')
        .mockResolvedValueOnce(ok(project({ get_started: STEPS })))
        .mockResolvedValueOnce(ok(project({ get_started: { ...STEPS, hidden: true } })))
      const put = vi.spyOn(client, 'PUT').mockResolvedValue(noContent())
      const { wrapper } = await mountAt('/acme/projects/ERP')

      await section(wrapper)
        .findAll('button')
        .find((b) => b.text() === 'Hide checklist')!
        .trigger('click')
      await flushPromises()
      await vi.advanceTimersByTimeAsync(200)

      expect(put).toHaveBeenCalledWith('/api/projects/{key}/get-started/hidden', {
        params: { path: { key: 'ERP' } },
      })
      expect(section(wrapper).exists()).toBe(false)
      expect(document.activeElement).toBe(wrapper.get('h1').element)
      expect(wrapper.get('[aria-live=polite]').text()).toBe(
        'Get started hidden. Show it again from Settings.',
      )
      vi.useRealTimers()
    })

    it("doesn't say Loading while Hide's own reload runs, nor what was said before", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      let answer!: (value: unknown) => void
      vi.spyOn(client, 'GET')
        .mockResolvedValueOnce(ok(project({ get_started: STEPS })))
        .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)) as never)
      vi.spyOn(client, 'PUT').mockResolvedValue(noContent())
      const { wrapper } = await mountAt('/acme/projects/ERP')
      const region = () => wrapper.get('[aria-live=polite]').text()

      await section(wrapper)
        .findAll('button')
        .find((b) => b.text() === 'Hide checklist')!
        .trigger('click')
      await flushPromises()

      expect(region()).toBe('')
      answer(ok(project({ get_started: { ...STEPS, hidden: true } })))
      await flushPromises()
      await vi.advanceTimersByTimeAsync(200)
      expect(region()).toBe('Get started hidden. Show it again from Settings.')
      vi.useRealTimers()
    })

    it('says a failed Hide in an alert, the checklist kept', async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(ok(project({ get_started: STEPS })))
      vi.spyOn(client, 'PUT').mockResolvedValue(
        failed(503, { code: 'network_error', message: '', details: {} }),
      )
      const { wrapper } = await mountAt('/acme/projects/ERP')

      await section(wrapper)
        .findAll('button')
        .find((b) => b.text() === 'Hide checklist')!
        .trigger('click')
      await flushPromises()

      expect(wrapper.get('[role=alert]').text()).toContain(
        "Couldn't hide Get started. Try again in a moment.",
      )
      expect(section(wrapper).exists()).toBe(true)

      // Dismissed: said, and focus back on the button that failed (UI-FBK-13).
      vi.useFakeTimers({ shouldAdvanceTime: true })
      await wrapper.get('[role=alert] button').trigger('click')
      await flushPromises()
      await vi.advanceTimersByTimeAsync(200)
      expect(wrapper.find('[role=alert]').exists()).toBe(false)
      expect(document.activeElement?.textContent?.trim()).toBe('Hide checklist')
      expect(wrapper.get('[aria-live=polite]').text()).toBe('Alert dismissed')
      vi.useRealTimers()
    })
  })

  describe('the current phase (DL-449)', () => {
    const PHASE: components['schemas']['PhaseItem'] = {
      id: '0190f0a0-0000-7000-8000-0000000000f1',
      name: 'Build',
      description: null,
      start_date: '2026-12-01',
      end_date: '2027-01-31',
      baseline_start: null,
      baseline_end: null,
      status: 'active',
    }
    const section = (wrapper: VueWrapper) => wrapper.find('[aria-labelledby=current-phase-heading]')

    it('names the phase with its dates, and links to the Timeline', async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(
        ok(project({ allowed_actions: ['phase.view'], current_phase: PHASE })),
      )

      const { wrapper } = await mountAt('/acme/projects/ERP')

      expect(section(wrapper).text()).toContain('Build · Dec 1, 2026 – Jan 31, 2027')
      expect(section(wrapper).get('a').text()).toBe('View the Timeline')
      expect(section(wrapper).get('a').attributes('href')).toBe('/acme/projects/ERP/timeline')
      await expectNoA11yViolations(wrapper)
    })

    it.each([
      ['only a start', { end_date: null }, 'Build · From Dec 1, 2026 · View the Timeline'],
      ['only an end', { start_date: null }, 'Build · Until Jan 31, 2027 · View the Timeline'],
      ['no dates', { start_date: null, end_date: null }, 'Build · View the Timeline'],
    ])('says a phase with %s by what it has', async (_, dates, line) => {
      vi.spyOn(client, 'GET').mockResolvedValue(
        ok(project({ allowed_actions: ['phase.view'], current_phase: { ...PHASE, ...dates } })),
      )

      const { wrapper } = await mountAt('/acme/projects/ERP')

      expect(section(wrapper).get('p').text().replace(/\s+/g, ' ')).toBe(line)
    })

    it('says when no phase is in progress', async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(ok(project({ allowed_actions: ['phase.view'] })))

      const { wrapper } = await mountAt('/acme/projects/ERP')

      expect(section(wrapper).text()).toContain('No phase in progress')
    })

    it("isn't shown to who may not see the phases", async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(ok(project()))

      const { wrapper } = await mountAt('/acme/projects/ERP')

      expect(section(wrapper).exists()).toBe(false)
    })
  })

  describe('the headline numbers (Q11, DL-449)', () => {
    it('links each count to its filtered list, a zero shown as such', async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(
        ok(project({ home_numbers: { blocked_tasks: 1, pending_approvals: 0 } })),
      )

      const { wrapper } = await mountAt('/acme/projects/ERP')

      const tiles = wrapper
        .get('[aria-labelledby=numbers-heading]')
        .findAll('a')
        .map((a) => [a.text(), a.attributes('href')])
      expect(tiles).toEqual([
        ['1 blocked task', '/acme/projects/ERP/tasks/backlog?status=blocked'],
        ['0 pending approvals', '/acme/projects/ERP/requirements?approval=awaiting'],
      ])
      await expectNoA11yViolations(wrapper)
    })

    it("aren't shown without them (no content access)", async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(ok(project()))

      const { wrapper } = await mountAt('/acme/projects/ERP')

      expect(wrapper.find('[aria-labelledby=numbers-heading]').exists()).toBe(false)
    })
  })

  describe('the status menu (Q12f, DL-449)', () => {
    const menuButton = () =>
      document.querySelector<HTMLButtonElement>('button[aria-label="Change status of ERP rollout"]')
    async function choose(label: string) {
      menuButton()!.click()
      await flushPromises()
      ;[...document.querySelectorAll<HTMLElement>('[role=menuitem]')]
        .find((li) => li.textContent!.trim() === label)!
        .querySelector<HTMLElement>('[data-pc-section=itemcontent]')!
        .click()
      await flushPromises()
    }

    it('is only for those who may update the project', async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(ok(project()))

      await mountAt('/acme/projects/ERP')

      expect(menuButton()).toBeNull()
    })

    it('changes the status, the header showing it, and says so', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      const editable = project({ allowed_actions: ['project.update'] })
      vi.spyOn(client, 'GET').mockResolvedValue(ok(editable))
      const patch = vi
        .spyOn(client, 'PATCH')
        .mockResolvedValue(ok({ ...editable, status: 'on_hold' }))
      const { wrapper } = await mountAt('/acme/projects/ERP')

      await choose('On hold')
      await vi.advanceTimersByTimeAsync(200)

      expect(patch).toHaveBeenCalledWith('/api/projects/{key}', {
        params: { path: { key: 'ERP' } },
        body: { status: 'on_hold' },
      })
      expect(wrapper.get('header').text()).toContain('On hold')
      expect(wrapper.get('[aria-live=polite]').text()).toBe('Status: On hold')
      await expectNoA11yViolations(wrapper)
      vi.useRealTimers()
    })

    it('a 403 reloads the project, the menu gone, and the alert takes focus', async () => {
      const editable = project({ allowed_actions: ['project.update'] })
      vi.spyOn(client, 'GET')
        .mockResolvedValueOnce(ok(editable))
        .mockResolvedValueOnce(ok(project()))
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(403, { code: 'forbidden', message: '', details: {} }),
      )
      const { wrapper } = await mountAt('/acme/projects/ERP')

      await choose('On hold')

      expect(menuButton()).toBeNull()
      const alert = wrapper.get('[role=alert]')
      expect(alert.text()).toContain("You can't change this project's status.")
      expect(document.activeElement).toBe(alert.element)
    })

    it('dismissing a failed change returns focus to the menu', async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(
        ok(project({ allowed_actions: ['project.update'] })),
      )
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(503, { code: 'network_error', message: '', details: {} }),
      )
      const { wrapper } = await mountAt('/acme/projects/ERP')
      await choose('On hold')
      expect(wrapper.get('[role=alert]').text()).toContain("Couldn't change the status.")

      await wrapper.get('[role=alert] button').trigger('click')
      await flushPromises()

      expect(document.activeElement).toBe(menuButton())
    })
  })
})
