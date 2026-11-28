import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createPinia, setActivePinia } from 'pinia'

import { client } from '@/api/client'
import { expectNoA11yViolations } from '@/test/a11y'
import { failed, me, ok, PASSWORD_POLICY, validationFailed } from '@/test/api'
import { stubDialog } from '@/test/overlay'
import { choosePerson, typeInPicker } from '@/test/picker'
import { listPage } from '@/test/workspace'
import { AVAILABILITY_DELAY_MS } from '@/composables/useAvailability'

import CreateOrgDialog from './CreateOrgDialog.vue'

const ANN = {
  id: 'u-ann',
  name: 'Ann Lee',
  email: 'ann@acme.example',
  username: 'ann',
  is_active: true,
  is_system_admin: false,
  allowed_actions: [],
}

async function openDialog() {
  const get = vi.spyOn(client, 'GET').mockImplementation(((path: string) => {
    if (path.endsWith('/users')) return Promise.resolve(ok(listPage([ANN])))
    if (path === '/api/auth/password-policy') return Promise.resolve(ok(PASSWORD_POLICY))
    if (path === '/api/auth/me') return Promise.resolve(ok(me()))
    return Promise.resolve(ok({ available: true, problem: null }))
  }) as never)
  const wrapper = mount(CreateOrgDialog, {
    props: { workspaceId: 'ws' },
    global: { plugins: [PrimeVue] },
    attachTo: document.body,
  })
  await wrapper.vm.open()
  await flushPromises()
  return { wrapper, get }
}

async function fillOrg(wrapper: Awaited<ReturnType<typeof openDialog>>['wrapper']) {
  await wrapper.get('#org-name').setValue('Initech')
  await wrapper.get('#org-slug').setValue('initech')
}

async function submit(wrapper: Awaited<ReturnType<typeof openDialog>>['wrapper']) {
  await wrapper.get('form').trigger('submit')
  await flushPromises()
}

beforeEach(() => {
  setActivePinia(createPinia())
  stubDialog()
})
afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})
// Registered after the clean-up above, so it runs first: a dialog left mounted would make its
// delayed requests during the next test.
enableAutoUnmount(afterEach)

describe('CreateOrgDialog', () => {
  it("searches the workspace's people for the first owner (DL-422)", async () => {
    const { wrapper, get } = await openDialog()
    expect(document.activeElement?.id).toBe('org-name')

    await choosePerson('org-owner-id', 'ann')

    expect(get).toHaveBeenCalledWith('/api/workspaces/{workspace_id}/users', {
      params: {
        path: { workspace_id: 'ws' },
        query: { limit: 20, offset: 0, sort: 'name', q: 'ann' },
      },
    })
    expect(wrapper.get<HTMLInputElement>('#org-owner-id').element.value).toBe(
      'Ann Lee (ann@acme.example)',
    )
    await expectNoA11yViolations(wrapper)
  })

  it('sends the chosen owner as owner_id', async () => {
    const post = vi.spyOn(client, 'POST').mockResolvedValue(ok({}, 201))
    const { wrapper } = await openDialog()
    await fillOrg(wrapper)
    await choosePerson('org-owner-id', 'ann')

    await submit(wrapper)

    expect(post).toHaveBeenCalledWith('/api/workspaces/{workspace_id}/orgs', {
      params: { path: { workspace_id: 'ws' } },
      body: { name: 'Initech', slug: 'initech', owner_id: 'u-ann' },
    })
  })

  it('reloads /me when the owner search is refused (UI-FRM-7)', async () => {
    const { get } = await openDialog()
    get.mockImplementation(((path: string) =>
      Promise.resolve(
        path === '/api/auth/me'
          ? ok(me())
          : failed(403, { code: 'forbidden', message: '', details: {} }),
      )) as never)

    await typeInPicker('org-owner-id', 'ann')

    expect(get).toHaveBeenCalledWith('/api/auth/me')
  })

  it('asks for the owner when none is chosen, sending nothing', async () => {
    const post = vi.spyOn(client, 'POST')
    const { wrapper } = await openDialog()
    await fillOrg(wrapper)

    await submit(wrapper)

    expect(post).not.toHaveBeenCalled()
    expect(wrapper.get('#org-owner-id-error').text()).toBe('This is required.')
    expect(document.activeElement?.id).toBe('org-owner-id')
  })

  it('creates the org with a new account as owner, then shows its password once', async () => {
    const post = vi.spyOn(client, 'POST').mockResolvedValue(ok({}, 201))
    const { wrapper } = await openDialog()
    await fillOrg(wrapper)
    await wrapper.get('input[value=new]').setValue(true)
    await wrapper.get('#org-owner-email').setValue('ben@initech.example')
    await wrapper.get('#org-owner-name').setValue('Ben Ito')
    await wrapper.get('#org-owner-username').setValue('ben-ito')
    await wrapper.get('#org-owner-password').setValue('fake-fake-fake-01')

    await submit(wrapper)

    expect(post).toHaveBeenCalledWith('/api/workspaces/{workspace_id}/orgs', {
      params: { path: { workspace_id: 'ws' } },
      body: {
        name: 'Initech',
        slug: 'initech',
        new_owner: {
          email: 'ben@initech.example',
          name: 'Ben Ito',
          username: 'ben-ito',
          password: 'fake-fake-fake-01',
        },
      },
    })
    expect(wrapper.get('output').text()).toBe('fake-fake-fake-01')
    const done = document.activeElement as HTMLElement
    expect(done.textContent?.trim()).toBe('Done')
    // What was done and the warning are read with Done (DL-118).
    const ids = done.getAttribute('aria-describedby')!.split(' ')
    expect(ids.map((id) => wrapper.get(`#${id}`).text())).toEqual([
      'Initech is created, with Ben Ito as its owner.',
      'This password is shown once. Give it to the user; they must change it at first sign-in.',
    ])
  })

  it.each([
    [['body', 'new_owner', 'email'], '#org-owner-email'],
    // A race reports a taken email on the bare field (TD-25): it's still the owner's.
    [['body', 'email'], '#org-owner-email'],
    [['body', 'new_owner', 'name'], '#org-owner-name'],
  ])('shows the error at %o under the owner field %s', async (loc, field) => {
    vi.spyOn(client, 'POST').mockResolvedValue(
      validationFailed([{ loc, message: 'Not that one.', type: 'taken' }]),
    )
    const { wrapper } = await openDialog()
    await fillOrg(wrapper)
    await wrapper.get('input[value=new]').setValue(true)
    await wrapper.get('#org-owner-email').setValue('ben@initech.example')
    await wrapper.get('#org-owner-name').setValue('Ben Ito')
    await wrapper.get('#org-owner-username').setValue('ben-ito')

    await submit(wrapper)

    expect(wrapper.get(`${field}-error`).text()).toBe('Not that one.')
    expect(wrapper.find('#org-name-error').exists()).toBe(false)
    expect(document.activeElement?.id).toBe(field.slice(1))
  })

  it("shows the org's own name error under its name", async () => {
    vi.spyOn(client, 'POST').mockResolvedValue(
      validationFailed([{ loc: ['body', 'slug'], message: 'That slug is taken.', type: 'taken' }]),
    )
    const { wrapper } = await openDialog()
    await fillOrg(wrapper)
    await choosePerson('org-owner-id', 'ann')

    await submit(wrapper)

    expect(wrapper.get('#org-slug-error').text()).toBe('That slug is taken.')
    expect(document.activeElement?.id).toBe('org-slug')
  })

  it('reloads /me after a 403, so what the user may do follows (UI-FRM-7)', async () => {
    const { wrapper, get } = await openDialog()
    vi.spyOn(client, 'POST').mockResolvedValue(
      failed(403, { code: 'forbidden', message: '', details: {} }),
    )
    await fillOrg(wrapper)
    await choosePerson('org-owner-id', 'ann')

    await submit(wrapper)

    expect(wrapper.get('[role="alert"]').text()).toContain("You don't have permission")
    expect(get).toHaveBeenCalledWith('/api/auth/me')
  })

  it('returns focus to Create organization when its alert is dismissed (UI-FBK-13)', async () => {
    const { wrapper } = await openDialog()
    vi.spyOn(client, 'POST').mockResolvedValue(
      failed(503, { code: 'network_error', message: '', details: {} }),
    )
    await fillOrg(wrapper)
    await choosePerson('org-owner-id', 'ann')
    await submit(wrapper)

    await wrapper.get('button[aria-label="Dismiss alert"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(document.activeElement?.textContent?.trim()).toBe('Create organization')
  })

  it("keeps the admin's own username across the owner switch, and follows the name again once reopened", async () => {
    const { wrapper, get } = await openDialog()
    const answer = get.getMockImplementation() as unknown as (...args: unknown[]) => unknown
    get.mockImplementation(((path: string, init?: { params?: { query?: { name?: string } } }) =>
      init?.params?.query?.name
        ? Promise.resolve(ok({ suggestion: 'ben-q-ito' }))
        : answer(path, init)) as never)
    await wrapper.get('input[value=new]').setValue(true)
    await wrapper.get('#org-owner-username').setValue('bito')
    await wrapper.get('input[value=existing]').setValue(true)
    await wrapper.get('input[value=new]').setValue(true)
    vi.useFakeTimers()

    await wrapper.get('#org-owner-name').setValue('Ben Q Ito')
    await vi.advanceTimersByTimeAsync(AVAILABILITY_DELAY_MS)
    expect(wrapper.get<HTMLInputElement>('#org-owner-username').element.value).toBe('bito')

    vi.useRealTimers()
    await wrapper.vm.open()
    await flushPromises()
    await wrapper.get('input[value=new]').setValue(true)
    vi.useFakeTimers()
    await wrapper.get('#org-owner-name').setValue('Ben Q Ito')
    await vi.advanceTimersByTimeAsync(AVAILABILITY_DELAY_MS)
    vi.useRealTimers()
    await flushPromises()
    expect(wrapper.get<HTMLInputElement>('#org-owner-username').element.value).toBe('ben-q-ito')
  })

  it('asks for no username suggestion once the dialog is gone', async () => {
    const { wrapper, get } = await openDialog()
    await wrapper.get('input[value=new]').setValue(true)
    vi.useFakeTimers()
    await wrapper.get('#org-owner-name').setValue('Ben Ito')

    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(AVAILABILITY_DELAY_MS)
    vi.useRealTimers()

    expect(get).not.toHaveBeenCalledWith(
      '/api/workspaces/{workspace_id}/user-check',
      expect.objectContaining({ params: expect.objectContaining({ query: { name: 'Ben Ito' } }) }),
    )
  })
})
