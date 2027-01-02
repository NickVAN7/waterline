import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PrimeVue from 'primevue/config'
import DataTable from 'primevue/datatable'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { client } from '@/api/client'
import type { components } from '@/api/schema'
import { installRouteFocus } from '@/app/routeFocus'
import { ANNOUNCE_DELAY_MS } from '@/composables/useAnnouncer'
import { useCurrentUserStore } from '@/stores/currentUser'
import { expectNoA11yViolations } from '@/test/a11y'
import { failed, me, noContent, ok, validationFailed } from '@/test/api'
import { stubDialog, stubResizeObserver, stubWidth } from '@/test/overlay'
import { project } from '@/test/projects'
import { withTrailRoutes } from '@/test/router'
import { trail } from '@/test/trail'
import { cleanUpAfterEach } from '@/test/workspace'

import TimelineView from './TimelineView.vue'

type Project = components['schemas']['ProjectRead']
type Phase = components['schemas']['PhaseItem']

const Page = { template: '<h1>page</h1>' }
const READER = project({ allowed_actions: ['project.view', 'phase.view'] })
const MANAGER = project({ allowed_actions: ['project.view', 'phase.view', 'phase.manage'] })

function phase(id: string, name: string, extra: Partial<Phase> = {}): Phase {
  return {
    id,
    name,
    description: null,
    start_date: null,
    end_date: null,
    baseline_start: null,
    baseline_end: null,
    status: 'planned',
    ...extra,
  }
}
const DESIGN = phase('p-1', 'Design', {
  status: 'completed',
  start_date: '2026-01-05',
  end_date: '2026-02-27',
  baseline_start: '2026-01-05',
  baseline_end: '2026-02-20',
})
const BUILD = phase('p-2', 'Build', {
  status: 'active',
  start_date: '2026-03-02',
  description: 'Configure and unit test.',
})
const TEST = phase('p-3', 'Test')
const list = (items: Phase[]) => ok({ items, truncated: false })
const read = (p: Phase) => ok({ ...p, created_at: '', updated_at: '', allowed_actions: [] })

/** Mounts the page; `projects` and `lists` answer the GETs in turn, the last repeating. */
async function mountAt(projects: Project[], lists: unknown[]) {
  useCurrentUserStore().me = me()
  const answers = { project: projects.map((p) => ok(p)), phases: [...lists] }
  const next = (all: unknown[]) => (all.length > 1 ? all.shift() : all[0])
  const get = vi
    .spyOn(client, 'GET')
    .mockImplementation(((path: string) =>
      Promise.resolve(
        path === '/api/projects/{key}/phases' ? next(answers.phases) : next(answers.project),
      )) as never)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: withTrailRoutes([
      { path: '/', name: 'my-work', component: Page },
      { path: '/status', name: 'status', component: Page },
      {
        path: '/:orgSlug/projects/:key/timeline',
        name: 'project-timeline',
        component: TimelineView,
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
  await router.push('/acme/projects/ERP/timeline')
  await flushPromises()
  return { wrapper, get }
}

type Spy = { mock: { calls: unknown[][] } }
const phaseLists = (get: Spy) =>
  get.mock.calls.filter((call) => call[0] === '/api/projects/{key}/phases')
const cells = () =>
  [...document.querySelectorAll('tbody tr')].map((tr) =>
    [...tr.querySelectorAll('td')].map((td) => td.textContent!.trim()),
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
const field = (id: string) => document.getElementById(`phase-${id}`) as HTMLInputElement
async function type(id: string, value: string) {
  const input = field(id)
  input.value = value
  input.dispatchEvent(new Event('input'))
  // A date field takes its text on blur.
  input.dispatchEvent(new Event('blur'))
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
  // PrimeVue's DatePicker asks `matchMedia` as it mounts; jsdom has none.
  stubWidth(false)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})
cleanUpAfterEach()

describe('TimelineView', () => {
  it("lists the phases in the server's order: status, dates, a missing date as None", async () => {
    const { wrapper, get } = await mountAt([READER], [list([DESIGN, BUILD])])

    expect(wrapper.get('h1').text()).toBe('ERP rollout timeline')
    expect(document.activeElement).toBe(wrapper.get('h1').element)
    expect(trail()).toEqual({
      links: [
        ['Acme Manufacturing', '/acme/projects'],
        ['ERP rollout', '/acme/projects/ERP'],
      ],
      current: 'Timeline',
    })
    expect(phaseLists(get)[0]![1]).toEqual({ params: { path: { key: 'ERP' } } })
    expect([...document.querySelectorAll('thead th')].map((th) => th.textContent!.trim())).toEqual([
      'Name',
      'Status',
      'Start',
      'End',
    ])
    expect(cells()).toEqual([
      ['Design', 'Completed', 'Jan 5, 2026', 'Feb 27, 2026 7 days late'],
      ['BuildConfigure and unit test.', 'Active', 'Mar 2, 2026', '–None'],
    ])
    // The description, for readers too, under the name.
    expect([...document.querySelectorAll('tbody td .text-xs')].map((d) => d.textContent)).toEqual([
      'Configure and unit test.',
    ])
    await vi.waitFor(() => expect(live()).toContain('2 phases'))
    await expectNoA11yViolations(wrapper)
  })

  it("shows '3 days late' when the end is after the baseline end", async () => {
    await mountAt(
      [READER],
      [list([phase('p-9', 'Late', { end_date: '2026-03-03', baseline_end: '2026-02-28' })])],
    )

    expect(cells()[0]![3]).toBe('Mar 3, 2026 3 days late')
  })

  it('shows nothing when on time, early or without a date', async () => {
    await mountAt(
      [READER],
      [
        list([
          phase('p-1', 'Equal', { end_date: '2026-03-03', baseline_end: '2026-03-03' }),
          phase('p-2', 'Early', { end_date: '2026-03-01', baseline_end: '2026-03-03' }),
          phase('p-3', 'No baseline', { end_date: '2026-03-03' }),
          phase('p-4', 'No end', { baseline_end: '2026-03-03' }),
        ]),
      ],
    )

    expect(document.body.textContent).not.toContain('late')
  })

  it("says '1 day late'", async () => {
    await mountAt(
      [READER],
      [list([phase('p-9', 'Late', { end_date: '2026-03-01', baseline_end: '2026-02-28' })])],
    )

    expect(cells()[0]![3]).toBe('Mar 1, 2026 1 day late')
  })

  it('gives a reader no New phase and no actions', async () => {
    await mountAt([READER], [list([DESIGN])])

    expect(button('New phase')).toBeUndefined()
    expect(actionsButton('Design')).toBeNull()
    expect(document.querySelectorAll('thead th')).toHaveLength(4)
  })

  it('is the 403 page for someone who sees the project but not its plan', async () => {
    const { wrapper, get } = await mountAt([project({ allowed_actions: ['project.view'] })], [])

    expect(wrapper.text()).toContain("Ask one of the project's admins if you need its plan.")
    expect(phaseLists(get)).toHaveLength(0)
  })

  it.each([
    [MANAGER, 'Add one with New phase, above.'],
    [READER, "The project's members and admins can add them."],
    [
      project({ archived: true, allowed_actions: ['project.view', 'phase.view'] }),
      "Phases can't be added while the project is archived.",
    ],
  ])('says what phases are when there are none, and who adds them', async (who, sentence) => {
    const { wrapper } = await mountAt([who], [list([])])

    const empty = wrapper.get('section').text()
    expect(empty).toContain('No phases yet')
    expect(empty).toContain(sentence)
    // One New phase, the header's: focus comes back to it after the first create (UI-FRM-14).
    expect(button('New phase', wrapper.get('section').element as HTMLElement)).toBeUndefined()
    await expectNoA11yViolations(wrapper)
  })

  it('says when the project has more phases than the list holds', async () => {
    await mountAt([READER], [ok({ items: [DESIGN], truncated: true })])

    expect(document.body.textContent).toContain('Showing the first 1 phases.')
  })

  describe('New phase', () => {
    it('asks for a name before sending, with focus on it', async () => {
      const post = vi.spyOn(client, 'POST')
      await mountAt([MANAGER], [list([])])
      button('New phase')!.click()
      await flushPromises()

      await submit()

      expect(post).not.toHaveBeenCalled()
      expect(document.activeElement).toBe(field('name'))
      expect(field('name').getAttribute('aria-invalid')).toBe('true')
    })

    it('creates the phase with what was filled in, then lists it and says so', async () => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(read(TEST))
      const { get } = await mountAt([MANAGER], [list([DESIGN]), list([DESIGN, TEST])])
      button('New phase')!.click()
      await flushPromises()
      expect(dialog()!.querySelector('h2')!.textContent).toBe('New phase')
      await expectNoA11yViolations(dialog()!)

      await type('name', '  Test  ')
      await type('start_date', '2026-05-04')
      await type('baseline_end', '2026-06-26')
      await submit()

      expect(post).toHaveBeenCalledWith('/api/projects/{key}/phases', {
        params: { path: { key: 'ERP' } },
        body: {
          name: '  Test  ',
          start_date: '2026-05-04',
          baseline_end: '2026-06-26',
          status: 'planned',
        },
      })
      expect(dialog()).toBeNull()
      expect(phaseLists(get)).toHaveLength(2)
      expect(names()).toEqual(['Design', 'Test'])
      await vi.waitFor(() => expect(document.body.textContent).toContain('Test created.'))
    })

    it('reloads what the user may do after a 403, New phase and the row actions gone', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(
        failed(403, { code: 'forbidden', message: '', details: {} }),
      )
      await mountAt([MANAGER, READER], [list([DESIGN])])
      button('New phase')!.click()
      await flushPromises()
      await type('name', 'Test')

      await submit()

      expect(button('New phase')).toBeUndefined()
      expect(actionsButton('Design')).toBeNull()
    })

    it("shows the server's 422 at its field, with focus there", async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(
        validationFailed([
          {
            loc: ['body', 'end_date'],
            message: 'The end is before the start.',
            type: 'before_start',
          },
        ]),
      )
      await mountAt([MANAGER], [list([])])
      button('New phase')!.click()
      await flushPromises()
      await type('name', 'Test')
      await type('start_date', '2026-05-04')
      await type('end_date', '2026-05-01')

      await submit()

      expect(dialog()).not.toBeNull()
      expect(document.activeElement).toBe(field('end_date'))
      expect(dialog()!.textContent).toContain('The end is before the start.')
    })
  })

  it('says the count after a save, not "Alert dismissed" again', async () => {
    vi.spyOn(client, 'POST').mockResolvedValue(
      failed(404, { code: 'not_found', message: '', details: {} }),
    )
    vi.spyOn(client, 'PATCH').mockResolvedValue(read({ ...DESIGN, name: 'Discovery' }))
    await mountAt(
      [MANAGER],
      [
        list([DESIGN, TEST]),
        list([DESIGN, TEST]),
        list([{ ...DESIGN, name: 'Discovery' }, TEST, BUILD]),
      ],
    )
    await choose('Test', 'Move up')
    document
      .querySelector<HTMLButtonElement>('[role=alert] button[aria-label="Dismiss alert"]')!
      .click()
    await vi.waitFor(() => expect(live()).toContain('Alert dismissed'))

    await choose('Design', 'Edit…')
    await type('name', 'Discovery')
    await submit()

    await vi.waitFor(() => expect(live()).toContain('3 phases'))
    expect(live()).not.toContain('Alert dismissed')
  })

  describe('Edit', () => {
    it('opens filled in, and sends only what changed, a cleared date as null', async () => {
      const patch = vi
        .spyOn(client, 'PATCH')
        .mockResolvedValue(read({ ...DESIGN, status: 'active', end_date: null }))
      await mountAt([MANAGER], [list([DESIGN])])
      await choose('Design', 'Edit…')
      expect(dialog()!.querySelector('h2')!.textContent).toBe('Edit Design')
      expect(field('name').value).toBe('Design')
      expect(field('baseline_end').value).toBe('2026-02-20')

      await type('end_date', '')
      const status = field('status') as unknown as HTMLSelectElement
      status.value = 'active'
      status.dispatchEvent(new Event('change'))
      await submit()

      expect(patch).toHaveBeenCalledWith('/api/projects/{key}/phases/{phase_id}', {
        params: { path: { key: 'ERP', phase_id: 'p-1' } },
        body: { end_date: null, status: 'active' },
      })
      await vi.waitFor(() => expect(document.body.textContent).toContain('Design saved.'))
    })

    it('closes without a request when nothing changed', async () => {
      const patch = vi.spyOn(client, 'PATCH')
      await mountAt([MANAGER], [list([DESIGN])])
      await choose('Design', 'Edit…')

      await submit()

      expect(patch).not.toHaveBeenCalled()
      expect(dialog()).toBeNull()
    })

    it('says the phase is gone when it was deleted meanwhile, and lists what is left', async () => {
      vi.spyOn(client, 'PATCH').mockResolvedValue(
        failed(404, { code: 'not_found', message: '', details: {} }),
      )
      await mountAt([MANAGER], [list([DESIGN, BUILD]), list([BUILD])])
      await choose('Design', 'Edit…')
      await type('name', 'Discovery')

      await submit()

      expect(dialog()).toBeNull()
      const alert = document.querySelector<HTMLElement>('[role=alert]')!
      expect(alert.textContent).toContain("That phase isn't on the Timeline any more.")
      await vi.waitFor(() => expect(document.activeElement).toBe(alert))
      expect(names()).toEqual(['Build'])
    })
  })

  describe('moving a phase (UI-SVR-6)', () => {
    it.each([
      [
        'Design',
        [
          'Edit…',
          'Move to top (already first)',
          'Move up (already first)',
          'Move down',
          'Move to bottom',
          'Delete…',
        ],
      ],
      ['Build', ['Edit…', 'Move to top', 'Move up', 'Move down', 'Move to bottom', 'Delete…']],
      [
        'Test',
        [
          'Edit…',
          'Move to top',
          'Move up',
          'Move down (already last)',
          'Move to bottom (already last)',
          'Delete…',
        ],
      ],
    ])('offers %s the moves, one its place rules out with its reason', async (name, items) => {
      await mountAt([MANAGER], [list([DESIGN, BUILD, TEST])])

      await openMenu(name)

      expect(menuItems()).toEqual(items)
    })

    it.each([
      ['Move up', { before_id: 'p-1' }, 'Test moved up.'],
      ['Move to top', { before_id: 'p-1' }, 'Test moved to the top.'],
    ])('%s sends its neighbor, and focus stays on the moved row', async (label, body, said) => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(read(TEST))
      await mountAt([MANAGER], [list([DESIGN, TEST]), list([TEST, DESIGN])])

      await choose('Test', label)

      expect(post).toHaveBeenCalledWith('/api/projects/{key}/phases/{phase_id}/move', {
        params: { path: { key: 'ERP', phase_id: 'p-3' } },
        body,
      })
      expect(names()).toEqual(['Test', 'Design'])
      expect(document.activeElement).toBe(actionsButton('Test'))
      await vi.waitFor(() => expect(document.body.textContent).toContain(said))
    })

    it.each([
      ['Move down', { after_id: 'p-3' }],
      ['Move to bottom', {}],
    ])('%s sends its place', async (label, body) => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(read(DESIGN))
      await mountAt([MANAGER], [list([DESIGN, TEST]), list([TEST, DESIGN])])

      await choose('Design', label)

      expect(post).toHaveBeenCalledWith('/api/projects/{key}/phases/{phase_id}/move', {
        params: { path: { key: 'ERP', phase_id: 'p-1' } },
        body,
      })
    })

    // Bug: a success still waiting to be said appears beside the next action's failure.
    it('a failed move right after another drops what the first was about to say', async () => {
      vi.spyOn(client, 'POST')
        .mockResolvedValueOnce(read(TEST))
        .mockResolvedValueOnce(failed(500, { code: 'internal_error', message: '', details: {} }))
      await mountAt([MANAGER], [list([DESIGN, TEST]), list([TEST, DESIGN])])
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      await choose('Test', 'Move up')

      await choose('Design', 'Move up')
      await vi.advanceTimersByTimeAsync(ANNOUNCE_DELAY_MS)

      expect(document.querySelector('[role=alert]')).not.toBeNull()
      expect(document.body.textContent).not.toContain('Test moved up.')
    })

    it('says a phase deleted meanwhile is gone, and lists what is left', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(
        failed(404, { code: 'not_found', message: '', details: {} }),
      )
      await mountAt([MANAGER], [list([DESIGN, TEST]), list([DESIGN])])

      await choose('Test', 'Move up')

      expect(names()).toEqual(['Design'])
      const alert = document.querySelector<HTMLElement>('[role=alert]')!
      expect(alert.textContent).toContain("Test isn't on the Timeline any more.")
      expect(document.activeElement).toBe(alert)
    })

    it('reloads the list when its neighbor went meanwhile, and says the Timeline changed', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(
        validationFailed([
          { loc: ['body', 'before_id'], message: 'No such phase.', type: 'not_found' },
        ]),
      )
      await mountAt([MANAGER], [list([DESIGN, TEST]), list([BUILD, TEST])])

      await choose('Test', 'Move up')

      expect(names()).toEqual(['Build', 'Test'])
      expect(document.querySelector('[role=alert]')!.textContent).toContain(
        "Couldn't move Test: the Timeline changed. Try again.",
      )
    })

    it('reloads what the user may do after a 403, the actions gone and the refusal said', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(
        failed(403, { code: 'forbidden', message: '', details: {} }),
      )
      await mountAt([MANAGER, READER], [list([DESIGN, TEST])])

      await choose('Test', 'Move up')

      expect(actionsButton('Test')).toBeNull()
      const alert = document.querySelector<HTMLElement>('[role=alert]')!
      expect(alert.textContent).toContain("You don't have permission to move Test.")
      expect(document.activeElement).toBe(alert)
    })
  })

  describe('dragging a phase (R19.1)', () => {
    // What a drag ends in: PrimeVue's `row-reorder`, `value` the list reordered (as the backlog's).
    async function drop(wrapper: VueWrapper, shown: Phase[], from: number, to: number) {
      const value = [...shown]
      value.splice(to, 0, ...value.splice(from, 1))
      wrapper
        .findComponent(DataTable)
        .vm.$emit('row-reorder', { dragIndex: from, dropIndex: to, value })
      await flushPromises()
    }

    it('gives a manager a handle on every row', async () => {
      await mountAt([MANAGER], [list([DESIGN, BUILD])])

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

    it('a drop moves the phase after its new neighbor, says so, and leaves focus where it was', async () => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(read(DESIGN))
      const { wrapper } = await mountAt(
        [MANAGER],
        [list([DESIGN, BUILD, TEST]), list([BUILD, DESIGN, TEST])],
      )

      const before = document.activeElement
      await drop(wrapper, [DESIGN, BUILD, TEST], 0, 1)

      expect(post).toHaveBeenCalledWith('/api/projects/{key}/phases/{phase_id}/move', {
        params: { path: { key: 'ERP', phase_id: 'p-1' } },
        body: { after_id: 'p-2' },
      })
      expect(names()).toEqual(['Build', 'Design', 'Test'])
      // Not on the row's ⋯ button, whose tooltip would show after a drag (the owner, S4-C19).
      expect(document.activeElement).toBe(before)
      await vi.waitFor(() =>
        expect(document.body.textContent).toContain('Design moved after Build.'),
      )
    })

    it('a drop at the top sends the phase now below it', async () => {
      const post = vi.spyOn(client, 'POST').mockResolvedValue(read(TEST))
      const { wrapper } = await mountAt([MANAGER], [list([DESIGN, TEST]), list([TEST, DESIGN])])

      await drop(wrapper, [DESIGN, TEST], 1, 0)

      expect(post.mock.calls[0]![1]).toMatchObject({ body: { before_id: 'p-1' } })
      await vi.waitFor(() => expect(document.body.textContent).toContain('Test moved to the top.'))
    })

    it('a drop onto its own place sends nothing', async () => {
      const post = vi.spyOn(client, 'POST')
      const { wrapper } = await mountAt([MANAGER], [list([DESIGN, TEST])])

      await drop(wrapper, [DESIGN, TEST], 1, 1)

      expect(post).not.toHaveBeenCalled()
    })

    it('a drop the list has changed under reloads it and says so, as the menu does', async () => {
      vi.spyOn(client, 'POST').mockResolvedValue(
        validationFailed([
          { loc: ['body', 'after_id'], message: 'No such phase.', type: 'not_found' },
        ]),
      )
      const { wrapper } = await mountAt([MANAGER], [list([DESIGN, TEST]), list([BUILD, TEST])])

      await drop(wrapper, [DESIGN, TEST], 0, 1)

      expect(names()).toEqual(['Build', 'Test'])
      expect(document.querySelector('[role=alert]')!.textContent).toContain(
        "Couldn't move Design: the Timeline changed. Try again.",
      )
      await expectNoA11yViolations(wrapper)
    })
  })

  describe('Delete', () => {
    it('asks first, then deletes, says so, and focus goes to the row now in its place', async () => {
      const del = vi.spyOn(client, 'DELETE').mockResolvedValue(noContent())
      await mountAt([MANAGER], [list([DESIGN, BUILD, TEST]), list([DESIGN, TEST])])

      await choose('Build', 'Delete…')
      expect(dialog()!.querySelector('h2')!.textContent).toBe('Delete Build?')
      expect(dialog()!.textContent).toContain("Build is deleted for good. It can't be restored.")
      await expectNoA11yViolations(dialog()!)
      button('Delete phase', dialog()!)!.click()
      await flushPromises()

      expect(del).toHaveBeenCalledWith('/api/projects/{key}/phases/{phase_id}', {
        params: { path: { key: 'ERP', phase_id: 'p-2' } },
      })
      expect(names()).toEqual(['Design', 'Test'])
      expect(document.activeElement).toBe(actionsButton('Test'))
      await vi.waitFor(() => expect(document.body.textContent).toContain('Build deleted.'))
    })

    it('sends nothing when cancelled', async () => {
      const del = vi.spyOn(client, 'DELETE')
      await mountAt([MANAGER], [list([DESIGN])])

      await choose('Design', 'Delete…')
      button('Cancel', dialog()!)!.click()
      await flushPromises()

      expect(del).not.toHaveBeenCalled()
      expect(cells()).toHaveLength(1)
    })

    it('says why a phase with tasks stays, and its dismiss goes back to its row', async () => {
      vi.spyOn(client, 'DELETE').mockResolvedValue(
        validationFailed([
          { loc: ['path', 'phase_id'], message: 'Tasks are in this phase.', type: 'in_use' },
        ]),
      )
      await mountAt([MANAGER], [list([DESIGN])])

      await choose('Design', 'Delete…')
      button('Delete phase', dialog()!)!.click()
      await flushPromises()

      expect(names()).toEqual(['Design'])
      const alert = document.querySelector<HTMLElement>('[role=alert]')!
      expect(alert.textContent).toContain(
        "Couldn't delete Design: tasks are still in it, any in the Trash included. Change their Phase first, restoring any in the Trash to change it.",
      )
      alert.querySelector<HTMLButtonElement>('button[aria-label="Dismiss alert"]')!.click()
      await flushPromises()
      expect(document.activeElement).toBe(actionsButton('Design'))
      await vi.waitFor(() => expect(live()).toContain('Alert dismissed'))
    })
  })
})
