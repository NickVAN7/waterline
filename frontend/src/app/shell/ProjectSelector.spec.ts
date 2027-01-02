import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { client } from '@/api/client'
import type { components } from '@/api/schema'
import { useCurrentOrgStore, type Project } from '@/stores/currentOrg'
import { useCurrentUserStore } from '@/stores/currentUser'
import { expectNoA11yViolations } from '@/test/a11y'
import { ACME, failed, me, ok } from '@/test/api'
import { stubDialog, stubResizeObserver } from '@/test/overlay'
import { projectItem } from '@/test/projects'
import { testRouter } from '@/test/router'
import { SEARCH_DELAY_MS } from '@/components/FilterBar.vue'
import { PATHS } from '@/components/Icon.vue'
import { ANNOUNCE_DELAY_MS } from '@/composables/useAnnouncer'

import ProjectSelector from './ProjectSelector.vue'

type Item = components['schemas']['MyProjectItem']

const item = (key: string, name: string): Item => projectItem(key, { id: `project-${key}`, name })

const page = (items: Item[], total = items.length) => ok({ items, total, limit: 50, offset: 0 })
// More projects than a page holds: the first page of a bigger org.
const many = (n: number) => Array.from({ length: n }, (_, i) => item(`P${i}`, `Project ${i}`))

async function openSelector(
  answer = page([item('ERP', 'ERP rollout'), item('PORTAL', 'Portal')]),
  allowed: components['schemas']['Action'][] = [],
  favorites = page([]),
) {
  // The favorites load asks `favorite: true`; any other request gets `answer`.
  const get = vi
    .spyOn(client, 'GET')
    .mockImplementation(((_: string, init: { params: { query: { favorite?: boolean } } }) =>
      Promise.resolve(init.params.query.favorite ? favorites : answer)) as never)
  useCurrentUserStore().me = me({ orgs: [{ ...ACME, allowed_actions: allowed }] })
  const router = await testRouter('/')
  const wrapper = mount(ProjectSelector, {
    // Real transitions: the overlay's show and hide events fire from them.
    global: { plugins: [router, PrimeVue], stubs: { transition: false } },
    attachTo: document.body,
  })
  // The popover's portal mounts a tick later; a click before then skips its enter transition.
  await flushPromises()
  await wrapper.get('button').trigger('click')
  await flushPromises()
  return { wrapper, get }
}

const dialog = () => document.querySelector('[role=dialog]')!

beforeEach(() => {
  setActivePinia(createPinia())
  stubResizeObserver()
  stubDialog()
})

afterEach(() => {
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('ProjectSelector', () => {
  it("lists the current org's projects as links when opened, with All projects", async () => {
    const { wrapper, get } = await openSelector()

    expect(wrapper.get('button').text()).toContain('Choose a project')
    expect(get).toHaveBeenCalledWith('/api/orgs/{org_id}/projects', {
      params: { path: { org_id: ACME.id }, query: { limit: 50, sort: 'name' } },
    })
    const links = [...dialog().querySelectorAll('a')]
    expect(
      links.map((a) => [a.textContent?.replace(/\s+/g, ' ').trim(), a.getAttribute('href')]),
    ).toEqual([
      ['ERP rollout ERP', '/acme/projects/ERP'],
      ['Portal PORTAL', '/acme/projects/PORTAL'],
      ['All projects', '/acme/projects'],
    ])
    expect(dialog().textContent).not.toContain('New project')
    expect(document.activeElement?.closest('[role=dialog]')).toBe(dialog())
    await expectNoA11yViolations(document.body)
  })

  it("heads the list with the org's name, so it's clear whose projects they are (DL-137)", async () => {
    await openSelector()

    const heading = dialog().querySelector('p')!
    expect(heading.textContent).toBe(ACME.name)
    expect(
      heading.compareDocumentPosition(dialog().querySelector('ul')!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('shows the selected project on the button and marks it in the list', async () => {
    const { wrapper } = await openSelector()

    useCurrentOrgStore().select({
      id: 'project-ERP',
      key: 'ERP',
      name: 'ERP rollout',
      organization_id: ACME.id,
    } as Project)
    await flushPromises()

    expect(wrapper.get('button').text()).toContain('ERP rollout')
    const current = dialog().querySelector('a[aria-current=true]')
    expect(current?.getAttribute('href')).toBe('/acme/projects/ERP')
  })

  it('moves focus to the selected project once the list has loaded', async () => {
    useCurrentUserStore().me = me()
    useCurrentOrgStore().select({
      id: 'project-PORTAL',
      key: 'PORTAL',
      name: 'Portal',
      organization_id: ACME.id,
    } as Project)

    await openSelector()

    expect(document.activeElement?.getAttribute('href')).toBe('/acme/projects/PORTAL')
    expect(dialog().querySelector('ul')?.getAttribute('aria-busy')).toBe('false')
  })

  const tryAgain = () =>
    [...dialog().querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Try again')!

  it("offers Try again when the projects can't be loaded, with focus on it", async () => {
    await openSelector(failed(503, { code: 'network_error', message: '', details: {} }))

    expect(dialog().textContent).toContain("Couldn't load the projects.")
    expect(document.activeElement).toBe(tryAgain())
    expect(
      document.getElementById(tryAgain().getAttribute('aria-describedby')!)?.textContent,
    ).toContain("Couldn't load the projects.")
  })

  it('moves focus to the first project when Try again works, not to the page', async () => {
    const get = vi.spyOn(client, 'GET')
    await openSelector(failed(503, { code: 'network_error', message: '', details: {} }))
    get.mockResolvedValueOnce(page([item('ERP', 'ERP rollout')]))

    tryAgain().click()
    await flushPromises()

    expect(document.activeElement?.getAttribute('href')).toBe('/acme/projects/ERP')
  })

  it('announces a failed Try again as an alert, focus staying on Try again', async () => {
    const failure = failed(503, { code: 'network_error', message: '', details: {} })
    await openSelector(failure)
    expect(dialog().querySelector('[role=alert]')).toBeNull()

    tryAgain().click()
    await flushPromises()

    expect(dialog().querySelector('[role=alert]')?.textContent).toContain(
      "Couldn't load the projects.",
    )
    expect(document.activeElement).toBe(tryAgain())
  })

  it("drops a slow answer from the last org's open", async () => {
    let answerAcme: (value: unknown) => void = () => {}
    const { wrapper } = await openSelector(
      new Promise((resolve) => (answerAcme = resolve)) as never,
    )
    await wrapper.get('button').trigger('click')
    await flushPromises()
    useCurrentUserStore().me = me({ orgs: [ACME, { ...ACME, id: 'globex', slug: 'globex' }] })
    useCurrentOrgStore().enter('globex')
    vi.mocked(client.GET).mockResolvedValueOnce(page([item('INV', 'Inventory')]))

    await wrapper.get('button').trigger('click')
    await flushPromises()
    answerAcme(page([item('ERP', 'ERP rollout')]))
    await flushPromises()

    const names = [...dialog().querySelectorAll('li a')].map((a) =>
      a.textContent?.replace(/\s+/g, ' ').trim(),
    )
    expect(names).toEqual(['Inventory INV'])
  })

  it('says when more projects match than it shows, read with the filter (DL-422, TD-38)', async () => {
    await openSelector(page(many(50), 312))

    const more = dialog().querySelector('#popover-projects-more')!
    expect(more.textContent!.trim()).toBe('Showing 50 of 312. Filter to find the rest.')
    ;[...dialog().querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Filter projects')!
      .click()
    await flushPromises()
    expect(document.activeElement?.getAttribute('aria-describedby')).toBe('popover-projects-more')
    await expectNoA11yViolations(document.body)
  })

  it('searches the org on the server as the filter is typed, keeping the field when fewer match', async () => {
    const { get } = await openSelector(page(many(12)))
    ;[...dialog().querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Filter projects')!
      .click()
    await flushPromises()
    // The server's match, which the text alone wouldn't find: the list is what it answers.
    get.mockResolvedValue(page([item('PORTAL', 'Portal')]))
    vi.useFakeTimers()
    const filter = dialog().querySelector<HTMLInputElement>('input[type=search]')!
    filter.value = 'erp'
    filter.dispatchEvent(new Event('input'))
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS - 50)
    // Not on every keystroke.
    expect(get).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(100)
    vi.useRealTimers()
    await flushPromises()

    expect(get).toHaveBeenLastCalledWith('/api/orgs/{org_id}/projects', {
      params: { path: { org_id: ACME.id }, query: { limit: 50, sort: 'name', q: 'erp' } },
    })
    expect([...dialog().querySelectorAll('li a')].map((a) => a.getAttribute('href'))).toEqual([
      '/acme/projects/PORTAL',
    ])
    // Bug: the field gone with the results, and focus with it.
    expect(document.activeElement).toBe(dialog().querySelector('input[type=search]'))
  })

  it('announces a failed search at once, focus staying in the filter (UI-FBK-2)', async () => {
    const { get } = await openSelector(page(many(12)))
    ;[...dialog().querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Filter projects')!
      .click()
    await flushPromises()
    get.mockResolvedValue(failed(503, { code: 'network_error', message: '', details: {} }))
    vi.useFakeTimers()
    const filter = dialog().querySelector<HTMLInputElement>('input[type=search]')!
    filter.value = 'erp'
    filter.dispatchEvent(new Event('input'))
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS + 50)
    vi.useRealTimers()
    await flushPromises()

    const error = document.getElementById('project-selector-error')!
    expect(error.textContent!.trim()).toBe("Couldn't load the projects.")
    // The user's own search: an alert the first time (a load on open stays quiet until Try again).
    expect(error.getAttribute('role')).toBe('alert')
    expect(document.activeElement).toBe(filter)
    // Not "Trying…": Try again didn't start it.
    const retry = [...dialog().querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Try again'),
    )!
    expect(retry.getAttribute('aria-disabled')).not.toBe('true')
    // No count from the last good answer beside the error.
    expect(document.getElementById('popover-projects-more')).toBeNull()

    retry.focus()
    retry.click()
    await flushPromises()
    // A failed Try again keeps focus on it, filter open or not (UI-FBK-15).
    expect(document.activeElement).toBe(retry)
  })

  it('says no projects match a search that finds none', async () => {
    const { get } = await openSelector(page(many(12)))
    ;[...dialog().querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Filter projects')!
      .click()
    await flushPromises()
    get.mockResolvedValue(page([]))
    vi.useFakeTimers()
    const filter = dialog().querySelector<HTMLInputElement>('input[type=search]')!
    filter.value = 'zzz'
    filter.dispatchEvent(new Event('input'))
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS + 50)
    vi.useRealTimers()
    await flushPromises()

    expect(dialog().textContent).toContain('No projects match.')
  })

  // Types `term` into the filter and lets the search answer `answer`.
  async function searchFor(get: ReturnType<typeof vi.spyOn>, term: string, answer: unknown) {
    ;[...dialog().querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Filter projects')!
      .click()
    await flushPromises()
    get.mockResolvedValue(answer as never)
    vi.useFakeTimers()
    const filter = dialog().querySelector<HTMLInputElement>('input[type=search]')!
    filter.value = term
    filter.dispatchEvent(new Event('input'))
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS + ANNOUNCE_DELAY_MS + 50)
    vi.useRealTimers()
    await flushPromises()
  }
  const announced = () => dialog().querySelector('.sr-only[aria-live=polite]')!.textContent

  it.each([
    ['one', page([item('PORTAL', 'Portal')]), '1 project.'],
    ['a page of many', page(many(50), 312), '312 projects.'],
    ['none', page([]), 'No projects match.'],
  ])('announces what a search finds: %s (DL-424)', async (_, answer, words) => {
    const { get } = await openSelector(page(many(12)))

    await searchFor(get, 'erp', answer)

    expect(announced()).toBe(words)
    // Outside the list, which is `aria-busy` while a search runs.
    expect(
      dialog().querySelector('ul')!.contains(dialog().querySelector('[aria-live=polite]')),
    ).toBe(false)
  })

  it('announces nothing when opened, only the answer to a search typed', async () => {
    await openSelector(page(many(12)))
    // Real time: the open's load answered before any fake clock could be set.
    await new Promise((resolve) => setTimeout(resolve, ANNOUNCE_DELAY_MS + 50))

    expect(announced()).toBe('')
  })

  it('announces the same count again for another search (UI-FBK-2)', async () => {
    const { get } = await openSelector(page(many(12)))
    await searchFor(get, 'erp', page([item('PORTAL', 'Portal')]))
    expect(announced()).toBe('1 project.')

    get.mockResolvedValue(page([item('ERP', 'ERP rollout')]))
    vi.useFakeTimers()
    const filter = dialog().querySelector<HTMLInputElement>('input[type=search]')!
    filter.value = 'rol'
    filter.dispatchEvent(new Event('input'))
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS + 10)
    // Cleared while the next answer waits, so the same words are a change a screen reader reads.
    expect(announced()).toBe('')
    await vi.advanceTimersByTimeAsync(ANNOUNCE_DELAY_MS + 50)
    vi.useRealTimers()

    expect(announced()).toBe('1 project.')
  })

  it('announces nothing of its own for a failed search: the alert says it', async () => {
    const { get } = await openSelector(page(many(12)))

    await searchFor(get, 'erp', failed(503, { code: 'network_error', message: '', details: {} }))

    expect(announced()).toBe('')
  })

  it('opens afresh after a search, unfiltered', async () => {
    const { wrapper, get } = await openSelector(page(many(12)))
    ;[...dialog().querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Filter projects')!
      .click()
    await flushPromises()
    vi.useFakeTimers()
    const filter = dialog().querySelector<HTMLInputElement>('input[type=search]')!
    filter.value = 'erp'
    filter.dispatchEvent(new Event('input'))
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS + 50)
    vi.useRealTimers()
    await flushPromises()

    await wrapper.get('button').trigger('click')
    await flushPromises()
    await wrapper.get('button').trigger('click')
    await flushPromises()

    const calls = get.mock.calls as unknown as [string, { params: { query: object } }][]
    const lastMain = calls.filter(([, init]) => !('favorite' in init.params.query)).at(-1)
    expect(lastMain).toEqual([
      '/api/orgs/{org_id}/projects',
      { params: { path: { org_id: ACME.id }, query: { limit: 50, sort: 'name' } } },
    ])
  })

  const headings = () =>
    [...dialog().querySelectorAll('[role=group] > p')].map((p) => p.textContent?.trim())
  const names = () =>
    [...dialog().querySelectorAll('li a')].map((a) => a.textContent?.replace(/\s+/g, ' ').trim())

  it('lists favorites first under a Favorites heading', async () => {
    const all = [
      item('A', 'Alpha'),
      item('B', 'Beta'),
      item('C', 'Gamma'),
      item('D', 'Delta'),
      item('E', 'Epsilon'),
    ]
    const { get } = await openSelector(page(all), [], page([all[3]!, all[1]!]))

    expect(get).toHaveBeenCalledWith('/api/orgs/{org_id}/projects', {
      params: { path: { org_id: ACME.id }, query: { favorite: true, limit: 50, sort: 'name' } },
    })
    expect(headings()).toEqual(['Favorites', `All projects in ${ACME.name}`])
    const groups = [...dialog().querySelectorAll('[role=group]')].map((g) =>
      [...g.querySelectorAll('li a')].map((a) => a.textContent?.replace(/\s+/g, ' ').trim()),
    )
    // Each project once: a favorite isn't in the second group.
    expect(groups).toEqual([
      ['Delta D', 'Beta B'],
      ['Alpha A', 'Gamma C', 'Epsilon E'],
    ])
    await expectNoA11yViolations(document.body)
  })

  // R0g.3. Bugs: an outlined star (not a favorite's), or one a screen reader reads beside the
  // heading; the divider above Favorites, or on both groups.
  it('Favorites has its star and a divider after it', async () => {
    const all = [item('A', 'Alpha'), item('B', 'Beta')]
    await openSelector(page(all), [], page([all[1]!]))

    const [favorites, rest] = [...dialog().querySelectorAll('[role=group]')]
    expect(headings()).toEqual(['Favorites', `All projects in ${ACME.name}`])
    const icons = [...favorites!.querySelectorAll('svg')]
    expect(icons.map((svg) => [svg.getAttribute('aria-hidden'), svg.getAttribute('fill')])).toEqual(
      [['true', 'currentColor']],
    )
    expect(icons[0]!.querySelector('path')!.getAttribute('d')).toBe(PATHS.star[0])
    expect(rest!.querySelector('svg')).toBeNull()
    expect([...rest!.classList]).toEqual(
      expect.arrayContaining(['border-t', 'border-border-subtle', 'mt-2', 'pt-2']),
    )
    expect([...favorites!.classList]).not.toContain('border-t')
    expect(
      [favorites!, rest!].map((group) =>
        ['text-sm', 'font-semibold', 'text-text'].every((name) =>
          group.querySelector('p')!.classList.contains(name),
        ),
      ),
    ).toEqual([true, true])
    await expectNoA11yViolations(document.body)
  })

  it('no divider without favorites', async () => {
    await openSelector()

    expect(names()).toEqual(['ERP rollout ERP', 'Portal PORTAL'])
    const list = dialog().querySelector('[aria-busy]')!
    expect(list.classList.contains('border-t')).toBe(false)
    expect(list.querySelector('.border-t')).toBeNull()
    expect(list.querySelector('svg')).toBeNull()
  })

  it('shows one list without favorites', async () => {
    await openSelector()

    expect(dialog().querySelector('[role=group]')).toBeNull()
    expect(names()).toEqual(['ERP rollout ERP', 'Portal PORTAL'])
    await expectNoA11yViolations(document.body)
  })

  it('shows the plain list when only the favorites fail to load', async () => {
    await openSelector(
      undefined,
      [],
      failed(503, { code: 'network_error', message: '', details: {} }) as never,
    )

    expect(dialog().querySelector('[role=group]')).toBeNull()
    expect(dialog().querySelector('[role=alert]')).toBeNull()
    expect(names()).toEqual(['ERP rollout ERP', 'Portal PORTAL'])
  })

  it('offers no Filter for a short list while the favorites still load', async () => {
    await openSelector(undefined, [], new Promise(() => {}) as never)

    expect(dialog().textContent).toContain('Loading projects…')
    expect(dialog().textContent).not.toContain('Filter projects')
  })

  it('loads the favorites again too on Try again', async () => {
    const failure = failed(503, { code: 'network_error', message: '', details: {} })
    const { get } = await openSelector(failure, [], failure as never)
    const erp = item('ERP', 'ERP rollout')
    get.mockResolvedValue(page([erp]))

    tryAgain().click()
    await flushPromises()

    expect(headings()).toEqual(['Favorites'])
    expect(names()).toEqual(['ERP rollout ERP'])
  })

  it.each([
    ['works', page([item('ERP', 'ERP rollout')]), 0],
    ['fails', failed(503, { code: 'network_error', message: '', details: {} }), 1],
  ])(
    'keeps focus on Try again until both loads end, when the projects load first and it %s',
    async (_, main, alerts) => {
      const { get } = await openSelector(
        failed(503, { code: 'network_error', message: '', details: {} }),
      )
      let answerFavorites!: (value: unknown) => void
      get
        .mockResolvedValueOnce(main as never)
        .mockReturnValueOnce(new Promise((resolve) => (answerFavorites = resolve)) as never)
      const retry = tryAgain()

      retry.click()
      await flushPromises()

      expect(document.activeElement).toBe(retry)
      expect(retry.textContent!.trim()).toBe('Trying…')
      // Nothing is announced inside the list while it's busy: a screen reader may hold it back.
      expect(dialog().querySelector('[role=alert]')).toBeNull()

      answerFavorites(page([]))
      await flushPromises()
      expect(dialog().contains(document.activeElement)).toBe(true)
      expect(dialog().querySelectorAll('[role=alert]')).toHaveLength(alerts)
    },
  )

  it("doesn't keep the last opening's favorites when they fail to load again", async () => {
    const all = [item('A', 'Alpha'), item('B', 'Beta')]
    const { wrapper, get } = await openSelector(page(all), [], page([all[1]!]))
    expect(headings()).toHaveLength(2)
    await wrapper.get('button').trigger('click')
    await flushPromises()
    get
      .mockResolvedValueOnce(page(all))
      .mockResolvedValueOnce(failed(503, { code: 'network_error', message: '', details: {} }))

    await wrapper.get('button').trigger('click')
    await flushPromises()

    expect(headings()).toEqual([])
    expect(names()).toEqual(['Alpha A', 'Beta B'])
  })

  it('shows one flat list while searching', async () => {
    const all = many(12)
    const { get } = await openSelector(page(all), [], page([all[0]!]))
    expect(headings()).toHaveLength(2)

    await searchFor(get, 'project', page([all[1]!, all[0]!]))

    expect(dialog().querySelector('[role=group]')).toBeNull()
    expect(names()).toEqual(['Project 1 P1', 'Project 0 P0'])
    await expectNoA11yViolations(document.body)
  })

  it('says so when the org has no projects to show', async () => {
    await openSelector(page([]))

    expect(dialog().textContent).toContain('No projects to show.')
  })

  it('offers New project only to those who may create one', async () => {
    await openSelector()

    expect(dialog().textContent).toContain('All projects')
    expect(dialog().textContent).not.toContain('New project')
  })

  it('opens the create dialog from New project, its button holding focus to return to', async () => {
    const { wrapper, get } = await openSelector(undefined, ['project.create'])
    get.mockResolvedValue(ok({ modules: [], types: [] }))
    const newProject = [...dialog().querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'New project',
    )!

    newProject.click()
    await flushPromises()

    const create = document.querySelector<HTMLDialogElement>('dialog[open]')!
    expect(create.textContent).toContain('Create a project')
    expect(document.activeElement?.id).toBe('create-project-name')
    create.close()
    expect(document.activeElement).toBe(wrapper.get('button[aria-haspopup=dialog]').element)
  })
})

// Registered after the clean-up above, so it runs first (after-hooks run last to first): each
// wrapper, and its overlay, is unmounted before the body is cleared.
enableAutoUnmount(afterEach)
