import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PrimeVue from 'primevue/config'
import DataTable from 'primevue/datatable'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'

import { client } from '@/api/client'
import type { components } from '@/api/schema'
import { installRouteFocus } from '@/app/routeFocus'
import { ANNOUNCE_DELAY_MS } from '@/composables/useAnnouncer'
import { useCurrentUserStore } from '@/stores/currentUser'
import { expectNoA11yViolations } from '@/test/a11y'
import { failed, me, ok, validationFailed } from '@/test/api'
import { stubDialog, stubResizeObserver } from '@/test/overlay'
import { choosePerson } from '@/test/picker'
import { project } from '@/test/projects'
import { withTrailRoutes } from '@/test/router'
import { trail } from '@/test/trail'
import { cleanUpAfterEach } from '@/test/workspace'

import WorkstreamsView from './WorkstreamsView.vue'

type Project = components['schemas']['ProjectRead']
type Workstream = components['schemas']['WorkstreamItem']

const Page = { template: '<h1>page</h1>' }
const READER = project({ allowed_actions: ['project.view', 'workstream.view'] })
const MANAGER = project({
  allowed_actions: ['project.view', 'workstream.view', 'workstream.manage'],
})

function workstream(id: string, name: string, extra: Partial<Workstream> = {}): Workstream {
  return {
    id,
    name,
    description: null,
    lead_id: null,
    lead_name: null,
    lead_is_active: null,
    archived: false,
    ...extra,
  }
}
const FINANCE = workstream('w-1', 'Finance', {
  lead_id: 'u-1',
  lead_name: 'Ann Lee',
  lead_is_active: true,
  description: 'GL, AP, and AR.',
})
const SUPPLY = workstream('w-2', 'Supply chain', {
  lead_id: 'u-2',
  lead_name: 'Bo Ray',
  lead_is_active: false,
})
const DATA = workstream('w-3', 'Data migration')
const OLD = workstream('w-4', 'Legacy reports', { archived: true })
const list = (items: Workstream[]) => ok({ items, truncated: false })
const read = (w: Workstream) => ok({ ...w, created_at: '', updated_at: '', allowed_actions: [] })
const members = (people: { user_id: string; name: string; email: string }[]) =>
  ok({
    items: people.map((p) => ({
      ...p,
      username: p.name,
      role: 'member',
      is_active: true,
      allowed_actions: [],
    })),
    total: people.length,
  })

/** Mounts the page at `query`; `projects` and `lists` answer the GETs in turn, the last
 * repeating. */
async function mountAt(projects: Project[], lists: unknown[], query = '') {
  useCurrentUserStore().me = me()
  const answers = { project: projects.map((p) => ok(p)), workstreams: [...lists] }
  const next = (all: unknown[]) => (all.length > 1 ? all.shift() : all[0])
  const get = vi
    .spyOn(client, 'GET')
    .mockImplementation(((path: string) =>
      Promise.resolve(
        path === '/api/projects/{key}/workstreams'
          ? next(answers.workstreams)
          : path === '/api/projects/{key}/members'
            ? members([{ user_id: 'u-3', name: 'Cy Dee', email: 'cy@example.com' }])
            : next(answers.project),
      )) as never)
  const router: Router = createRouter({
    history: createMemoryHistory(),
    routes: withTrailRoutes([
      { path: '/', name: 'my-work', component: Page },
      { path: '/status', name: 'status', component: Page },
      {
        path: '/:orgSlug/projects/:key/workstreams',
        name: 'project-workstreams',
        component: WorkstreamsView,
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
  await router.push(`/acme/projects/ERP/workstreams${query}`)
  await flushPromises()
  return { wrapper, get, router }
}

type Spy = { mock: { calls: unknown[][] } }
const workstreamLists = (get: Spy) =>
  get.mock.calls.filter((call) => call[0] === '/api/projects/{key}/workstreams')
const cells = () =>
  [...document.querySelectorAll('tbody tr')].map((tr) =>
    [...tr.querySelectorAll('td')].map((td) => td.textContent!.replace(/\s+/g, ' ').trim()),
  )
// The name is each row's first bold text (the handle's cell, first for a manager, has none).
const names = () =>
  [...document.querySelectorAll('tbody tr')].map((tr) =>
    tr.querySelector('.font-medium')!.textContent!.trim(),
  )
const actionsButton = (name: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="More actions for ${name}"]`)
const menuItems = () =>
  [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].map((li) => li.textContent!.trim())
const live = () =>
  [...document.querySelectorAll('[aria-live=polite]')].map((p) => p.textContent!.trim())
const toggle = () =>
  [...document.querySelectorAll<HTMLLabelElement>('label')]
    .find((l) => l.textContent!.trim() === 'Show archived')!
    .querySelector('input')!

async function openMenu(name: string) {
  actionsButton(name)!.click()
  await flushPromises()
}
async function choose(name: string, label: string) {
  await openMenu(name)
  ;[...document.querySelectorAll<HTMLElement>('[role=menuitem]')]
    .find((li) => li.textContent?.trim() === label)!
    .querySelector<HTMLElement>('[data-pc-section=itemcontent]')!
    .click()
  await flushPromises()
}
const dialog = () => document.querySelector<HTMLDialogElement>('dialog[open]')
const field = (id: string) => document.getElementById(`workstream-${id}`) as HTMLInputElement
async function type(id: string, value: string) {
  const input = field(id)
  input.value = value
  input.dispatchEvent(new Event('input'))
  await flushPromises()
}
async function submit() {
  dialog()!.querySelector('form')!.requestSubmit()
  await flushPromises()
}
function button(text: string, within: ParentNode = document) {
  return [...within.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent!.trim() === text,
  )
}

beforeEach(() => {
  setActivePinia(createPinia())
  stubResizeObserver()
  stubDialog()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})
cleanUpAfterEach()

describe('WorkstreamsView', () => {
  it("lists the active workstreams in the server's order: lead, a deactivated one marked, description", async () => {
    const { wrapper, get } = await mountAt([READER], [list([FINANCE, SUPPLY, DATA])])

    expect(wrapper.get('h1').text()).toBe('ERP rollout workstreams')
    expect(document.activeElement).toBe(wrapper.get('h1').element)
    expect(trail()).toEqual({
      links: [
        ['Acme Manufacturing', '/acme/projects'],
        ['ERP rollout', '/acme/projects/ERP'],
      ],
      current: 'Workstreams',
    })
    expect(workstreamLists(get)[0]![1]).toEqual({ params: { path: { key: 'ERP' }, query: {} } })
    expect([...document.querySelectorAll('thead th')].map((th) => th.textContent!.trim())).toEqual([
      'Name',
      'Lead',
      'Description',
    ])
    expect(cells()).toEqual([
      ['Finance', 'Ann Lee', 'GL, AP, and AR.'],
      ['Supply chain', 'Bo Ray Deactivated', '–None'],
      ['Data migration', '–None', '–None'],
    ])
    expect(toggle().checked).toBe(false)
    await vi.waitFor(() => expect(live()).toContain('3 workstreams'))
    await expectNoA11yViolations(wrapper)
  })

  it('says what a workstream is under the heading (R19.4)', async () => {
    const { wrapper } = await mountAt([READER], [list([FINANCE])])

    expect(wrapper.get('p.text-text-muted').text()).toBe(
      'A workstream is a functional area with its own lead, such as Finance or Data Migration. It cuts across phases: each workstream goes through design, build, and test.',
    )
  })

  it('Show archived asks for the archived too, keeps it in the URL, and badges them', async () => {
    const { get, router } = await mountAt(
      [READER],
      [list([FINANCE]), list([FINANCE, OLD]), list([FINANCE])],
    )

    toggle().click()
    await flushPromises()

    expect(router.currentRoute.value.query).toEqual({ include_archived: 'true' })
    expect(workstreamLists(get)[1]![1]).toEqual({
      params: { path: { key: 'ERP' }, query: { include_archived: true } },
    })
    expect(cells()[1]![0]).toBe('Legacy reportsArchived')

    toggle().click()
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({})
    expect(names()).toEqual(['Finance'])
  })

  it('says the new count after Show archived, even right after an alert was dismissed', async () => {
    vi.spyOn(client, 'POST').mockResolvedValue(
      failed(404, { code: 'not_found', message: '', details: {} }),
    )
    await mountAt(
      [MANAGER],
      [list([FINANCE, DATA]), list([FINANCE, DATA]), list([FINANCE, DATA, OLD])],
    )
    await choose('Data migration', 'Move up')
    const alert = document.querySelector<HTMLElement>('[role=alert]')!
    alert.querySelector<HTMLButtonElement>('button[aria-label="Dismiss alert"]')!.click()
    await flushPromises()
    expect(document.activeElement).toBe(actionsButton('Data migration'))
    await vi.waitFor(() => expect(live()).toContain('Alert dismissed'))

    toggle().click()
    await flushPromises()

    await vi.waitFor(() => expect(live()).toContain('3 workstreams'))
  })

  it('says the count after a save, not "Alert dismissed" again', async () => {
    vi.spyOn(client, 'POST').mockResolvedValue(
      failed(404, { code: 'not_found', message: '', details: {} }),
    )
    vi.spyOn(client, 'PATCH').mockResolvedValue(read({ ...FINANCE, name: 'Money' }))
    await mountAt(
      [MANAGER],
      [
        list([FINANCE, DATA]),
        list([FINANCE, DATA]),
        list([{ ...FINANCE, name: 'Money' }, DATA, OLD]),
      ],
    )
    await choose('Data migration', 'Move up')
    document
      .querySelector<HTMLButtonElement>('[role=alert] button[aria-label="Dismiss alert"]')!
      .click()
    await vi.waitFor(() => expect(live()).toContain('Alert dismissed'))

    await choose('Finance', 'Edit…')
    await type('name', 'Money')
    await submit()

    await vi.waitFor(() => expect(live()).toContain('3 workstreams'))
    expect(live()).not.toContain('Alert dismissed')
  })

  it('opens with the archived shown when the URL asks for them', async () => {
    const { get } = await mountAt([READER], [list([OLD])], '?include_archived=true')

    expect(toggle().checked).toBe(true)
    expect(workstreamLists(get)).toHaveLength(1)
    expect(workstreamLists(get)[0]![1]).toEqual({
      params: { path: { key: 'ERP' }, query: { include_archived: true } },
    })
  })

  it('gives a reader no New workstream and no actions', async () => {
    await mountAt([READER], [list([FINANCE])])

    expect(button('New workstream')).toBeUndefined()
    expect(actionsButton('Finance')).toBeNull()
    expect(document.querySelectorAll('thead th')).toHaveLength(3)
  })

  it('is the 403 page for someone who sees the project but not its workstreams', async () => {
    const { wrapper, get } = await mountAt([project({ allowed_actions: ['project.view'] })], [])

    expect(wrapper.text()).toContain("Ask one of the project's admins if you need its workstreams.")
    expect(workstreamLists(get)).toHaveLength(0)
  })

  it.each([
    [MANAGER, 'Add one with New workstream, above.'],
    [READER, "The project's members and admins can add them."],
    [
      project({ archived: true, allowed_actions: ['project.view', 'workstream.view'] }),
      "Workstreams can't be added while the project is archived.",
    ],
  ])('says who adds workstreams when there are none', async (who, sentence) => {
    const { wrapper } = await mountAt([who], [list([])])

    const empty = wrapper.get('section').text()
    expect(empty).toContain('No workstreams yet')
    // What a workstream is, the page says once, under its heading (the owner, S4-C19).
    expect(wrapper.text().match(/A workstream is a functional area/g)).toHaveLength(1)
    expect(empty).not.toContain('Workstreams split')
    expect(empty).toContain(sentence)
    expect(empty).toContain('To include them, select Show archived.')
    expect(button('New workstream', wrapper.get('section').element as HTMLElement)).toBeUndefined()
    await expectNoA11yViolations(wrapper)
  })

  it('leaves out the archived hint when the archived are shown', async () => {
    const { wrapper } = await mountAt([READER], [list([])], '?include_archived=true')

    const empty = wrapper.get('section').text()
    expect(empty).toContain('No workstreams yet')
    expect(empty).not.toContain('select Show archived')
  })

  describe('New workstream', () => {
    it('asks for a name before sending, with focus on it', async () => {
      const post = vi.spyOn(client, 'POST')
      await mountAt([MANAGER], [list([])])
      button('New workstream')!.click()
      await flushPromises()

      await submit()

      expect(post).not.toHaveBeenCalled()
      expect(document.activeElement).toBe(field('name'))
    })

    it("creates it with its lead from the project's members, then lists it and says so", async () => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(read(DATA))
      const { get } = await mountAt([MANAGER], [list([FINANCE]), list([FINANCE, DATA])])
      button('New workstream')!.click()
      await flushPromises()
      expect(dialog()!.querySelector('h2')!.textContent).toBe('New workstream')
      await expectNoA11yViolations(dialog()!)

      await type('name', 'Data migration')
      await choosePerson('workstream-lead_id', 'Cy')
      await submit()

      expect(get).toHaveBeenCalledWith('/api/projects/{key}/members', {
        params: { path: { key: 'ERP' }, query: { limit: 20, offset: 0, q: 'Cy' } },
      })
      expect(post).toHaveBeenCalledWith('/api/projects/{key}/workstreams', {
        params: { path: { key: 'ERP' } },
        body: { name: 'Data migration', lead_id: 'u-3' },
      })
      expect(dialog()).toBeNull()
      expect(names()).toEqual(['Finance', 'Data migration'])
      await vi.waitFor(() => expect(document.body.textContent).toContain('Data migration created.'))
    })

    it("shows the server's 422 at its field, with focus there", async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(
        validationFailed([
          { loc: ['body', 'name'], message: 'This name is already used.', type: 'taken' },
        ]),
      )
      await mountAt([MANAGER], [list([FINANCE])])
      button('New workstream')!.click()
      await flushPromises()
      await type('name', 'Finance')

      await submit()

      expect(dialog()).not.toBeNull()
      expect(document.activeElement).toBe(field('name'))
      expect(dialog()!.textContent).toContain('This name is already used.')
    })

    it('reloads what the user may do after a 403, New workstream and the row actions gone', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(
        failed(403, { code: 'forbidden', message: '', details: {} }),
      )
      await mountAt([MANAGER, READER], [list([FINANCE])])
      button('New workstream')!.click()
      await flushPromises()
      await type('name', 'Data')

      await submit()

      expect(button('New workstream')).toBeUndefined()
      expect(actionsButton('Finance')).toBeNull()
    })
  })

  describe('Edit', () => {
    it('opens filled in, and sends only what changed, a cleared description as null', async () => {
      const patch = vi
        .spyOn(client, 'PATCH')
        .mockResolvedValue(read({ ...FINANCE, name: 'Finance and tax', description: null }))
      await mountAt([MANAGER], [list([FINANCE])])
      await choose('Finance', 'Edit…')
      expect(dialog()!.querySelector('h2')!.textContent).toBe('Edit Finance')
      expect(field('lead_id').value).toBe('Ann Lee')

      await type('name', 'Finance and tax')
      await type('description', '')
      await submit()

      expect(patch).toHaveBeenCalledWith('/api/projects/{key}/workstreams/{workstream_id}', {
        params: { path: { key: 'ERP', workstream_id: 'w-1' } },
        body: { name: 'Finance and tax', description: null },
      })
      await vi.waitFor(() => expect(document.body.textContent).toContain('Finance and tax saved.'))
    })

    it('says a deactivated lead stays until changed, and closes without a request when nothing changed', async () => {
      const patch = vi.spyOn(client, 'PATCH')
      await mountAt([MANAGER], [list([SUPPLY])])
      await choose('Supply chain', 'Edit…')

      expect(dialog()!.textContent).toContain(
        'Bo Ray is deactivated. Choose an active member, or clear it for no lead.',
      )
      await submit()

      expect(patch).not.toHaveBeenCalled()
      expect(dialog()).toBeNull()
    })

    it('clears a deactivated lead: sends lead_id null, and the help no longer names them', async () => {
      const patch = vi
        .spyOn(client, 'PATCH')
        .mockResolvedValue(
          read({ ...SUPPLY, lead_id: null, lead_name: null, lead_is_active: null }),
        )
      await mountAt([MANAGER], [list([SUPPLY])])
      await choose('Supply chain', 'Edit…')

      const lead = field('lead_id')
      lead.focus()
      lead.value = ''
      lead.dispatchEvent(new Event('input'))
      await flushPromises()
      expect(dialog()!.textContent).not.toContain('Bo Ray is deactivated.')
      await submit()

      expect(patch).toHaveBeenCalledWith('/api/projects/{key}/workstreams/{workstream_id}', {
        params: { path: { key: 'ERP', workstream_id: 'w-2' } },
        body: { lead_id: null },
      })
    })

    it('says the workstream is gone when it went meanwhile, and lists what is left', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(404, { code: 'not_found', message: '', details: {} }),
      )
      await mountAt([MANAGER], [list([FINANCE, DATA]), list([DATA])])
      await choose('Finance', 'Edit…')
      await type('name', 'Money')

      await submit()

      expect(dialog()).toBeNull()
      const alert = document.querySelector<HTMLElement>('[role=alert]')!
      expect(alert.textContent).toContain("That workstream isn't one of the project's any more.")
      await vi.waitFor(() => expect(document.activeElement).toBe(alert))
      expect(names()).toEqual(['Data migration'])
    })
  })

  describe('moving a workstream (UI-SVR-6)', () => {
    it.each([
      [
        'Finance',
        [
          'Edit…',
          'Move to top (already first)',
          'Move up (already first)',
          'Move down',
          'Move to bottom',
          'Archive',
        ],
      ],
      [
        'Data migration',
        [
          'Edit…',
          'Move to top',
          'Move up',
          'Move down (already last)',
          'Move to bottom (already last)',
          'Archive',
        ],
      ],
    ])('offers %s the moves, one its place rules out with its reason', async (name, items) => {
      await mountAt([MANAGER], [list([FINANCE, DATA])])

      await openMenu(name)

      expect(menuItems()).toEqual(items)
    })

    it.each([
      ['Move up', { before_id: 'w-1' }, 'Data migration moved up.'],
      ['Move to top', { before_id: 'w-1' }, 'Data migration moved to the top.'],
    ])('%s sends its neighbor, and focus stays on the moved row', async (label, body, said) => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(read(DATA))
      await mountAt([MANAGER], [list([FINANCE, DATA]), list([DATA, FINANCE])])

      await choose('Data migration', label)

      expect(post).toHaveBeenCalledWith('/api/projects/{key}/workstreams/{workstream_id}/move', {
        params: { path: { key: 'ERP', workstream_id: 'w-3' } },
        body,
      })
      expect(names()).toEqual(['Data migration', 'Finance'])
      expect(document.activeElement).toBe(actionsButton('Data migration'))
      await vi.waitFor(() => expect(document.body.textContent).toContain(said))
    })

    it.each([
      ['Move down', { after_id: 'w-3' }],
      ['Move to bottom', {}],
    ])('%s sends its place', async (label, body) => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(read(FINANCE))
      await mountAt([MANAGER], [list([FINANCE, DATA]), list([DATA, FINANCE])])

      await choose('Finance', label)

      expect(post).toHaveBeenCalledWith('/api/projects/{key}/workstreams/{workstream_id}/move', {
        params: { path: { key: 'ERP', workstream_id: 'w-1' } },
        body,
      })
    })

    it('reloads the list when its neighbor went meanwhile, and says the workstreams changed', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(
        validationFailed([
          { loc: ['body', 'before_id'], message: 'No such workstream.', type: 'not_found' },
        ]),
      )
      await mountAt([MANAGER], [list([FINANCE, DATA]), list([SUPPLY, DATA])])

      await choose('Data migration', 'Move up')

      expect(names()).toEqual(['Supply chain', 'Data migration'])
      expect(document.querySelector('[role=alert]')!.textContent).toContain(
        "Couldn't move Data migration: the workstreams changed. Try again.",
      )
    })

    it('reloads what the user may do after a 403, the actions gone and the refusal said', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(
        failed(403, { code: 'forbidden', message: '', details: {} }),
      )
      await mountAt([MANAGER, READER], [list([FINANCE, DATA])])

      await choose('Data migration', 'Move up')

      expect(actionsButton('Data migration')).toBeNull()
      const alert = document.querySelector<HTMLElement>('[role=alert]')!
      expect(alert.textContent).toContain("You don't have permission to move Data migration.")
      expect(document.activeElement).toBe(alert)
    })
  })

  describe('dragging a workstream (R19.1)', () => {
    // What a drag ends in: PrimeVue's `row-reorder`, `value` the list reordered (as the backlog's).
    async function drop(wrapper: VueWrapper, shown: Workstream[], from: number, to: number) {
      const value = [...shown]
      value.splice(to, 0, ...value.splice(from, 1))
      wrapper
        .findComponent(DataTable)
        .vm.$emit('row-reorder', { dragIndex: from, dropIndex: to, value })
      await flushPromises()
    }

    it('gives a manager a handle on every row', async () => {
      await mountAt([MANAGER], [list([FINANCE, DATA])])

      expect(document.querySelector('thead th')!.textContent!.trim()).toBe('Reorder')
      // Ours, not PrimeVue's default (which has the same attribute): the grip in its square, as the
      // backlog's (R0j.8).
      const handles = [...document.querySelectorAll('tbody [data-pc-section=reorderablerowhandle]')]
      const look = ['size-(--control-height)', 'rounded-md', 'text-text', 'hover:bg-hover']
      expect(handles.map((h) => look.filter((c) => h.classList.contains(c)))).toEqual([look, look])
      expect(handles.map((h) => h.querySelector('svg')?.classList.contains('size-6'))).toEqual([
        true,
        true,
      ])
    })

    it('a drop moves the workstream after its new neighbor, says so, and leaves focus where it was', async () => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(read(FINANCE))
      const { wrapper } = await mountAt(
        [MANAGER],
        [list([FINANCE, SUPPLY, DATA]), list([SUPPLY, FINANCE, DATA])],
      )

      const before = document.activeElement
      await drop(wrapper, [FINANCE, SUPPLY, DATA], 0, 1)

      expect(post).toHaveBeenCalledWith('/api/projects/{key}/workstreams/{workstream_id}/move', {
        params: { path: { key: 'ERP', workstream_id: 'w-1' } },
        body: { after_id: 'w-2' },
      })
      expect(names()).toEqual(['Supply chain', 'Finance', 'Data migration'])
      // Not on the row's ⋯ button, whose tooltip would show after a drag (the owner, S4-C19).
      expect(document.activeElement).toBe(before)
      await vi.waitFor(() =>
        expect(document.body.textContent).toContain('Finance moved after Supply chain.'),
      )
      await expectNoA11yViolations(wrapper)
    })

    it('a drop at the top sends the workstream now below it', async () => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(read(DATA))
      const { wrapper } = await mountAt([MANAGER], [list([FINANCE, DATA]), list([DATA, FINANCE])])

      await drop(wrapper, [FINANCE, DATA], 1, 0)

      expect(post.mock.calls[0]![1]).toMatchObject({ body: { before_id: 'w-1' } })
      await vi.waitFor(() =>
        expect(document.body.textContent).toContain('Data migration moved to the top.'),
      )
    })

    it('a drop the list has changed under reloads it and says so, as the menu does', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(
        validationFailed([
          { loc: ['body', 'after_id'], message: 'No such workstream.', type: 'not_found' },
        ]),
      )
      const { wrapper } = await mountAt([MANAGER], [list([FINANCE, DATA]), list([SUPPLY, DATA])])

      await drop(wrapper, [FINANCE, DATA], 0, 1)

      expect(names()).toEqual(['Supply chain', 'Data migration'])
      expect(document.querySelector('[role=alert]')!.textContent).toContain(
        "Couldn't move Finance: the workstreams changed. Try again.",
      )
    })
  })

  describe('Archive and Unarchive', () => {
    it('archives at once; the row leaves the list and focus goes to the row now in its place', async () => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(read({ ...FINANCE, archived: true }))
      await mountAt([MANAGER], [list([FINANCE, DATA]), list([DATA])])

      await choose('Finance', 'Archive')

      expect(post).toHaveBeenCalledWith('/api/projects/{key}/workstreams/{workstream_id}/archive', {
        params: { path: { key: 'ERP', workstream_id: 'w-1' } },
      })
      expect(names()).toEqual(['Data migration'])
      expect(document.activeElement).toBe(actionsButton('Data migration'))
      await vi.waitFor(() => expect(document.body.textContent).toContain('Finance archived.'))
    })

    // By its name: while pending its text reads "Undoing…".
    const undoButton = () =>
      [...document.querySelectorAll<HTMLButtonElement>('main button')].find((b) =>
        ['Undo', 'Undoing…'].includes(b.textContent!.trim()),
      )

    // Bug: no way back from an archive, or Undo archives again (DL-448, DL-451).
    it("Archive's message offers Undo, which unarchives it, says so, and focuses its row", async () => {
      const post = vi
        .spyOn(client, 'POST')
        .mockResolvedValueOnce(read({ ...FINANCE, archived: true }))
        .mockResolvedValueOnce(read(FINANCE))
      await mountAt([MANAGER], [list([FINANCE, DATA]), list([DATA]), list([FINANCE, DATA])])
      await choose('Finance', 'Archive')
      await vi.waitFor(() => expect(document.body.textContent).toContain('Finance archived.'))
      expect(undoButton()!.getAttribute('aria-label')).toBe('Undo archiving Finance')
      expect(undoButton()!.textContent!.trim()).toBe('Undo')

      undoButton()!.click()
      await flushPromises()

      expect(post).toHaveBeenLastCalledWith(
        '/api/projects/{key}/workstreams/{workstream_id}/unarchive',
        { params: { path: { key: 'ERP', workstream_id: 'w-1' } } },
      )
      expect(names()).toEqual(['Finance', 'Data migration'])
      expect(document.activeElement).toBe(actionsButton('Finance'))
      await vi.waitFor(() => expect(document.body.textContent).toContain('Finance unarchived.'))
      // An unarchive's message has no Undo of its own.
      expect(undoButton()).toBeUndefined()
    })

    // Bug: Undo removed by its own press, focus dropped to the page while it runs (UI-FRM-8).
    it('keeps Undo, pending and focused, until its unarchive and reload are done', async () => {
      let answer: (value: unknown) => void = () => {}
      let reloaded: (value: unknown) => void = () => {}
      vi.spyOn(client, 'POST')
        .mockResolvedValueOnce(read({ ...FINANCE, archived: true }))
        .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)) as never)
      await mountAt(
        [MANAGER],
        [
          list([FINANCE, DATA]),
          list([DATA]),
          new Promise((resolve) => (reloaded = resolve)),
          list([FINANCE, DATA]),
        ],
      )
      await choose('Finance', 'Archive')
      await vi.waitFor(() => expect(undoButton()).toBeDefined())
      await expectNoA11yViolations(document.body)
      undoButton()!.focus()

      undoButton()!.click()
      await flushPromises()

      expect(document.activeElement).toBe(undoButton())
      expect(undoButton()!.getAttribute('aria-disabled')).toBe('true')
      expect(undoButton()!.textContent!.trim()).toBe('Undoing…')
      // Named by what it shows while pending (WCAG 2.5.3).
      expect(undoButton()!.hasAttribute('aria-label')).toBe(false)
      answer(read(FINANCE))
      await flushPromises()
      // Through the list's reload too.
      expect(document.activeElement).toBe(undoButton())
      reloaded(list([FINANCE, DATA]))
      await vi.waitFor(() => expect(document.activeElement).toBe(actionsButton('Finance')))
    })

    // Bug: a failed Undo leaves its message up, or focus nowhere (UI-FBK-13, UI-FBK-16).
    it('a failed Undo is an action failure: the alert takes focus, its dismiss New workstream', async () => {
      vi.spyOn(client, 'POST')
        .mockResolvedValueOnce(read({ ...FINANCE, archived: true }))
        .mockResolvedValueOnce(failed(500, { code: 'internal_error', message: '', details: {} }))
      await mountAt([MANAGER], [list([FINANCE, DATA]), list([DATA])])
      await choose('Finance', 'Archive')
      await vi.waitFor(() => expect(undoButton()).toBeDefined())
      undoButton()!.focus()

      undoButton()!.click()
      await flushPromises()

      const alert = document.querySelector<HTMLElement>('[role=alert]')!
      expect(alert.textContent).toContain("Couldn't unarchive Finance.")
      expect(undoButton()).toBeUndefined()
      expect(document.activeElement).toBe(alert)

      alert.querySelector<HTMLButtonElement>('button[aria-label="Dismiss alert"]')!.click()
      await flushPromises()
      // The archived row isn't listed: focus goes on as after any action (UI-FBK-16).
      expect(document.activeElement?.textContent?.trim()).toBe('New workstream')
    })

    // Bug: "… archived. Undo" left beside a later failure from the dialog (UI-FBK-16).
    it("takes Undo away when the dialog's save finds its workstream gone", async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(read({ ...FINANCE, archived: true }))
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(404, { code: 'not_found', message: '', details: {} }),
      )
      await mountAt([MANAGER], [list([FINANCE, DATA]), list([DATA])])
      await choose('Finance', 'Archive')
      await vi.waitFor(() => expect(undoButton()).toBeDefined())

      await choose('Data migration', 'Edit…')
      await type('name', 'Data move')
      await submit()

      expect(document.querySelector('[role=alert]')!.textContent).toContain(
        "That workstream isn't one of the project's any more.",
      )
      expect(undoButton()).toBeUndefined()
    })

    // Bug: Undo left on a message about something else, undoing what it no longer names.
    it('takes Undo away at the next action', async () => {
      vi.spyOn(client, 'POST')
        .mockResolvedValueOnce(read({ ...FINANCE, archived: true }))
        .mockResolvedValueOnce(read(DATA))
      await mountAt(
        [MANAGER],
        [list([FINANCE, SUPPLY, DATA]), list([SUPPLY, DATA]), list([DATA, SUPPLY])],
      )
      await choose('Finance', 'Archive')
      await vi.waitFor(() => expect(undoButton()).toBeDefined())

      await choose('Data migration', 'Move up')

      await vi.waitFor(() => expect(document.body.textContent).toContain('Data migration moved'))
      expect(undoButton()).toBeUndefined()
    })

    // Bug: a success still waiting to be said appears beside the next action's failure.
    it('a failed archive right after another drops what the first was about to say', async () => {
      vi.spyOn(client, 'POST')
        .mockResolvedValueOnce(read({ ...FINANCE, archived: true }))
        .mockResolvedValueOnce(failed(500, { code: 'internal_error', message: '', details: {} }))
      await mountAt([MANAGER], [list([FINANCE, DATA]), list([DATA])])
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      await choose('Finance', 'Archive')

      await choose('Data migration', 'Archive')
      await vi.advanceTimersByTimeAsync(ANNOUNCE_DELAY_MS)

      expect(document.querySelector('[role=alert]')).not.toBeNull()
      expect(document.body.textContent).not.toContain('Finance archived.')
    })

    it('unarchives one shown archived, and focus stays on its row', async () => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(read(FINANCE))
      await mountAt(
        [MANAGER],
        [list([FINANCE, OLD]), list([FINANCE, { ...OLD, archived: false }])],
        '?include_archived=true',
      )

      await choose('Legacy reports', 'Unarchive')

      expect(post).toHaveBeenCalledWith(
        '/api/projects/{key}/workstreams/{workstream_id}/unarchive',
        { params: { path: { key: 'ERP', workstream_id: 'w-4' } } },
      )
      // The handle's cell first, then the name's, its Archived badge gone.
      expect(cells()[1]![1]).toBe('Legacy reports')
      expect(document.activeElement).toBe(actionsButton('Legacy reports'))
      await vi.waitFor(() =>
        expect(document.body.textContent).toContain('Legacy reports unarchived.'),
      )
    })

    it('says a workstream gone meanwhile is gone, and lists what is left', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(
        failed(404, { code: 'not_found', message: '', details: {} }),
      )
      await mountAt([MANAGER], [list([FINANCE, DATA]), list([DATA])])

      await choose('Finance', 'Archive')

      expect(names()).toEqual(['Data migration'])
      const alert = document.querySelector<HTMLElement>('[role=alert]')!
      expect(alert.textContent).toContain(
        "Finance isn't one of the project's workstreams any more.",
      )
      expect(document.activeElement).toBe(alert)
    })
  })
})
