import { flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { client } from '@/api/client'
import type { components } from '@/api/schema'
import { AVAILABILITY_DELAY_MS } from '@/composables/useAvailability'
import { useCurrentUserStore } from '@/stores/currentUser'
import { expectNoA11yViolations } from '@/test/a11y'
import { ACME, failed, me, ok, validationFailed } from '@/test/api'
import { stubDialog } from '@/test/overlay'
import { choosePerson, typeInPicker } from '@/test/picker'
import { project } from '@/test/projects'
import { testRouter } from '@/test/router'
import { listPage } from '@/test/workspace'

import CreateProjectDialog from './CreateProjectDialog.vue'

type Action = components['schemas']['Action']

const ME = me().user
// `github` as though its slice had shipped, so a recommended module that has and one that hasn't
// can be told apart (DL-136).
const GUIDANCE: components['schemas']['ModuleGuidance'] = {
  modules: [
    { module: 'sprints', note: 'Plan work in sprints.', available: false },
    { module: 'github', note: 'Link pull requests.', available: true },
    { module: 'raid', note: 'Track risks and issues.', available: false },
  ],
  types: [
    { type: 'software', recommended: ['sprints', 'github'] },
    { type: 'erp', recommended: ['raid'] },
    { type: 'general', recommended: [] },
  ],
}

function candidate(
  name: string,
  overrides: Partial<components['schemas']['MemberCandidate']> = {},
): components['schemas']['MemberCandidate'] {
  const handle = name.toLowerCase().split(' ')[0]!
  return {
    user_id: `u-${handle}`,
    email: `${handle}@acme.example`,
    username: handle,
    name,
    ...overrides,
  }
}

// As shipped today: no module has.
const NONE_SHIPPED: typeof GUIDANCE = {
  ...GUIDANCE,
  modules: GUIDANCE.modules.map((m) => ({ ...m, available: false })),
}

async function openDialog(allowed: Action[] = ['project.create'], guidance = GUIDANCE) {
  useCurrentUserStore().me = me()
  const get = vi.spyOn(client, 'GET').mockImplementation(((path: string) => {
    if (path === '/api/module-guidance') return Promise.resolve(ok(guidance))
    // The org's active members and the workspace's active staff (DL-152): the server filters.
    if (path === '/api/orgs/{org_id}/first-admin-candidates')
      return Promise.resolve(
        ok(
          listPage([
            candidate('Ann Lee'),
            candidate('Casey Cole', { user_id: ME.id }),
            candidate('Sam Staff'),
          ]),
        ),
      )
    return Promise.resolve(ok({ available: false, problem: 'invalid_characters' }))
  }) as never)
  const post = vi.spyOn(client, 'POST').mockResolvedValue(ok(project({ key: 'INV' }), 201))
  const router = await testRouter('/acme/projects')
  const wrapper = mount(CreateProjectDialog, {
    props: { org: { ...ACME, allowed_actions: allowed } },
    global: { plugins: [router, PrimeVue] },
    attachTo: document.body,
  })
  await wrapper.vm.open()
  await flushPromises()
  return { wrapper, get, post, router }
}

type Wrapper = Awaited<ReturnType<typeof openDialog>>['wrapper']

/** The body of the first create request. */
const sent = (post: Awaited<ReturnType<typeof openDialog>>['post']) =>
  (post.mock.calls[0] as unknown as [string, { body: Record<string, unknown> }])[1].body

async function fill(wrapper: Wrapper) {
  await wrapper.get('#create-project-name').setValue('Invoicing')
  await wrapper.get('#create-project-key').setValue('inv')
}

async function submit(wrapper: Wrapper) {
  await wrapper.get('form').trigger('submit')
  await flushPromises()
}

const moduleBox = (wrapper: Wrapper, value: string) =>
  wrapper.get<HTMLInputElement>(`input[type=checkbox][value=${value}]`)

beforeEach(() => {
  setActivePinia(createPinia())
  stubDialog()
})
afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  // A failed fake-timer test would otherwise leave them for the next.
  vi.useRealTimers()
})

describe('CreateProjectDialog', () => {
  it("creates the project with the type's recommended modules that have shipped, and opens it", async () => {
    const { wrapper, post, router } = await openDialog()
    await fill(wrapper)

    await submit(wrapper)

    expect(post).toHaveBeenCalledWith('/api/orgs/{org_id}/projects', {
      params: { path: { org_id: ACME.id } },
      body: {
        name: 'Invoicing',
        key: 'inv',
        type: 'software',
        enabled_modules: ['github'],
        restriction_level: null,
        restriction_categories: [],
      },
    })
    expect(router.currentRoute.value.fullPath).toBe('/acme/projects/INV')
  })

  // The handoff's Package 4 item 5: a list of modules none can turn on asks nothing. Bug: the
  // disabled list shown anyway, or modules sent that the server would refuse.
  it('offers no module choice until a module has shipped, and creates with none', async () => {
    const { wrapper, post } = await openDialog(['project.create'], NONE_SHIPPED)
    await fill(wrapper)

    expect(wrapper.findAll('legend').map((l) => l.text())).not.toContain('Modules')
    expect(wrapper.text()).not.toContain('Not available yet')
    expect(wrapper.text()).toContain(
      'Picks the labels and the template new requirements start from; it can be changed later.',
    )
    await submit(wrapper)
    expect(sent(post)).toMatchObject({ type: 'software', enabled_modules: [] })
    await expectNoA11yViolations(document.body)
  })

  it("lists the modules with their notes; one that hasn't shipped is a disabled checkbox, not available yet (DL-136)", async () => {
    const { wrapper } = await openDialog()

    // With a module shipped, the type's help speaks of its modules (DL-402).
    expect(wrapper.text()).toContain(
      'Picks the labels and the recommended modules; it can be changed later.',
    )
    const legend = wrapper.findAll('legend').find((l) => l.text() === 'Modules')!
    const modules = legend.element.parentElement!
    expect(modules.querySelectorAll('input[type=checkbox]')).toHaveLength(3)
    const text = modules.textContent!.replace(/\s+/g, ' ')
    expect(text).toContain('Sprints · Recommended for Software · Not available yet')
    expect(text).toContain('Plan work in sprints.')
    expect(text).toContain('RAID log · Not available yet')
    expect(moduleBox(wrapper, 'sprints').element.disabled).toBe(true)
    expect(moduleBox(wrapper, 'raid').element.disabled).toBe(true)
    expect(moduleBox(wrapper, 'github').element.disabled).toBe(false)
    // The reason is in the box's own label, so its name: no description repeats it.
    expect(moduleBox(wrapper, 'sprints').element.labels![0]!.textContent).toContain(
      'Not available yet',
    )
    expect(moduleBox(wrapper, 'sprints').attributes('aria-describedby')).toBeUndefined()
    await expectNoA11yViolations(wrapper)
  })

  it("follows the new type's recommendations until the modules are edited", async () => {
    const { wrapper, post } = await openDialog()
    await fill(wrapper)

    await wrapper.get('#create-project-type').setValue('general')
    expect(moduleBox(wrapper, 'github').element.checked).toBe(false)
    await wrapper.get('#create-project-type').setValue('software')
    expect(moduleBox(wrapper, 'github').element.checked).toBe(true)
    await moduleBox(wrapper, 'github').setValue(false)
    await wrapper.get('#create-project-type').setValue('general')
    await wrapper.get('#create-project-type').setValue('software')
    await submit(wrapper)

    expect(sent(post)).toMatchObject({ type: 'software', enabled_modules: [] })
  })

  it("checks the key live against the org's endpoint, in the key's words", async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    const { wrapper, get } = await openDialog()

    await wrapper.get('#create-project-key').setValue('in-v')
    await vi.advanceTimersByTimeAsync(AVAILABILITY_DELAY_MS)

    expect(get).toHaveBeenCalledWith('/api/orgs/{org_id}/project-key-availability', {
      params: { path: { org_id: ACME.id }, query: { key: 'IN-V' } },
    })
    expect(wrapper.text()).toContain('Key may use only letters and digits')
    vi.useRealTimers()
  })

  it('asks for the name and key first, focusing the first empty one', async () => {
    const { wrapper, post } = await openDialog()

    await submit(wrapper)

    expect(post).not.toHaveBeenCalled()
    expect(document.activeElement?.id).toBe('create-project-name')
  })

  it("shows the server's 422 under the key and focuses it", async () => {
    const { wrapper, post } = await openDialog()
    post.mockResolvedValue(
      validationFailed([{ loc: ['body', 'key'], message: 'That key is taken.', type: 'taken' }]),
    )
    await fill(wrapper)

    await submit(wrapper)

    expect(wrapper.get('#create-project-key-error').text()).toBe('That key is taken.')
    expect(document.activeElement?.id).toBe('create-project-key')
  })

  it('offers no first-admin choice without project.assign_first_admin', async () => {
    const { wrapper } = await openDialog(['project.create'])

    expect(wrapper.find('input[name="create-project-first-admin"]').exists()).toBe(false)
    expect(wrapper.find('#create-project-first-admin-id').exists()).toBe(false)
  })

  it('starts the first admin on Me, sending no first_admin_id (DL-422)', async () => {
    const { wrapper, post } = await openDialog(['project.create', 'project.assign_first_admin'])
    const radios = wrapper.findAll<HTMLInputElement>('input[name="create-project-first-admin"]')

    expect(radios.map((r) => r.element.closest('label')!.textContent!.trim())).toEqual([
      'Me (Casey Cole)',
      'Someone else',
    ])
    expect(radios[0]!.element.checked).toBe(true)
    expect(wrapper.find('#create-project-first-admin-id').exists()).toBe(false)
    await fill(wrapper)
    await submit(wrapper)

    expect(sent(post)).not.toHaveProperty('first_admin_id')
  })

  it('searches the candidates other than you under Someone else, and names the one chosen', async () => {
    const { wrapper, get, post } = await openDialog([
      'project.create',
      'project.assign_first_admin',
    ])
    await fill(wrapper)
    await wrapper.get('input[name="create-project-first-admin"][value="other"]').setValue(true)

    await typeInPicker('create-project-first-admin-id', 'a')

    expect(get).toHaveBeenCalledWith('/api/orgs/{org_id}/first-admin-candidates', {
      params: { path: { org_id: ACME.id }, query: { limit: 20, offset: 0, q: 'a' } },
    })
    expect(wrapper.findAll('[role="option"]').map((o) => o.text())).toEqual([
      'Ann Lee (ann@acme.example)',
      'Sam Staff (sam@acme.example)',
    ])
    await choosePerson('create-project-first-admin-id', 'ann')
    await submit(wrapper)

    expect(sent(post)).toMatchObject({ first_admin_id: 'u-ann' })
    await expectNoA11yViolations(wrapper)
  })

  it('sends no first_admin_id once back on Me, though someone was chosen under Someone else', async () => {
    // Bug: the chosen person made first admin and lead while the dialog says Me.
    const { wrapper, post } = await openDialog(['project.create', 'project.assign_first_admin'])
    await fill(wrapper)
    await wrapper.get('input[name="create-project-first-admin"][value="other"]').setValue(true)
    await choosePerson('create-project-first-admin-id', 'ann')

    await wrapper.get('input[name="create-project-first-admin"][value="me"]').setValue(true)
    await submit(wrapper)

    expect(sent(post)).not.toHaveProperty('first_admin_id')
  })

  it('reloads /me when the first-admin search is refused (UI-FRM-7)', async () => {
    const { wrapper, get } = await openDialog(['project.create', 'project.assign_first_admin'])
    await wrapper.get('input[name="create-project-first-admin"][value="other"]').setValue(true)
    get.mockImplementation(((path: string) =>
      Promise.resolve(
        path === '/api/auth/me'
          ? ok(me())
          : failed(403, { code: 'forbidden', message: '', details: {} }),
      )) as never)

    await typeInPicker('create-project-first-admin-id', 'ann')

    expect(get).toHaveBeenCalledWith('/api/auth/me')
  })

  it('asks for the person under Someone else before sending, focusing the picker', async () => {
    const { wrapper, post } = await openDialog(['project.create', 'project.assign_first_admin'])
    await fill(wrapper)
    await wrapper.get('input[name="create-project-first-admin"][value="other"]').setValue(true)

    await submit(wrapper)

    expect(post).not.toHaveBeenCalled()
    expect(wrapper.get('#create-project-first-admin-id-error').text()).toBe('This is required.')
    expect(document.activeElement?.id).toBe('create-project-first-admin-id')
  })

  it("doesn't offer export control (DL-133)", async () => {
    const { wrapper } = await openDialog()

    expect(wrapper.find('input[type=checkbox][value=export_controlled]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Export-controlled')
  })

  // R0k.1, DL-485: nor by a group with nothing in it.
  it('no categories are offered', async () => {
    const { wrapper } = await openDialog()

    const legends = wrapper.findAll('legend').map((l) => l.text())
    expect(legends).toContain('Restriction')
    expect(legends).not.toContain('Categories')
    expect(wrapper.text()).not.toMatch(/Financial|Proprietary|Personal data/)
    await expectNoA11yViolations(document.body)
  })

  it('sends a level, and no category, without any confirmation when not export-controlled', async () => {
    const { wrapper, post } = await openDialog()
    await fill(wrapper)

    await wrapper.get('input[type=radio][value=confidential]').setValue(true)
    await submit(wrapper)

    const body = sent(post)
    expect(body).toMatchObject({
      restriction_level: 'confidential',
      restriction_categories: [],
    })
    expect('export_control_confirmed' in body).toBe(false)
    expect('confirmed_member_ids' in body).toBe(false)
  })

  it("shows each level's description beside it (design-doc §3.1)", async () => {
    const { wrapper } = await openDialog()

    const legend = wrapper.findAll('legend').find((l) => l.text() === 'Restriction')!
    const text = legend.element.parentElement!.textContent
    expect(text).toContain('None')
    expect(text).toContain('Not yet restricted; treated like Internal for every rule.')
    expect(text).toContain('Confidential')
    // DL-134 removed Restricted.
    expect(wrapper.findAll('input[type=radio]').map((r) => r.attributes('value'))).toEqual([
      '',
      'internal',
      'confidential',
    ])
  })

  // The form has no such field (S5-C0k). Bug: the 422 matched to a field that isn't there, so
  // nothing says why the project wasn't created.
  it('shows a categories 422 in the alert, focused', async () => {
    const { wrapper, post } = await openDialog()
    post.mockResolvedValue(
      validationFailed([
        { loc: ['body', 'restriction_categories'], message: 'Not a category.', type: 'enum' },
      ]),
    )
    await fill(wrapper)

    await submit(wrapper)

    const alert = wrapper.find('[role=alert]')
    expect(alert.exists() && alert.text()).toContain('Not a category.')
    expect(document.activeElement?.closest('[role=alert]')).not.toBeNull()
  })

  it('on a 403, says so and reloads /me, so New project goes if it must (UI-FRM-7)', async () => {
    const { wrapper, post, get } = await openDialog()
    post.mockResolvedValue(failed(403, { code: 'forbidden', message: 'Forbidden.', details: {} }))
    await fill(wrapper)

    await submit(wrapper)

    expect(wrapper.find('[role=alert]').exists()).toBe(true)
    expect(get).toHaveBeenCalledWith('/api/auth/me')
  })

  it("doesn't reload /me on a 422, only on a 403", async () => {
    const { wrapper, post, get } = await openDialog()
    post.mockResolvedValue(
      validationFailed([{ loc: ['body', 'key'], message: 'That key is taken.', type: 'taken' }]),
    )
    await fill(wrapper)

    await submit(wrapper)

    expect(get).not.toHaveBeenCalledWith('/api/auth/me')
  })

  it('on a network failure, Retry focuses Create project before trying again (UI-FRM-7)', async () => {
    const { wrapper, post } = await openDialog()
    post.mockResolvedValueOnce(failed(503, { code: 'network_error', message: '', details: {} }))
    await fill(wrapper)
    await submit(wrapper)
    let focusedAtRetry: Element | null = null
    post.mockImplementation((() => {
      focusedAtRetry = document.activeElement
      return new Promise(() => {})
    }) as never)

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Retry')!
      .trigger('click')

    expect(focusedAtRetry).toBe(wrapper.get('button[type=submit]').element)
  })
})
