import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { components } from '@/api/schema'
import { client } from '@/api/client'
import { expectNoA11yViolations } from '@/test/a11y'
import { useCurrentOrgStore } from '@/stores/currentOrg'
import { useCurrentUserStore } from '@/stores/currentUser'
import type { Action } from '@/composables/allowedActions'
import { ACME, failed, me, noContent, ok } from '@/test/api'
import { project, projectItem } from '@/test/projects'
import { testRouter } from '@/test/router'

import MyWorkView from './MyWorkView.vue'

type Schemas = components['schemas']
type Section<T> = { available: boolean; items: T[]; total: number }
type Projects = Section<Schemas['MyProjectItem']>
type Approvals = Section<Schemas['ApprovalWorkItem']>
type Tasks = Section<Schemas['TaskWorkItem']>
type Extra = { tasks?: Tasks; reviews?: Tasks; summary?: Schemas['WorkSummary'] }
const none = <T>(): Section<T> => ({ available: true, items: [], total: 0 })
const UNAVAILABLE = { available: false, items: [], total: 0 }
const NO_DUE = { available: true, due_soon: 0, overdue: 0 }
type Org = Schemas['OrgWork']
/** An org's section: these open projects (DL-359). */
const orgWork = (projects: Projects, overrides: Partial<Org> = {}): Org => ({
  id: '0190f0a0-0000-7000-8000-0000000000a1',
  slug: 'acme',
  name: 'Acme Manufacturing',
  projects: projects.items,
  total: projects.total,
  listed_total: projects.total,
  ...overrides,
})
/** My work's answer; `projects` are one org's open projects, or the section unavailable. */
const work = (
  projects: Projects | Section<Org>,
  approvals: Approvals = none(),
  favorites: Projects = none(),
  { tasks = none(), reviews = none(), summary = NO_DUE }: Extra = {},
) => {
  const organizations: Section<Org> =
    'items' in projects && projects.items.length && 'slug' in projects.items[0]!
      ? (projects as Section<Org>)
      : !projects.available
        ? UNAVAILABLE
        : projects.total
          ? { available: true, items: [orgWork(projects as Projects)], total: 1 }
          : none()
  // Typed as the API's answer, so a field it gains fails here until the fixture has it (TD-136).
  return ok({
    sections: { favorites, organizations, approvals, tasks, reviews },
    summary,
  } satisfies Schemas['MyWork'])
}
const NETWORK = failed(503, { code: 'network_error', message: '', details: {} })

const approval = (overrides: Partial<Schemas['ApprovalWorkItem']> = {}) => ({
  request_id: '0190f0a0-0000-7000-8000-00000000a001',
  requested_at: '2026-10-05T12:00:00Z',
  requested_by_id: '0190f0a0-0000-7000-8000-00000000b001',
  requested_by_name: 'Ada Admin',
  note: null,
  entity_type: 'requirement' as const,
  entity_number: 7,
  title: 'Three-way match',
  revision_number: 2,
  project_key: 'ERP',
  project_name: 'ERP rollout',
  organization_slug: 'acme',
  ...overrides,
})
const ONE_PROJECT: Projects = { available: true, items: [projectItem('ERP')], total: 1 }

async function mountView() {
  const router = await testRouter('/')
  // In the shell, as the app mounts it: focus moves to `main h1`.
  const main = document.body.appendChild(document.createElement('main'))
  const wrapper = mount(MyWorkView, { global: { plugins: [router] }, attachTo: main })
  await flushPromises()
  return wrapper
}

const section = (wrapper: Awaited<ReturnType<typeof mountView>>, id: string) =>
  wrapper.get(`section[aria-labelledby="${id}-heading"]`)
/** A section's own polite region: the element after it, outside its busy region. */
const said = (wrapper: Awaited<ReturnType<typeof mountView>>, id: string) =>
  wrapper.get(`section[aria-labelledby="${id}-heading"] + p[data-said]`)
const tryAgain = (wrapper: Awaited<ReturnType<typeof mountView>>) =>
  wrapper.findAll('button').find((b) => b.text() === 'Try again')!

// The browser's day (DL-415): noon, so no zone moves it. Only `Date` is faked.
const TODAY = '2026-12-07'
beforeEach(() => {
  setActivePinia(createPinia())
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 7, 12))
})

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('MyWorkView', () => {
  it('clears the selected project when it opens', async () => {
    vi.spyOn(client, 'GET').mockResolvedValue(work(ONE_PROJECT))
    const nav = useCurrentOrgStore()
    nav.select(project())

    await mountView()

    expect(nav.project).toBeNull()
  })

  it('lists the projects the user can open, linked to each, with its count announced', async () => {
    const get = vi.spyOn(client, 'GET').mockResolvedValue(
      work({
        available: true,
        items: [
          projectItem('ERP', { name: 'ERP rollout' }),
          projectItem('PORTAL', { status: 'on_hold' }),
        ],
        total: 2,
      }),
    )

    const wrapper = await mountView()

    expect(get).toHaveBeenCalledWith('/api/me/work', { params: { query: { today: TODAY } } })
    expect(wrapper.get('h1').text()).toBe('My work')
    const projects = section(wrapper, 'projects')
    expect(projects.get('h2').text()).toBe('Projects')
    expect(projects.findAll('li a').map((a) => [a.text(), a.attributes('href')])).toEqual([
      ['ERP rollout', '/acme/projects/ERP'],
      ['PORTAL project', '/acme/projects/PORTAL'],
    ])
    expect(projects.findAll('li')[1]!.text()).toContain('On hold')
    expect(wrapper.get('p[data-announcement]').text()).toBe(
      '2 projects, 0 approvals waiting for you, 0 tasks assigned to you, 0 tasks waiting for your review',
    )
    expect(projects.attributes('aria-busy')).toBe('false')
    await expectNoA11yViolations(wrapper)
  })

  it("shows each project's key, the user's access, and its status, in compact rows (DL-153, DL-334)", async () => {
    vi.spyOn(client, 'GET').mockResolvedValue(
      work(
        {
          available: true,
          items: [
            projectItem('ERP', { my_access: 'viewer' }),
            projectItem('PORTAL', { my_access: 'inherited_admin', status: 'on_hold' }),
          ],
          total: 2,
        },
        none(),
        {
          available: true,
          items: [projectItem('ERP', { organization_name: 'Bolt Foods' })],
          total: 1,
        },
      ),
    )

    const wrapper = await mountView()

    const rows = section(wrapper, 'projects').findAll('li')
    // Each row: the star's place, the key, the name, the access, then the status at the end.
    expect(rows.map((li) => li.findAll(':scope > *').map((part) => part.text()))).toEqual([
      ['', 'ERP', 'ERP project', 'Your access: Viewer', 'Active'],
      ['', 'PORTAL', 'PORTAL project', 'Your access: Admin (inherited)', 'On hold'],
    ])
    expect(rows[0]!.findAll(':scope > *').at(-1)!.classes()).toContain('ml-auto')
    // One bordered list; the org only in Favorites, the one cross-org list (DL-332).
    expect(section(wrapper, 'projects').findAll('ul')).toHaveLength(1)
    expect(section(wrapper, 'favorites').get('li').text()).toContain('Organization: Bolt Foods')
    expect(rows[0]!.text()).not.toContain('Organization')
  })

  // R0f.6. The link covers its row and the star lies above it: jsdom draws neither, so the click is
  // `e2e/shell.spec.ts`'s. Bugs: a row that isn't `relative`, so its link covers the whole list; one
  // that isn't `isolate`, so its star shows over the sticky header.
  it('each row is one link and one star', async () => {
    const starrable = { allowed_actions: ['project.favorite' as const] }
    vi.spyOn(client, 'GET').mockResolvedValue(
      work({
        available: true,
        items: [projectItem('ERP', starrable), projectItem('PORTAL', starrable)],
        total: 2,
      }),
    )

    const wrapper = await mountView()

    const rows = section(wrapper, 'projects').findAll('li')
    expect(
      rows.map((li) => li.findAll('a, button').map((c) => c.attributes('aria-label') ?? c.text())),
    ).toEqual([
      ['Favorite ERP project', 'ERP project'],
      ['Favorite PORTAL project', 'PORTAL project'],
    ])
    expect(rows[0]!.classes()).toEqual(expect.arrayContaining(['relative', 'isolate']))
    expect(rows[0]!.get('a').classes()).toEqual(
      expect.arrayContaining(['after:absolute', 'after:inset-0']),
    )
    expect(rows[0]!.get('button').classes()).toEqual(
      expect.arrayContaining(['relative', 'z-(--z-header)']),
    )
    await expectNoA11yViolations(wrapper)
  })

  it('lists the approvals waiting for the user, each opening its requirement (DL-236)', async () => {
    vi.spyOn(client, 'GET').mockResolvedValue(
      work(ONE_PROJECT, {
        available: true,
        items: [
          approval({ note: 'Before Friday, please' }),
          approval({ request_id: 'x2', entity_number: 8, title: 'Credit notes', note: null }),
        ],
        total: 2,
      }),
    )

    const wrapper = await mountView()

    const approvals = section(wrapper, 'approvals')
    expect(approvals.get('h2').text()).toBe('Approvals waiting for you')
    expect(approvals.findAll('li a').map((a) => [a.text(), a.attributes('href')])).toEqual([
      ['Three-way match', '/acme/projects/ERP/requirements/7'],
      ['Credit notes', '/acme/projects/ERP/requirements/8'],
    ])
    const first = approvals.findAll('li')[0]!
    expect(first.findAll('span').map((s) => s.text())).toEqual([
      'ERP-RQ-7',
      'Revision 2',
      'Project: ERP rollout',
      'Project:',
    ])
    expect(first.findAll('p').map((p) => p.text())).toEqual([
      'Requested by Ada Admin on Oct 5, 2026',
      'Note: Before Friday, please',
    ])
    expect(approvals.findAll('li')[1]!.text()).not.toContain('Note:')
    await expectNoA11yViolations(wrapper)
  })

  it('still lists the other sections when one is unavailable, with its own error (TD-40)', async () => {
    vi.spyOn(client, 'GET').mockResolvedValue(work(ONE_PROJECT, UNAVAILABLE))

    const wrapper = await mountView()

    expect(
      section(wrapper, 'projects')
        .findAll('li a')
        .map((a) => a.text()),
    ).toEqual(['ERP project'])
    expect(section(wrapper, 'approvals').text()).toContain("Couldn't load your approvals")
    expect(wrapper.findAll('button').filter((b) => b.text() === 'Try again')).toHaveLength(1)
  })

  it.each([
    [
      'both counts',
      work(ONE_PROJECT, { available: true, items: [approval()], total: 1 }),
      '1 project, 1 approval waiting for you, 0 tasks assigned to you, 0 tasks waiting for your review',
    ],
    [
      'the approvals when the projects are unavailable',
      work(UNAVAILABLE, {
        available: true,
        items: [approval(), approval({ request_id: 'x2' })],
        total: 2,
      }),
      '2 approvals waiting for you, 0 tasks assigned to you, 0 tasks waiting for your review',
    ],
  ])('announces %s once loaded (UI-FBK-11)', async (_, answer, text) => {
    vi.spyOn(client, 'GET').mockResolvedValue(answer)

    const wrapper = await mountView()

    expect(wrapper.get('p[data-announcement]').text()).toBe(text)
  })

  it('is busy, saying so, while the page loads', async () => {
    vi.spyOn(client, 'GET').mockReturnValue(new Promise(() => {}) as never)

    const wrapper = await mountView()

    // The summary, Favorites, Projects, Approvals, Assigned to you, Waiting for your review.
    expect(wrapper.findAll('section[aria-busy]').map((s) => s.attributes('aria-busy'))).toEqual([
      'true',
      'true',
      'true',
      'true',
      'true',
      'true',
    ])
    expect(wrapper.get('p[data-announcement]').text()).toBe('Loading your work…')
  })

  it.each([
    ['projects', 'No projects yet'],
    ['approvals', 'Nothing to decide'],
  ])('has an empty state for %s', async (id, heading) => {
    vi.spyOn(client, 'GET').mockResolvedValue(work({ available: true, items: [], total: 0 }))

    const wrapper = await mountView()

    // One level below the section's own heading (UI-SHL-8).
    expect(section(wrapper, id).get('h3').text()).toBe(heading)
  })

  it.each([
    [
      'projects',
      work({ available: true, items: [projectItem('ERP')], total: 14 }),
      'Showing 1 of 14',
    ],
    [
      'approvals',
      work(ONE_PROJECT, { available: true, items: [approval()], total: 14 }),
      'Showing 1 of 14 approvals.',
    ],
  ])(
    'says how many %s it shows when there are more than the first items',
    async (id, answer, text) => {
      vi.spyOn(client, 'GET').mockResolvedValue(answer)

      const wrapper = await mountView()

      expect(section(wrapper, id).text()).toContain(text)
    },
  )

  it('shows one error state for the page when the request fails', async () => {
    vi.spyOn(client, 'GET').mockResolvedValue(NETWORK)

    const wrapper = await mountView()

    expect(wrapper.text()).toContain("Couldn't load your work")
    expect(wrapper.findAll('section h2')).toHaveLength(0)
    expect(wrapper.findAll('button').filter((b) => b.text() === 'Try again')).toHaveLength(1)
  })

  it.each([
    ['the request fails', NETWORK, "Couldn't load your work"],
    ['the projects are unavailable', work(UNAVAILABLE), "Couldn't load your projects"],
    [
      'the favorites are unavailable',
      work(ONE_PROJECT, none(), UNAVAILABLE),
      "Couldn't load your favorite projects",
    ],
  ])(
    'announces a failed Try again as a new alert, focus staying on Try again, when %s',
    async (_, answer, message) => {
      vi.spyOn(client, 'GET').mockResolvedValue(answer)
      const wrapper = await mountView()
      expect(wrapper.find('[role=alert]').exists()).toBe(false)

      await tryAgain(wrapper).trigger('click')
      await flushPromises()

      expect(wrapper.get('[role=alert]').text()).toContain(message)
      expect(document.activeElement?.textContent?.trim()).toBe('Try again')
    },
  )

  it.each([
    [
      'the request fails, then the approvals are unavailable',
      NETWORK,
      work(ONE_PROJECT, UNAVAILABLE),
      "Couldn't load your approvals",
    ],
    [
      'the approvals are unavailable, then the request fails',
      work(ONE_PROJECT, UNAVAILABLE),
      NETWORK,
      "Couldn't load your work",
    ],
  ])('announces a failed Try again as a new alert when %s', async (_, first, second, message) => {
    vi.spyOn(client, 'GET').mockResolvedValueOnce(first).mockResolvedValueOnce(second)
    const wrapper = await mountView()

    await tryAgain(wrapper).trigger('click')
    await flushPromises()

    expect(wrapper.get('[role=alert]').text()).toContain(message)
    expect(document.activeElement?.textContent?.trim()).toBe('Try again')
  })

  it('replaces the alert with a new one after a failed Try again (UI-FBK-2)', async () => {
    vi.spyOn(client, 'GET').mockResolvedValue(work(ONE_PROJECT, UNAVAILABLE))
    const wrapper = await mountView()
    const before = section(wrapper, 'approvals').get('h2 + *').element

    await tryAgain(wrapper).trigger('click')
    await flushPromises()

    const after = section(wrapper, 'approvals').get('[role=alert]')
    expect(after.element).not.toBe(before)
    expect(after.text()).toContain("Couldn't load your approvals")
  })

  it('keeps focus on the Try again pressed when two sections fail again (UI-FBK-15)', async () => {
    vi.spyOn(client, 'GET').mockResolvedValue(work(ONE_PROJECT, UNAVAILABLE, UNAVAILABLE))
    const wrapper = await mountView()

    await section(wrapper, 'favorites')
      .findAll('button')
      .find((b) => b.text() === 'Try again')!
      .trigger('click')
    await flushPromises()

    expect(wrapper.findAll('[role=alert]').map((a) => a.text())).toEqual([
      expect.stringContaining("Couldn't load your favorite projects"),
    ])
    expect(section(wrapper, 'favorites').element.contains(document.activeElement)).toBe(true)
  })

  it.each([
    ['the request fails', NETWORK],
    ['the approvals are unavailable', work(ONE_PROJECT, UNAVAILABLE)],
  ])('loads again from Try again, focusing the h1, when %s', async (_, answer) => {
    const get = vi
      .spyOn(client, 'GET')
      .mockResolvedValueOnce(answer)
      .mockResolvedValueOnce(work(ONE_PROJECT, { available: true, items: [approval()], total: 1 }))
    const wrapper = await mountView()

    await tryAgain(wrapper).trigger('click')
    await flushPromises()

    expect(get).toHaveBeenCalledTimes(2)
    expect(
      section(wrapper, 'approvals')
        .findAll('li a')
        .map((a) => a.text()),
    ).toEqual(['Three-way match'])
    expect(document.activeElement).toBe(wrapper.get('h1').element)
  })

  describe('favorite projects (DL-302, DL-305, DL-306)', () => {
    const STARRABLE = { allowed_actions: ['project.favorite' as const] }
    const erp = projectItem('ERP', { name: 'ERP rollout', is_favorite: true, ...STARRABLE })
    const portal = projectItem('PORTAL', { name: 'Customer portal', ...STARRABLE })
    const plain = projectItem('PLAIN', { name: 'Plain project' })
    const listOf = (...items: Schemas['MyProjectItem'][]) => ({
      available: true,
      items,
      total: items.length,
    })
    const star = (wrapper: Awaited<ReturnType<typeof mountView>>, list: string, name: string) =>
      section(wrapper, list).get(`button[aria-label="Favorite ${name}"]`)

    it('lists the favorites first, each starred, and stars only where the server allows it', async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(
        work(listOf(erp, portal, plain), none(), listOf(erp)),
      )

      const wrapper = await mountView()

      // After the summary tiles' own heading.
      expect(wrapper.findAll('h2').map((h) => h.text())[1]).toBe('Favorite projects')
      expect(star(wrapper, 'favorites', 'ERP rollout').attributes('aria-pressed')).toBe('true')
      expect(star(wrapper, 'projects', 'ERP rollout').attributes('aria-pressed')).toBe('true')
      expect(star(wrapper, 'projects', 'Customer portal').attributes('aria-pressed')).toBe('false')
      expect(
        section(wrapper, 'projects').find('button[aria-label="Favorite Plain project"]').exists(),
      ).toBe(false)
      await expectNoA11yViolations(wrapper)
    })

    it('says how to fill an empty favorites section', async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(work(listOf(portal)))

      const wrapper = await mountView()

      expect(section(wrapper, 'favorites').text()).toContain('No favorite projects')
      expect(section(wrapper, 'favorites').text()).toContain(
        'Star a project below to keep it here, at the top.',
      )
    })

    it('stars a project, says so, reloads, and keeps focus on its star', async () => {
      const get = vi
        .spyOn(client, 'GET')
        .mockResolvedValue(work(listOf(erp, portal), none(), listOf(erp)))
      const put = vi.spyOn(client, 'PUT').mockResolvedValue(noContent())
      const wrapper = await mountView()
      const starred = { ...portal, is_favorite: true }
      get.mockResolvedValue(work(listOf(erp, starred), none(), listOf(starred, erp)))

      ;(star(wrapper, 'projects', 'Customer portal').element as HTMLElement).focus()
      await star(wrapper, 'projects', 'Customer portal').trigger('click')
      await flushPromises()

      expect(put).toHaveBeenCalledWith('/api/projects/{key}/favorite', {
        params: { path: { key: 'PORTAL' } },
      })
      expect(wrapper.text()).toContain('Added Customer portal to your favorites.')
      expect(section(wrapper, 'favorites').findAll('li')).toHaveLength(2)
      // Said once: the reload after a star announces no count line (UI-TBL-3).
      expect(wrapper.get('p[data-announcement]').text()).toBe('')
    })

    it('unstars from the favorites, and focus goes to the star now in its place, or the h1', async () => {
      const get = vi
        .spyOn(client, 'GET')
        .mockResolvedValue(work(listOf(erp, portal), none(), listOf(erp)))
      const del = vi.spyOn(client, 'DELETE').mockResolvedValue(noContent())
      const wrapper = await mountView()
      get.mockResolvedValue(work(listOf({ ...erp, is_favorite: false }, portal)))

      await star(wrapper, 'favorites', 'ERP rollout').trigger('click')
      await flushPromises()

      expect(del).toHaveBeenCalledWith('/api/projects/{key}/favorite', {
        params: { path: { key: 'ERP' } },
      })
      expect(wrapper.text()).toContain('Removed ERP rollout from your favorites.')
      expect(document.activeElement).toBe(wrapper.get('h1').element)
    })

    it('says a failed change in an alert that takes focus, and its dismiss returns to the star', async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(work(listOf(erp, portal), none(), listOf(erp)))
      vi.spyOn(client, 'PUT').mockResolvedValue(
        failed(500, {
          code: 'internal_error',
          message: '',
          details: {},
          request_id: 'abc12345',
        }),
      )
      const wrapper = await mountView()

      await star(wrapper, 'projects', 'Customer portal').trigger('click')
      await flushPromises()

      const alert = wrapper.get('[role=alert]')
      expect(alert.text()).toContain('Reference: abc12345')
      expect(alert.text()).toContain(
        "Couldn't change the star on Customer portal. Something went wrong. Try again.",
      )
      expect(alert.element.contains(document.activeElement)).toBe(true)
      await alert.get('button').trigger('click')
      await flushPromises()
      expect(document.activeElement).toBe(star(wrapper, 'projects', 'Customer portal').element)
      await vi.waitFor(() => expect(wrapper.text()).toContain('Alert dismissed'))
    })

    it('moves focus to the star now in its place when an unstarred favorite leaves the list', async () => {
      const both = listOf(erp, { ...portal, is_favorite: true })
      const get = vi.spyOn(client, 'GET').mockResolvedValue(work(both, none(), both))
      vi.spyOn(client, 'DELETE').mockResolvedValue(noContent())
      const wrapper = await mountView()
      const left = { ...portal, is_favorite: true }
      get.mockResolvedValue(
        work(listOf({ ...erp, is_favorite: false }, left), none(), listOf(left)),
      )

      await star(wrapper, 'favorites', 'ERP rollout').trigger('click')
      await flushPromises()

      expect(document.activeElement).toBe(star(wrapper, 'favorites', 'Customer portal').element)
    })

    it('ignores a second press while the first is being sent', async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(work(listOf(erp, portal), none(), listOf(erp)))
      let answer: (value: unknown) => void = () => {}
      const put = vi
        .spyOn(client, 'PUT')
        .mockReturnValue(new Promise((resolve) => (answer = resolve)) as never)
      const wrapper = await mountView()

      await star(wrapper, 'projects', 'Customer portal').trigger('click')
      await star(wrapper, 'projects', 'Customer portal').trigger('click')
      answer(noContent())
      await flushPromises()

      expect(put).toHaveBeenCalledTimes(1)
    })

    it('says a refused change in its own words (a 403: archived or access lost)', async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(work(listOf(erp, portal), none(), listOf(erp)))
      vi.spyOn(client, 'PUT').mockResolvedValue(
        failed(403, { code: 'forbidden', message: '', details: {} }),
      )
      const wrapper = await mountView()

      await star(wrapper, 'projects', 'Customer portal').trigger('click')
      await flushPromises()

      expect(wrapper.get('[role=alert]').text()).toContain(
        "You don't have permission to change the star on Customer portal.",
      )
    })

    it('makes the page error the one live alert when the reload after a star fails', async () => {
      const get = vi
        .spyOn(client, 'GET')
        .mockResolvedValue(work(listOf(erp, portal), none(), listOf(erp)))
      vi.spyOn(client, 'PUT').mockResolvedValue(noContent())
      const wrapper = await mountView()
      get.mockResolvedValue(failed(500, { code: 'internal_error', message: '', details: {} }))

      await star(wrapper, 'projects', 'Customer portal').trigger('click')
      await flushPromises()

      expect(wrapper.get('[role=alert]').text()).toContain("Couldn't load your work")
      expect(document.activeElement).toBe(tryAgain(wrapper).element)
    })

    it("leaves a section's first error quiet after a star, so the star keeps focus (UI-FBK-15)", async () => {
      const get = vi
        .spyOn(client, 'GET')
        .mockResolvedValue(work(listOf(erp, portal), none(), listOf(erp)))
      vi.spyOn(client, 'PUT').mockResolvedValue(noContent())
      const wrapper = await mountView()
      get.mockResolvedValue(work(listOf(erp, portal), UNAVAILABLE, listOf(erp)))

      await star(wrapper, 'projects', 'Customer portal').trigger('click')
      await flushPromises()

      expect(wrapper.find('[role=alert]').exists()).toBe(false)
      expect(document.activeElement).toBe(star(wrapper, 'projects', 'Customer portal').element)
    })

    it('stays pending through the reload: no star change is sent until it ends', async () => {
      const get = vi
        .spyOn(client, 'GET')
        .mockResolvedValue(work(listOf(erp, portal), none(), listOf(erp)))
      const put = vi.spyOn(client, 'PUT').mockResolvedValue(noContent())
      const del = vi.spyOn(client, 'DELETE').mockResolvedValue(noContent())
      const wrapper = await mountView()
      let reloaded: (value: unknown) => void = () => {}
      get.mockReturnValue(new Promise((resolve) => (reloaded = resolve)) as never)

      await star(wrapper, 'projects', 'Customer portal').trigger('click')
      await flushPromises()
      await star(wrapper, 'projects', 'Customer portal').trigger('click')
      await star(wrapper, 'projects', 'ERP rollout').trigger('click')
      reloaded(work(listOf(erp, portal), none(), listOf(erp)))
      await flushPromises()

      expect([put.mock.calls.length, del.mock.calls.length]).toEqual([1, 0])
    })
  })

  describe('organizations (DL-329, DL-330, DL-349, DL-359)', () => {
    const list = (...items: Schemas['MyProjectItem'][]) => ({
      available: true,
      items,
      total: items.length,
    })
    const orgs = (...items: Org[]) => ({ available: true, items, total: items.length })
    const BOLT = { id: '0190f0a0-0000-7000-8000-0000000000b2', slug: 'bolt', name: 'Bolt Foods' }

    it('gives each org its own section, headed by its name with how many of its projects you can open', async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(
        work(
          orgs(
            orgWork(list(projectItem('ERP')), { total: 3, listed_total: 4 }),
            orgWork(list(projectItem('FIN', { organization_slug: 'bolt' })), BOLT),
          ),
        ),
      )

      const wrapper = await mountView()

      expect(section(wrapper, 'org-acme').get('h2').text()).toBe('Acme Manufacturing')
      // Its open projects: neither the one shown nor its list's four.
      expect(section(wrapper, 'org-acme').get('h2 + span').text()).toBe('3 projects')
      expect(section(wrapper, 'org-bolt').get('h2').text()).toBe('Bolt Foods')
      expect(section(wrapper, 'org-bolt').text()).toContain('1 project')
      expect(wrapper.find('section[aria-labelledby="projects-heading"]').exists()).toBe(false)
      // Every open project of every org.
      expect(wrapper.get('p[data-announcement]').text()).toBe(
        '4 projects, 0 approvals waiting for you, 0 tasks assigned to you, 0 tasks waiting for your review',
      )
      await expectNoA11yViolations(wrapper)
    })

    const twoOrgs = () =>
      work(
        orgs(
          orgWork(list(projectItem('ERP'))),
          orgWork(list(projectItem('FIN', { organization_slug: 'bolt' })), BOLT),
        ),
      )
    const asMember = (acmeActions: Action[]) => {
      useCurrentUserStore().me = me({
        orgs: [
          { ...ACME, allowed_actions: acmeActions },
          { ...ACME, ...BOLT, allowed_actions: [] },
        ],
      })
    }

    it("links the org's name to its overview for its admins", async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(twoOrgs())
      asMember(['org_member.manage'])

      const wrapper = await mountView()

      const link = section(wrapper, 'org-acme').get('h2 a')
      expect(link.text()).toBe('Acme Manufacturing')
      expect(link.attributes('href')).toBe('/acme/overview')
      expect(section(wrapper, 'org-bolt').find('h2 a').exists()).toBe(false)
      await expectNoA11yViolations(wrapper)
    })

    it("shows the org's name as text for others", async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(twoOrgs())
      asMember([])

      const wrapper = await mountView()

      expect(section(wrapper, 'org-acme').find('h2 a').exists()).toBe(false)
      expect(section(wrapper, 'org-acme').get('h2').text()).toBe('Acme Manufacturing')
    })

    it("links to the org's list, counted as that list counts (all but the archived)", async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(
        work(orgs(orgWork(list(projectItem('ERP')), { total: 12, listed_total: 14 }))),
      )

      const wrapper = await mountView()

      const all = section(wrapper, 'projects').get('a[href="/acme/projects"]')
      expect(all.text()).toBe('All 14 projects')
      expect(section(wrapper, 'projects').text()).toContain('Showing 1 of 12 projects')
    })

    it('has no hidden projects toggle', async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(
        work(orgs(orgWork(list(projectItem('ERP')), { total: 12, listed_total: 14 }))),
      )

      const wrapper = await mountView()

      const projects = section(wrapper, 'projects')
      expect(projects.findAll('li')).toHaveLength(1)
      expect(projects.findAll('button').filter((b) => b.text().includes('hidden'))).toHaveLength(0)
    })

    it("shows 'Showing 5 of 10 projects' beside 'All 10 projects'", async () => {
      const five = ['A', 'B', 'C', 'D', 'E'].map((key) => projectItem(key))
      vi.spyOn(client, 'GET').mockResolvedValue(
        work(orgs(orgWork(list(...five), { total: 10, listed_total: 10 }))),
      )

      const wrapper = await mountView()

      const line = section(wrapper, 'projects').get(
        'div.flex-wrap.items-baseline.gap-x-3:last-child',
      )
      expect(line.get('p').text()).toBe('Showing 5 of 10 projects')
      expect(line.get('a').text()).toBe('All 10 projects')
    })

    it('shows the key as a badge before the name', async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(work(list(projectItem('ERP'))))

      const wrapper = await mountView()

      const row = section(wrapper, 'projects').get('li')
      const badge = row.get('.font-mono')
      expect(badge.text()).toBe('ERP')
      expect(badge.classes()).toContain('text-tone-neutral-fg')
      expect(badge.find('svg').exists()).toBe(false)
      const name = row.get('a')
      expect(name.classes()).toEqual(expect.arrayContaining(['text-base', 'font-semibold']))
      expect(
        badge.element.compareDocumentPosition(name.element) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
    })

    it('says No open projects for an org with none open, its list still linked', async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(work(orgs(orgWork(list(), { listed_total: 1 }))))

      const wrapper = await mountView()

      const projects = section(wrapper, 'projects')
      expect(projects.text()).toContain('0 projects')
      expect(projects.get('p.text-text-muted').text()).toBe('No open projects')
      expect(projects.findAll('li')).toHaveLength(0)
      // Its list shows the others, so the link stays: only none listed takes it away.
      expect(projects.get('a[href="/acme/projects"]').text()).toBe('All 1 project')
    })

    it("has no All link when the org's list would show nothing: every project there is archived", async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(work(orgs(orgWork(list(), { listed_total: 0 }))))

      const wrapper = await mountView()

      expect(section(wrapper, 'projects').text()).toContain('No open projects')
      expect(section(wrapper, 'projects').find('a[href="/acme/projects"]').exists()).toBe(false)
    })

    it("keeps focus on a star pressed in a second org's list after the reload", async () => {
      const fin = projectItem('FIN', {
        name: 'Finance',
        organization_slug: 'bolt',
        allowed_actions: ['project.favorite'],
      })
      const answer = (favorite: boolean) =>
        work(
          orgs(
            orgWork(list(projectItem('ERP'))),
            orgWork(list({ ...fin, is_favorite: favorite }), BOLT),
          ),
        )
      const get = vi.spyOn(client, 'GET').mockResolvedValue(answer(false))
      vi.spyOn(client, 'PUT').mockResolvedValue(noContent())
      const wrapper = await mountView()
      get.mockResolvedValue(answer(true))
      const star = () => section(wrapper, 'org-bolt').get('button[aria-label="Favorite Finance"]')

      ;(star().element as HTMLElement).focus()
      await star().trigger('click')
      await flushPromises()

      expect(star().attributes('aria-pressed')).toBe('true')
      expect(document.activeElement).toBe(star().element)
    })
  })

  describe('summary tiles, tasks, and "Show all" (DL-349, DL-415, TD-37)', () => {
    const task = (number: number, overrides: Partial<Schemas['TaskWorkItem']> = {}) => ({
      id: `0190f0a0-0000-7000-8000-00000000c${String(number).padStart(3, '0')}`,
      number,
      title: `Task ${number}`,
      type: 'feature' as const,
      status: 'todo' as const,
      priority: 'medium' as const,
      due_date: null,
      assignee_name: 'Mia Member',
      assignee_is_active: true,
      project_key: 'ERP',
      project_name: 'ERP rollout',
      organization_slug: 'acme',
      ...overrides,
    })
    const tasks = (items: Schemas['TaskWorkItem'][], total = items.length): Tasks => ({
      available: true,
      items,
      total,
    })
    // Each element's own words, spaced as read: `text()` runs siblings together.
    const words = (elements: Element[]) =>
      elements.map((e) => e.textContent!.replace(/\s+/g, ' ').trim()).join(' ')
    const tiles = (wrapper: Awaited<ReturnType<typeof mountView>>) =>
      section(wrapper, 'summary')
        .findAll('li a')
        .map((a) => [a.element.textContent!.replace(/\s+/g, ' ').trim(), a.attributes('href')])
    // A task row: the link, ID, and project, then each badge and the due date.
    const row = (li: Element) =>
      words([...li.querySelectorAll(':scope > :not(:last-child), :scope > :last-child > *')])

    it('opens with a tile per count, each in full words, a zero shown as such', async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(
        work(ONE_PROJECT, { available: true, items: [approval()], total: 1 }, none(), {
          tasks: tasks([task(1)], 3),
          reviews: none(),
          summary: { available: true, due_soon: 2, overdue: 1 },
        }),
      )

      const wrapper = await mountView()

      expect(tiles(wrapper)).toEqual([
        ['Approval waiting, 1', '#approvals-heading'],
        ['Tasks assigned to you, 3', '#tasks-heading'],
        ['Tasks waiting for your review, 0', '#reviews-heading'],
        ['Overdue or due this week, 2, 1 overdue', '#tasks-heading'],
      ])
      await expectNoA11yViolations(wrapper)
    })

    it('names each tile, then its count', async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(work(ONE_PROJECT))

      const wrapper = await mountView()

      const link = section(wrapper, 'summary').findAll('li a')[3]!
      const [text, , count] = [...link.element.children].map((c) => c.textContent)
      expect(link.text().startsWith('Overdue or due this week')).toBe(true)
      expect(text).toBe('Overdue or due this week')
      expect(count).toMatch(/^\d+$/)
    })

    it("says which counts it couldn't load, leaving the others", async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(
        work(ONE_PROJECT, { available: true, items: [approval(), approval()], total: 2 }, none(), {
          tasks: UNAVAILABLE,
          summary: { available: false, due_soon: 0, overdue: 0 },
        }),
      )

      const wrapper = await mountView()

      expect(tiles(wrapper).map(([text]) => text)).toEqual([
        'Approvals waiting, 2',
        "Couldn't load your tasks",
        'Tasks waiting for your review, 0',
      ])
      const due = section(wrapper, 'summary').findAll('li')[3]!
      expect(due.get('strong').text()).toBe("Couldn't load your due dates")
      expect(due.get('button').text()).toBe('Try again')
      await expectNoA11yViolations(wrapper)
    })

    it("keeps focus on the due counts' Try again, announced, when it fails again (UI-FBK-15)", async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(
        work(ONE_PROJECT, none(), none(), {
          summary: { available: false, due_soon: 0, overdue: 0 },
        }),
      )
      const wrapper = await mountView()

      await section(wrapper, 'summary').get('li:last-child button').trigger('click')
      await flushPromises()

      const due = section(wrapper, 'summary').get('li:last-child')
      expect(due.find('[role=alert]').exists()).toBe(true)
      expect(document.activeElement).toBe(due.get('button').element)
    })

    it('tries the due counts again from their own tile: they have no section', async () => {
      const get = vi
        .spyOn(client, 'GET')
        .mockResolvedValueOnce(
          work(ONE_PROJECT, none(), none(), {
            summary: { available: false, due_soon: 0, overdue: 0 },
          }),
        )
        .mockResolvedValue(
          work(ONE_PROJECT, none(), none(), {
            summary: { available: true, due_soon: 4, overdue: 0 },
          }),
        )
      const wrapper = await mountView()

      await section(wrapper, 'summary').get('li:last-child button').trigger('click')
      await flushPromises()

      expect(get).toHaveBeenCalledTimes(2)
      expect(tiles(wrapper)[3]).toEqual(['Overdue or due this week, 4', '#tasks-heading'])
    })

    it("moves focus to a tile's section", async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(work(ONE_PROJECT))
      const wrapper = await mountView()

      await section(wrapper, 'summary').findAll('a')[2]!.trigger('click')

      expect(document.activeElement).toBe(section(wrapper, 'reviews').get('h2').element)
    })

    it('lists the tasks assigned to the user and those waiting for their review, each opening the task', async () => {
      vi.spyOn(client, 'GET').mockResolvedValue(
        work(ONE_PROJECT, none(), none(), {
          tasks: tasks([
            task(5, { title: 'Sign-in throttling', status: 'in_progress', priority: 'critical' }),
            task(6, { priority: 'high', due_date: '2026-12-06' }),
            task(7, { priority: 'low', due_date: TODAY }),
          ]),
          reviews: tasks([
            task(9, {
              status: 'in_review',
              project_key: 'PORTAL',
              assignee_name: 'Ada Lovelace',
              assignee_is_active: false,
            }),
            task(10, { status: 'in_review', assignee_name: null, assignee_is_active: null }),
            task(11, { status: 'in_review', assignee_name: 'Bo Ray' }),
          ]),
        }),
      )

      const wrapper = await mountView()

      const assigned = section(wrapper, 'tasks')
      expect(assigned.get('h2').text()).toBe('Assigned to you')
      expect(assigned.findAll('li a').map((a) => [a.text(), a.attributes('href')])).toEqual([
        ['Sign-in throttling', '/acme/projects/ERP/tasks/5'],
        ['Task 6', '/acme/projects/ERP/tasks/6'],
        ['Task 7', '/acme/projects/ERP/tasks/7'],
      ])
      const rows = assigned.findAll('li').map((li) => row(li.element))
      expect(rows[0]).toBe(
        'Sign-in throttling ERP-TA-5 Project: ERP rollout Priority: Critical Status: In progress',
      )
      // Due yesterday is overdue; due today isn't yet.
      expect(rows[1]).toBe(
        'Task 6 ERP-TA-6 Project: ERP rollout Due Dec 6, 2026 Overdue Priority: High Status: To do',
      )
      expect(rows[2]).toBe(
        'Task 7 ERP-TA-7 Project: ERP rollout Due Dec 7, 2026 Priority: Low Status: To do',
      )
      const reviews = section(wrapper, 'reviews')
      expect(reviews.get('h2').text()).toBe('Waiting for your review')
      expect(reviews.findAll('li a').map((a) => a.attributes('href'))).toEqual([
        '/acme/projects/PORTAL/tasks/9',
        '/acme/projects/ERP/tasks/10',
        '/acme/projects/ERP/tasks/11',
      ])
      // Whose work it is, on review rows only (DL-448); Assigned to you is the caller's own.
      expect(reviews.findAll('li').map((li) => row(li.element))).toEqual([
        // A deactivated assignee has the badge (UI-FBK-6); an active one doesn't.
        'Task 9 PORTAL-TA-9 Project: ERP rollout Assignee: Ada Lovelace Deactivated Priority: Medium Status: In review',
        'Task 10 ERP-TA-10 Project: ERP rollout Unassigned Priority: Medium Status: In review',
        'Task 11 ERP-TA-11 Project: ERP rollout Assignee: Bo Ray Priority: Medium Status: In review',
      ])
      expect(wrapper.get('p[data-announcement]').text()).toBe(
        '1 project, 0 approvals waiting for you, 3 tasks assigned to you, 3 tasks waiting for your review',
      )
      await expectNoA11yViolations(wrapper)
    })

    it.each([
      ['tasks', 'No tasks assigned to you'],
      ['reviews', 'Nothing to review'],
    ])('has an empty state for %s', async (id, heading) => {
      vi.spyOn(client, 'GET').mockResolvedValue(work(ONE_PROJECT))

      const wrapper = await mountView()

      expect(section(wrapper, id).get('h3').text()).toBe(heading)
    })

    it('shows every task in place on "Show all", focus on the first one new to the list', async () => {
      const first = Array.from({ length: 10 }, (_, i) => task(i + 1))
      const get = vi
        .spyOn(client, 'GET')
        .mockImplementation(((path: string) =>
          Promise.resolve(
            path === '/api/me/work/tasks'
              ? ok({ items: [...first, task(11), task(12)], total: 12, limit: 200, offset: 0 })
              : work(ONE_PROJECT, none(), none(), { tasks: tasks(first, 12) }),
          )) as never)
      const wrapper = await mountView()
      const assigned = section(wrapper, 'tasks')
      expect(assigned.text()).toContain('Showing 10 of 12 tasks.')

      await assigned.get('button[data-more]').trigger('click')
      await flushPromises()

      expect(get).toHaveBeenCalledWith('/api/me/work/tasks', {
        params: { query: { limit: 200, offset: 0 } },
      })
      expect(assigned.findAll('li a').map((a) => a.text())).toHaveLength(12)
      expect(assigned.find('button[data-more]').exists()).toBe(false)
      expect(assigned.text()).not.toContain('Showing')
      expect(document.activeElement?.textContent).toBe('Task 11')
      // Said outside the section's busy region (UI-TBL-9).
      expect(assigned.find('[data-said]').exists()).toBe(false)
      await vi.waitFor(() => expect(said(wrapper, 'tasks').text()).toBe('Showing all 12 tasks.'))
    })

    it('puts focus on the last row when the list has shrunk since the page loaded', async () => {
      const first = Array.from({ length: 10 }, (_, i) => task(i + 1))
      vi.spyOn(client, 'GET').mockImplementation(((path: string) =>
        Promise.resolve(
          path === '/api/me/work/tasks'
            ? ok({ items: first.slice(0, 9), total: 9, limit: 200, offset: 0 })
            : work(ONE_PROJECT, none(), none(), { tasks: tasks(first, 11) }),
        )) as never)
      const wrapper = await mountView()
      const assigned = section(wrapper, 'tasks')

      await assigned.get('button[data-more]').trigger('click')
      await flushPromises()

      expect(assigned.find('button[data-more]').exists()).toBe(false)
      expect(document.activeElement?.textContent).toBe('Task 9')
      await vi.waitFor(() => expect(said(wrapper, 'tasks').text()).toBe('Showing all 9 tasks.'))
    })

    it('loads past the 200 a page holds with "Show more", from where it stopped', async () => {
      const page = (offset: number, count: number) =>
        Array.from({ length: count }, (_, i) =>
          approval({ request_id: `r${offset + i}`, title: `Approval ${offset + i}` }),
        )
      const get = vi.spyOn(client, 'GET').mockImplementation(((
        path: string,
        init?: { params: { query: { offset: number } } },
      ) =>
        Promise.resolve(
          path === '/api/me/work/approvals'
            ? ok({
                items: page(init!.params.query.offset, init!.params.query.offset ? 1 : 200),
                total: 201,
                limit: 200,
                offset: init!.params.query.offset,
              })
            : work(ONE_PROJECT, { available: true, items: page(0, 10), total: 201 }),
        )) as never)
      const wrapper = await mountView()
      const approvals = section(wrapper, 'approvals')

      await approvals.get('button[data-more]').trigger('click')
      await flushPromises()
      expect(approvals.text()).toContain('Showing 200 of 201 approvals.')
      await vi.waitFor(() =>
        expect(said(wrapper, 'approvals').text()).toBe('Showing 200 of 201 approvals.'),
      )
      expect(approvals.get('button[data-more]').text()).toBe('Show more approvals')
      await approvals.get('button[data-more]').trigger('click')
      await flushPromises()

      expect(get).toHaveBeenLastCalledWith('/api/me/work/approvals', {
        params: { query: { limit: 200, offset: 200 } },
      })
      expect(approvals.findAll('li')).toHaveLength(201)
      expect(document.activeElement?.textContent?.trim()).toBe('Approval 200')
    })

    it('keeps a section shown in full through the reload after a star', async () => {
      const first = Array.from({ length: 10 }, (_, i) => task(i + 1))
      const portal = projectItem('PORTAL', { allowed_actions: ['project.favorite'] })
      vi.spyOn(client, 'GET').mockImplementation(((path: string) =>
        Promise.resolve(
          path === '/api/me/work/tasks'
            ? ok({ items: [...first, task(11)], total: 11, limit: 200, offset: 0 })
            : work({ available: true, items: [portal], total: 1 }, none(), none(), {
                tasks: tasks(first, 11),
              }),
        )) as never)
      vi.spyOn(client, 'PUT').mockResolvedValue(noContent())
      const wrapper = await mountView()
      await section(wrapper, 'tasks').get('button[data-more]').trigger('click')
      await flushPromises()

      await section(wrapper, 'projects').get('button[aria-label^="Favorite"]').trigger('click')
      await flushPromises()

      expect(section(wrapper, 'tasks').findAll('li')).toHaveLength(11)
    })

    it('says when "Show all" fails, and dismissing it returns focus to the button', async () => {
      vi.spyOn(client, 'GET').mockImplementation(((path: string) =>
        Promise.resolve(
          path === '/api/me/work/reviews'
            ? NETWORK
            : work(ONE_PROJECT, none(), none(), { reviews: tasks([task(1)], 4) }),
        )) as never)
      const wrapper = await mountView()
      const reviews = section(wrapper, 'reviews')

      await reviews.get('button[data-more]').trigger('click')
      await flushPromises()

      const alert = reviews.get('[role=alert]')
      expect(alert.text()).toContain("Couldn't load your reviews.")
      expect(reviews.findAll('li')).toHaveLength(1)
      await alert.get('button').trigger('click')
      expect(reviews.find('[role=alert]').exists()).toBe(false)
      expect(document.activeElement).toBe(reviews.get('button[data-more]').element)
      expect(reviews.find('[data-said]').exists()).toBe(false)
      await vi.waitFor(() => expect(said(wrapper, 'reviews').text()).toBe('Alert dismissed'))
    })
  })
})
