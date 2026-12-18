import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError, client } from '@/api/client'
import { AVAILABILITY_DELAY_MS } from '@/composables/useAvailability'
import { expectNoA11yViolations } from '@/test/a11y'
import { ok, PASSWORD_POLICY } from '@/test/api'
import { stubDialog } from '@/test/overlay'

import AddPersonDialog from './AddPersonDialog.vue'
import { fakeRoster, invalid } from './fakeRoster'

/** The user check answers `exists` for an email and `suggestion` for a name. */
function userCheck(exists: boolean, suggestion: string | null = 'jane-doe') {
  return vi.spyOn(client, 'GET').mockImplementation(((
    path: string,
    init: { params: { query?: Record<string, string> } },
  ) => {
    const query = init?.params?.query ?? {}
    if (path === '/api/auth/password-policy') return Promise.resolve(ok(PASSWORD_POLICY))
    if ('email' in query) return Promise.resolve(ok({ email: query.email, exists }))
    if ('name' in query) return Promise.resolve(ok({ suggestion }))
    return Promise.resolve(ok({ available: true, problem: null }))
  }) as never)
}

async function openDialog(overrides: Partial<ReturnType<typeof fakeRoster>> = {}) {
  const roster = { ...fakeRoster(), ...overrides }
  const wrapper = mount(AddPersonDialog, { props: { roster }, attachTo: document.body })
  await wrapper.vm.open()
  await flushPromises()
  return { wrapper, roster }
}

async function continueWith(
  wrapper: Awaited<ReturnType<typeof openDialog>>['wrapper'],
  email: string,
) {
  await wrapper.get('#add-email').setValue(email)
  await wrapper.get('form').trigger('submit')
  await flushPromises()
}

const button = (wrapper: Awaited<ReturnType<typeof openDialog>>['wrapper'], text: string) =>
  wrapper.findAll('button').find((b) => b.text() === text)!

beforeEach(stubDialog)
afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  vi.useRealTimers()
})
// Registered after the clean-up above, so it runs first: a dialog left mounted would make its
// delayed requests during the next test.
enableAutoUnmount(afterEach)

describe('AddPersonDialog: email first (UI-FRM-13, DL-66)', () => {
  it("defaults a project's role to Member, not its lowest, Viewer (S3-C0l)", async () => {
    const { wrapper } = await openDialog({
      roles: [
        { value: 'admin', label: 'Admin' },
        { value: 'member', label: 'Member' },
        { value: 'viewer', label: 'Viewer' },
      ],
    })

    expect(wrapper.get<HTMLSelectElement>('#add-role').element.value).toBe('member')
  })

  it('asks for the email and role first, role defaulting to Member', async () => {
    const { wrapper } = await openDialog()

    expect(wrapper.get('h2').text()).toBe('Add member')
    expect(document.activeElement?.id).toBe('add-email')
    expect(wrapper.get<HTMLSelectElement>('#add-role').element.value).toBe('member')
    await expectNoA11yViolations(wrapper)
  })

  it('confirms by the email alone when an account exists, then adds them', async () => {
    userCheck(true)
    const { wrapper, roster } = await openDialog()

    await continueWith(wrapper, 'ann@acme.example')

    expect(wrapper.text()).toContain('An account already exists for ann@acme.example. Add them?')
    // A confirmation step starts on Back (DL-117).
    expect(document.activeElement?.textContent?.trim()).toBe('Back')
    await button(wrapper, 'Add member').trigger('click')
    await flushPromises()
    expect(roster.add).toHaveBeenCalledWith('ann@acme.example', 'member', {
      joinOrg: false,
      exportControlConfirmed: false,
      projects: {},
    })
    expect(wrapper.emitted('done')).toEqual([["ann@acme.example added to the workspace's staff."]])
    expect(wrapper.get('dialog').attributes('open')).toBeUndefined()
  })

  it('takes an email the server refuses back to step 1, under the field', async () => {
    userCheck(true)
    const { wrapper, roster } = await openDialog()
    roster.add.mockRejectedValue(
      invalid({
        loc: ['body', 'email'],
        message: 'They are already on the staff.',
        type: 'already_member',
      }),
    )
    await continueWith(wrapper, 'ann@acme.example')

    await button(wrapper, 'Add member').trigger('click')
    await flushPromises()

    expect(wrapper.get('#add-email-error').text()).toBe('They are already on the staff.')
    expect(document.activeElement?.id).toBe('add-email')
  })

  it('goes on to create an account for a new email, keeping the email (3.3.7)', async () => {
    userCheck(false)
    const { wrapper } = await openDialog()

    await continueWith(wrapper, 'new@acme.example')

    expect(button(wrapper, 'Create account')).toBeTruthy()
    // Not shown (R14.6), only read with Name (DL-118).
    expect(wrapper.get('#add-create-what').classes()).toContain('sr-only')
    // Editable here, so a mistyped email is fixed on this step (UI-FRM-13, DL-137).
    expect(wrapper.get<HTMLInputElement>('#add-email').element.value).toBe('new@acme.example')
    expect(document.activeElement?.id).toBe('add-name')
    await expectNoA11yViolations(wrapper)
  })

  it.each(['ann', 'ann@acme', 'ann @acme.example', '@acme.example'])(
    'refuses %s on step 1 before asking the server (UI-FRM-13)',
    async (email) => {
      const get = userCheck(false)
      const { wrapper } = await openDialog()

      await continueWith(wrapper, email)

      expect(wrapper.get('#add-email-error').text()).toBe(
        'Enter an email address like name@example.com.',
      )
      expect(document.activeElement?.id).toBe('add-email')
      expect(get).not.toHaveBeenCalledWith(
        '/api/workspaces/{workspace_id}/user-check',
        expect.objectContaining({ params: expect.objectContaining({ query: { email } }) }),
      )
    },
  )

  it('checks an email changed on step 2 again, creating with the new one', async () => {
    const get = userCheck(false)
    const { wrapper, roster } = await openDialog()
    await continueWith(wrapper, 'nwe@acme.example')
    await wrapper.get('#add-email').setValue('new@acme.example')
    await wrapper.get('#add-name').setValue('Jane Doe')
    await wrapper.get('#add-username').setValue('jane-doe')
    await wrapper.get('#add-password').setValue('fake-fake-fake-01')

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    const checked = get.mock.calls
      .map((call) => (call[1] as { params?: { query?: Record<string, string> } })?.params?.query)
      .filter((query) => query && 'email' in query)
    expect(checked).toEqual([{ email: 'nwe@acme.example' }, { email: 'new@acme.example' }])
    expect(roster.create).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'new@acme.example' }),
      expect.anything(),
    )
  })

  it("goes to the confirm step when step 2's new email is someone's account", async () => {
    const get = userCheck(false)
    const { wrapper, roster } = await openDialog()
    await continueWith(wrapper, 'nwe@acme.example')
    get.mockImplementation(((path: string, init: { params: { query?: Record<string, string> } }) =>
      Promise.resolve(
        ok(
          'email' in (init?.params?.query ?? {})
            ? { email: 'ann@acme.example', exists: true }
            : { available: true, problem: null, suggestion: null },
        ),
      )) as never)
    await wrapper.get('#add-email').setValue('ann@acme.example')
    await wrapper.get('#add-name').setValue('Ann Lee')
    await wrapper.get('#add-username').setValue('ann')
    await wrapper.get('#add-password').setValue('fake-fake-fake-01')

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(roster.create).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('An account already exists for ann@acme.example. Add them?')
    expect(document.activeElement?.textContent?.trim()).toBe('Back')
  })

  it("refuses step 2's email in a bad shape, there, before asking the server", async () => {
    userCheck(false)
    const { wrapper, roster } = await openDialog()
    await continueWith(wrapper, 'new@acme.example')
    await wrapper.get('#add-email').setValue('new@acme')
    await wrapper.get('#add-name').setValue('Jane Doe')
    await wrapper.get('#add-username').setValue('jane-doe')
    await wrapper.get('#add-password').setValue('fake-fake-fake-01')

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(roster.create).not.toHaveBeenCalled()
    expect(wrapper.get('#add-email-error').text()).toBe(
      'Enter an email address like name@example.com.',
    )
    expect(document.activeElement?.id).toBe('add-email')
  })

  it("keeps a create's 422 on the email on step 2, under the field (UI-FRM-13)", async () => {
    userCheck(false)
    const { wrapper, roster } = await openDialog()
    roster.create.mockRejectedValue(
      invalid({ loc: ['body', 'email'], message: 'That email is taken.', type: 'taken' }),
    )
    await continueWith(wrapper, 'new@acme.example')
    await wrapper.get('#add-name').setValue('Jane Doe')
    await wrapper.get('#add-username').setValue('jane-doe')
    await wrapper.get('#add-password').setValue('fake-fake-fake-01')

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(button(wrapper, 'Create account')).toBeTruthy()
    expect(wrapper.get('#add-email-error').text()).toBe('That email is taken.')
    expect(document.activeElement?.id).toBe('add-email')
  })

  it('suggests a username from the name until the admin edits it', async () => {
    userCheck(false, 'jane-doe')
    const { wrapper } = await openDialog()
    await continueWith(wrapper, 'new@acme.example')
    vi.useFakeTimers()

    await wrapper.get('#add-name').setValue('Jane Doe')
    await vi.advanceTimersByTimeAsync(AVAILABILITY_DELAY_MS)
    expect(wrapper.get<HTMLInputElement>('#add-username').element.value).toBe('jane-doe')

    await wrapper.get('#add-username').setValue('jdoe')
    await wrapper.get('#add-name').setValue('Jane Q Doe')
    await vi.advanceTimersByTimeAsync(AVAILABILITY_DELAY_MS)
    expect(wrapper.get<HTMLInputElement>('#add-username').element.value).toBe('jdoe')
  })

  it('asks for no suggestion once the dialog is gone', async () => {
    const get = userCheck(false, 'jane-doe')
    const { wrapper } = await openDialog()
    await continueWith(wrapper, 'new@acme.example')
    vi.useFakeTimers()
    await wrapper.get('#add-name').setValue('Jane Doe')

    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(AVAILABILITY_DELAY_MS)

    expect(get).not.toHaveBeenCalledWith(
      '/api/workspaces/{workspace_id}/user-check',
      expect.objectContaining({ params: expect.objectContaining({ query: { name: 'Jane Doe' } }) }),
    )
  })

  it('drops a suggestion still pending when the admin edits the username meanwhile', async () => {
    userCheck(false, 'jane-doe')
    const { wrapper } = await openDialog()
    await continueWith(wrapper, 'new@acme.example')
    vi.useFakeTimers()

    await wrapper.get('#add-name').setValue('Jane Doe')
    await wrapper.get('#add-username').setValue('jd')
    await vi.advanceTimersByTimeAsync(AVAILABILITY_DELAY_MS)

    expect(wrapper.get<HTMLInputElement>('#add-username').element.value).toBe('jd')
  })

  it("keeps the admin's own username after Back and Continue, whatever the name becomes", async () => {
    userCheck(false, 'jane-q-doe')
    const { wrapper } = await openDialog()
    await continueWith(wrapper, 'new@acme.example')
    await wrapper.get('#add-name').setValue('Jane Doe')
    await wrapper.get('#add-username').setValue('jdoe')
    await button(wrapper, 'Back').trigger('click')
    await flushPromises()
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    vi.useFakeTimers()

    await wrapper.get('#add-name').setValue('Jane Q Doe')
    await vi.advanceTimersByTimeAsync(AVAILABILITY_DELAY_MS)

    expect(wrapper.get<HTMLInputElement>('#add-username').element.value).toBe('jdoe')
  })

  it('follows the name again once reopened, after a username was typed the time before', async () => {
    userCheck(false, 'jane-doe')
    const { wrapper } = await openDialog()
    await continueWith(wrapper, 'new@acme.example')
    await wrapper.get('#add-username').setValue('jdoe')

    await wrapper.vm.open()
    await flushPromises()
    await continueWith(wrapper, 'new@acme.example')
    vi.useFakeTimers()
    await wrapper.get('#add-name').setValue('Jane Doe')
    await vi.advanceTimersByTimeAsync(AVAILABILITY_DELAY_MS)

    expect(wrapper.get<HTMLInputElement>('#add-username').element.value).toBe('jane-doe')
  })

  it('creates the account with the role, then shows the temporary password once', async () => {
    userCheck(false)
    const { wrapper, roster } = await openDialog()
    await wrapper.get('#add-role').setValue('admin')
    await continueWith(wrapper, 'new@acme.example')
    await wrapper.get('#add-name').setValue('Jane Doe')
    await wrapper.get('#add-username').setValue('jane-doe')
    await wrapper.get('#add-password').setValue('fake-fake-fake-01')

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(roster.create).toHaveBeenCalledWith(
      {
        email: 'new@acme.example',
        role: 'admin',
        name: 'Jane Doe',
        username: 'jane-doe',
        password: 'fake-fake-fake-01',
      },
      { joinOrg: false, exportControlConfirmed: false, projects: {} },
    )
    expect(wrapper.get('output').text()).toBe('fake-fake-fake-01')
    expect(document.activeElement?.textContent?.trim()).toBe('Done')
  })

  it("shows the create's 422 under its field", async () => {
    userCheck(false)
    const { wrapper, roster } = await openDialog()
    roster.create.mockRejectedValue(
      invalid({ loc: ['body', 'username'], message: 'That username is taken.', type: 'taken' }),
    )
    await continueWith(wrapper, 'new@acme.example')
    await wrapper.get('#add-name').setValue('Jane Doe')
    await wrapper.get('#add-username').setValue('jane-doe')

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.get('#add-username-error').text()).toBe('That username is taken.')
    expect(document.activeElement?.id).toBe('add-username')
  })

  it('keeps focus in the confirm step on Retry, on Add member', async () => {
    userCheck(true)
    const { wrapper, roster } = await openDialog()
    roster.add.mockRejectedValueOnce(
      new ApiError(503, { code: 'network_error', message: '', details: {} }),
    )
    await continueWith(wrapper, 'ann@acme.example')
    await button(wrapper, 'Add member').trigger('click')
    await flushPromises()
    let focusedAtRetry: HTMLElement | null = null
    roster.add.mockImplementationOnce(() => {
      focusedAtRetry = document.activeElement as HTMLElement
      return Promise.resolve({})
    })

    await button(wrapper, 'Retry').trigger('click')
    await flushPromises()

    expect((focusedAtRetry as HTMLElement | null)?.textContent?.trim()).toBe('Add member')
  })

  it('takes a role the server refuses back to step 1, under the role', async () => {
    userCheck(false)
    const { wrapper, roster } = await openDialog()
    roster.create.mockRejectedValue(
      invalid({
        loc: ['body', 'role'],
        message: 'Choose a role you may grant.',
        type: 'forbidden_role',
      }),
    )
    await continueWith(wrapper, 'new@acme.example')
    await wrapper.get('#add-name').setValue('Jane Doe')
    await wrapper.get('#add-username').setValue('jane-doe')

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.get('#add-role-error').text()).toBe('Choose a role you may grant.')
    expect(document.activeElement?.id).toBe('add-role')
  })

  it("returns focus to the step's action when its alert is dismissed (UI-FBK-13)", async () => {
    userCheck(true)
    const { wrapper, roster } = await openDialog()
    roster.add.mockRejectedValue(
      new ApiError(503, { code: 'network_error', message: '', details: {} }),
    )
    await continueWith(wrapper, 'ann@acme.example')
    await button(wrapper, 'Add member').trigger('click')
    await flushPromises()

    await wrapper.get('button[aria-label="Dismiss alert"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(document.activeElement?.textContent?.trim()).toBe('Add member')
  })

  it('tells the page on a 403, so it reloads what the user may do (UI-FRM-7)', async () => {
    userCheck(true)
    const { wrapper, roster } = await openDialog()
    roster.add.mockRejectedValue(new ApiError(403, { code: 'forbidden', message: '', details: {} }))
    await continueWith(wrapper, 'ann@acme.example')

    await button(wrapper, 'Add member').trigger('click')
    await flushPromises()

    expect(wrapper.emitted('refused')).toHaveLength(1)
  })
})

describe('AddPersonDialog on a project (DL-78, design-doc §3.1)', () => {
  it('confirms adding an account from outside the org to the org too, then sends join_org', async () => {
    userCheck(true)
    const { wrapper, roster } = await openDialog()
    roster.add.mockRejectedValueOnce(
      invalid({
        loc: ['body', 'email'],
        message: "This person isn't in the organization. Confirm to add them to it too.",
        type: 'outside_org',
      }),
    )
    await continueWith(wrapper, 'out@else.example')
    await button(wrapper, 'Add member').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain(
      "This person isn't in the organization. Confirm to add them to it too.",
    )
    expect(wrapper.find('#add-email').exists()).toBe(false)
    expect(document.activeElement?.textContent?.trim()).toBe('Back')
    await button(wrapper, 'Add to both').trigger('click')
    await flushPromises()
    expect(roster.add).toHaveBeenLastCalledWith('out@else.example', 'member', {
      joinOrg: true,
      exportControlConfirmed: false,
      projects: {},
    })
    expect(wrapper.emitted('done')).toEqual([["out@else.example added to the workspace's staff."]])
  })

  it('blocks adding to an export-controlled project until the person is confirmed authorized', async () => {
    userCheck(true)
    const { wrapper, roster } = await openDialog({ exportControlled: true })
    await continueWith(wrapper, 'ann@acme.example')

    const add = button(wrapper, 'Add member')
    expect(add.attributes('aria-disabled')).toBe('true')
    expect(wrapper.get(`#${add.attributes('aria-describedby')}`).text()).toBe(
      'Check the box to continue.',
    )
    await add.trigger('click')
    await flushPromises()
    expect(roster.add).not.toHaveBeenCalled()
    await expectNoA11yViolations(wrapper)

    await wrapper.get('input[type=checkbox]').setValue(true)
    await button(wrapper, 'Add member').trigger('click')
    await flushPromises()
    expect(roster.add).toHaveBeenCalledWith('ann@acme.example', 'member', {
      joinOrg: false,
      exportControlConfirmed: true,
      projects: {},
    })
  })

  it('confirms authorization for a new account on an export-controlled project too', async () => {
    userCheck(false)
    const { wrapper, roster } = await openDialog({ exportControlled: true })
    await continueWith(wrapper, 'new@acme.example')
    await wrapper.get('#add-name').setValue('Jane Doe')
    await wrapper.get('#add-username').setValue('jane-doe')
    await wrapper.get('#add-password').setValue('fake-fake-fake-01')

    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(roster.create).not.toHaveBeenCalled()

    await wrapper.get('input[type=checkbox]').setValue(true)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(roster.create).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'new@acme.example' }),
      {
        joinOrg: false,
        exportControlConfirmed: true,
        projects: {},
      },
    )
  })

  it("unticks the confirmation when step 2's email changes: another email is another person (§3.1)", async () => {
    userCheck(false)
    const { wrapper } = await openDialog({ exportControlled: true })
    await continueWith(wrapper, 'nwe@acme.example')
    await wrapper.get('input[type=checkbox]').setValue(true)

    await wrapper.get('#add-email').setValue('new@acme.example')

    expect(wrapper.get<HTMLInputElement>('input[type=checkbox]').element.checked).toBe(false)
  })

  it("starts the confirm step reached from step 2 unticked, as step 1's does (§3.1)", async () => {
    const get = userCheck(false)
    const { wrapper, roster } = await openDialog({ exportControlled: true })
    await continueWith(wrapper, 'nwe@acme.example')
    get.mockImplementation(((path: string, init: { params: { query?: Record<string, string> } }) =>
      Promise.resolve(
        ok(
          'email' in (init?.params?.query ?? {})
            ? { email: 'ann@acme.example', exists: true }
            : { available: true, problem: null, suggestion: null },
        ),
      )) as never)
    await wrapper.get('#add-email').setValue('ann@acme.example')
    await wrapper.get('#add-name').setValue('Ann Lee')
    await wrapper.get('#add-username').setValue('ann')
    await wrapper.get('#add-password').setValue('fake-fake-fake-01')
    await wrapper.get('input[type=checkbox]').setValue(true)

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('An account already exists for ann@acme.example. Add them?')
    expect(wrapper.get<HTMLInputElement>('input[type=checkbox]').element.checked).toBe(false)
    expect(roster.add).not.toHaveBeenCalled()
  })

  it('asks again for the next person after Back: the confirmation was for the first (§3.1)', async () => {
    userCheck(true)
    const { wrapper, roster } = await openDialog({ exportControlled: true })
    await continueWith(wrapper, 'ann@acme.example')
    await wrapper.get('input[type=checkbox]').setValue(true)

    await button(wrapper, 'Back').trigger('click')
    await flushPromises()
    await continueWith(wrapper, 'bob@acme.example')

    expect(wrapper.get<HTMLInputElement>('input[type=checkbox]').element.checked).toBe(false)
    await button(wrapper, 'Add member').trigger('click')
    await flushPromises()
    expect(roster.add).not.toHaveBeenCalled()
  })

  it("reads the join step's reason with Back, which it focuses (DL-118)", async () => {
    userCheck(true)
    const { wrapper, roster } = await openDialog()
    roster.add.mockRejectedValueOnce(
      invalid({
        loc: ['body', 'email'],
        message: "This person isn't in the organization. Confirm to add them to it too.",
        type: 'outside_org',
      }),
    )
    await continueWith(wrapper, 'out@else.example')
    await button(wrapper, 'Add member').trigger('click')
    await flushPromises()

    const ids = (document.activeElement as HTMLElement).getAttribute('aria-describedby')!.split(' ')
    expect(ids.map((id) => wrapper.get(`#${id}`).text())).toEqual([
      "This person isn't in the organization. Confirm to add them to it too.",
      "Add out@else.example to the organization as a member, and to the workspace's staff?",
    ])
  })

  it("doesn't let Retry send an add once the confirmation is unchecked (UI-FRM-15)", async () => {
    userCheck(true)
    const { wrapper, roster } = await openDialog({ exportControlled: true })
    roster.add.mockRejectedValueOnce(
      new ApiError(503, { code: 'network_error', message: '', details: {} }),
    )
    await continueWith(wrapper, 'ann@acme.example')
    await wrapper.get('input[type=checkbox]').setValue(true)
    await button(wrapper, 'Add member').trigger('click')
    await flushPromises()

    await wrapper.get('input[type=checkbox]').setValue(false)
    await button(wrapper, 'Retry').trigger('click')
    await flushPromises()

    expect(roster.add).toHaveBeenCalledTimes(1)
  })

  it.each([
    [true, 'An account already exists for ann@acme.example. Add them?'],
    [false, 'No account has this email yet. Create one:'],
  ])(
    "reads the step's text with the control it focuses (DL-118), an account existing: %s",
    async (exists, text) => {
      userCheck(exists)
      const { wrapper } = await openDialog()

      await continueWith(wrapper, 'ann@acme.example')

      const focused = document.activeElement as HTMLElement
      const ids = focused.getAttribute('aria-describedby')!.split(' ')
      expect(ids.map((id) => wrapper.get(`#${id}`).text())).toContain(text)
    },
  )

  it('reads what was done with Done, once the account is created (DL-118)', async () => {
    userCheck(false)
    const { wrapper } = await openDialog()
    await continueWith(wrapper, 'new@acme.example')
    await wrapper.get('#add-name').setValue('Jane Doe')
    await wrapper.get('#add-username').setValue('jane-doe')
    await wrapper.get('#add-password').setValue('fake-fake-fake-01')

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    const done = document.activeElement as HTMLElement
    expect(done.textContent?.trim()).toBe('Done')
    const ids = done.getAttribute('aria-describedby')!.split(' ')
    expect(ids.map((id) => wrapper.get(`#${id}`).text())).toEqual([
      "Jane Doe is added to the workspace's staff.",
      'This password is shown once. Give it to the user; they must change it at first sign-in.',
    ])
  })

  it.each(['confirmation_required', 'confirmation_not_needed'])(
    "tells the page when the project's export control changed (%s), so it reloads (DL-116)",
    async (type) => {
      userCheck(true)
      const { wrapper, roster } = await openDialog()
      roster.add.mockRejectedValue(
        invalid({ loc: ['body', 'export_control_confirmed'], message: 'Confirm again.', type }),
      )
      await continueWith(wrapper, 'ann@acme.example')

      await button(wrapper, 'Add member').trigger('click')
      await flushPromises()

      expect(wrapper.emitted('refused')).toHaveLength(1)
      expect(wrapper.get('[role="alert"]').text()).toContain('Confirm again.')
    },
  )

  it("doesn't reload for another 422", async () => {
    userCheck(true)
    const { wrapper, roster } = await openDialog()
    roster.add.mockRejectedValue(
      invalid({ loc: ['body', 'export_control_confirmed'], message: 'No.', type: 'other' }),
    )
    await continueWith(wrapper, 'ann@acme.example')

    await button(wrapper, 'Add member').trigger('click')
    await flushPromises()

    expect(wrapper.emitted('refused')).toBeUndefined()
  })
})

describe("AddPersonDialog: an org's projects on the last step (Q12g, DL-379)", () => {
  const PAY = { id: 'p-pay', key: 'PAY', name: 'Payments', export_controlled: false }
  const SEC = { id: 'p-sec', key: 'SEC', name: 'Secure', export_controlled: true }
  const PROJECT_ROLES = [
    { value: 'admin', label: 'Admin' },
    { value: 'member', label: 'Member' },
    { value: 'viewer', label: 'Viewer' },
  ]
  const onOrg = (memberProjects = vi.fn().mockResolvedValue([PAY, SEC])) => ({
    memberProjects,
    projectRoles: PROJECT_ROLES,
  })
  const projectBox = (wrapper: Awaited<ReturnType<typeof openDialog>>['wrapper'], name: string) =>
    wrapper
      .findAll('fieldset li label')
      .find((l) => l.text().startsWith(name))!
      .get('input')

  it('offers the projects, each chosen at Member, and sends them with the add', async () => {
    userCheck(true)
    const { wrapper, roster } = await openDialog(onOrg())
    await continueWith(wrapper, 'ann@acme.example')

    expect(wrapper.get('legend').text()).toBe('Add to projects')
    // Back reads the question, which says the projects are there (DL-118).
    expect(wrapper.get('#add-confirm-what').text()).toContain(
      "You can also add them to some of the organization's projects, below.",
    )
    await projectBox(wrapper, 'Payments').setValue(true)
    expect(wrapper.get<HTMLSelectElement>('#add-project-p-pay-role').element.value).toBe('member')
    await wrapper.get('#add-project-p-pay-role').setValue('admin')
    await expectNoA11yViolations(wrapper)
    await button(wrapper, 'Add member').trigger('click')
    await flushPromises()

    expect(roster.add).toHaveBeenCalledWith('ann@acme.example', 'member', {
      joinOrg: false,
      exportControlConfirmed: false,
      projects: {
        'p-pay': { name: 'Payments', role: 'admin', exportControlled: false, confirmed: false },
      },
    })
    expect(wrapper.emitted('done')).toEqual([
      ["ann@acme.example added to the workspace's staff and 1 project."],
    ])
  })

  it('blocks the add until a chosen export-controlled project is confirmed', async () => {
    userCheck(true)
    const { wrapper, roster } = await openDialog(onOrg())
    await continueWith(wrapper, 'ann@acme.example')

    await projectBox(wrapper, 'Secure').setValue(true)
    const add = button(wrapper, 'Add member')
    expect(add.attributes('aria-disabled')).toBe('true')
    expect(wrapper.get(`#${add.attributes('aria-describedby')}`).text()).toBe(
      'Confirm each export-controlled project to continue.',
    )
    await add.trigger('click')
    await flushPromises()
    expect(roster.add).not.toHaveBeenCalled()

    await wrapper
      .findAll('input[type=checkbox]')
      .find((i) => i.element.closest('label')!.textContent!.includes("Secure's export-controlled"))!
      .setValue(true)
    expect(button(wrapper, 'Add member').attributes('aria-disabled')).toBeUndefined()
  })

  it("clears the projects' confirmations on Back, another person, keeping the picks", async () => {
    userCheck(true)
    const { wrapper } = await openDialog(onOrg())
    await continueWith(wrapper, 'ann@acme.example')
    await projectBox(wrapper, 'Secure').setValue(true)
    const confirm = () =>
      wrapper
        .findAll('input[type=checkbox]')
        .find((i) =>
          i.element.closest('label')!.textContent!.includes("Secure's export-controlled"),
        )!
    await confirm().setValue(true)

    await button(wrapper, 'Back').trigger('click')
    await continueWith(wrapper, 'bob@acme.example')

    expect((projectBox(wrapper, 'Secure').element as HTMLInputElement).checked).toBe(true)
    expect((confirm().element as HTMLInputElement).checked).toBe(false)
  })

  it('clears the confirmations when the email changes on the create step', async () => {
    userCheck(false)
    const { wrapper } = await openDialog(onOrg())
    await continueWith(wrapper, 'new@acme.example')
    await projectBox(wrapper, 'Secure').setValue(true)
    const confirm = () =>
      wrapper
        .findAll('input[type=checkbox]')
        .find((i) =>
          i.element.closest('label')!.textContent!.includes("Secure's export-controlled"),
        )!
    await confirm().setValue(true)

    await wrapper.get('#add-email').setValue('other@acme.example')

    expect((confirm().element as HTMLInputElement).checked).toBe(false)
  })

  it('loads the projects again each time it opens', async () => {
    userCheck(true)
    const memberProjects = vi.fn().mockResolvedValue([PAY])
    const { wrapper } = await openDialog(onOrg(memberProjects))

    await wrapper.vm.open()
    await flushPromises()

    expect(memberProjects).toHaveBeenCalledTimes(2)
  })

  it('puts focus on the first project after a Try again loads them, and a failed one is an alert', async () => {
    userCheck(true)
    const failure = () =>
      new ApiError(500, { code: 'internal_error', message: 'Boom', details: {} })
    const memberProjects = vi
      .fn()
      .mockRejectedValueOnce(failure())
      .mockRejectedValueOnce(failure())
      .mockResolvedValue([PAY])
    const { wrapper } = await openDialog(onOrg(memberProjects))
    await continueWith(wrapper, 'ann@acme.example')
    // The first failure came with the dialog, not an action: not an alert.
    expect(wrapper.find('fieldset [role=alert]').exists()).toBe(false)

    const before = wrapper.get('fieldset p.text-tone-danger-fg').element
    await button(wrapper, 'Try again').trigger('click')
    await flushPromises()
    expect(wrapper.get('fieldset [role=alert]').text()).toBe(
      "Couldn't load the organization's projects.",
    )
    // A new element, so it's announced again (UI-FBK-2).
    expect(wrapper.get('fieldset [role=alert]').element).not.toBe(before)

    await button(wrapper, 'Try again').trigger('click')
    await flushPromises()
    expect(document.activeElement).toBe(projectBox(wrapper, 'Payments').element)
  })

  it('says which chosen project a reload dropped, after a 404', async () => {
    userCheck(true)
    const memberProjects = vi.fn().mockResolvedValueOnce([PAY, SEC]).mockResolvedValue([SEC])
    const { wrapper } = await openDialog({
      ...onOrg(memberProjects),
      add: vi
        .fn()
        .mockRejectedValue(
          new ApiError(404, { code: 'not_found', message: 'Not found.', details: {} }),
        ),
    })
    await continueWith(wrapper, 'ann@acme.example')
    await projectBox(wrapper, 'Payments').setValue(true)

    await button(wrapper, 'Add member').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain(
      'Payments is no longer offered, so it was removed from your choices.',
    )
    expect(wrapper.findAll('fieldset li').map((li) => li.text())).toEqual(['Secure SEC'])
  })

  it('says at the step when the projects fail to load, and Try again loads them', async () => {
    userCheck(true)
    const memberProjects = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError(500, { code: 'internal_error', message: 'Boom', details: {} }),
      )
      .mockResolvedValue([PAY])
    const { wrapper } = await openDialog(onOrg(memberProjects))
    await continueWith(wrapper, 'ann@acme.example')

    expect(wrapper.text()).toContain("Couldn't load the organization's projects.")
    expect(wrapper.find('[role=alert]').exists()).toBe(false)
    await button(wrapper, 'Try again').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('fieldset li').map((li) => li.text())).toEqual(['Payments PAY'])
  })

  it('loads the projects again when a refusal says one became export-controlled', async () => {
    userCheck(true)
    const memberProjects = vi
      .fn()
      .mockResolvedValueOnce([PAY])
      .mockResolvedValue([{ ...PAY, export_controlled: true }])
    const { wrapper, roster } = await openDialog({
      ...onOrg(memberProjects),
      add: vi.fn().mockRejectedValue(
        invalid({
          // The server's loc holds the entry's index, a number (`fakeRoster` types it as strings).
          loc: ['body', 'projects', 0 as unknown as string, 'export_control_confirmed'],
          message: 'Confirm that the people involved are authorized for export-controlled data.',
          type: 'confirmation_required',
        }),
      ),
    })
    await continueWith(wrapper, 'ann@acme.example')
    await projectBox(wrapper, 'Payments').setValue(true)

    await button(wrapper, 'Add member').trigger('click')
    await flushPromises()

    expect(roster.add).toHaveBeenCalledOnce()
    expect(memberProjects).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain("I confirm this person is authorized for Payments's")
    expect(button(wrapper, 'Add member').attributes('aria-disabled')).toBe('true')
    // Said in the step's polite region, and gone once the user changes the choices.
    const note = wrapper.get('fieldset p[aria-live=polite]')
    expect(note.text()).toBe('Payments is now export-controlled: confirm it in the list.')
    await projectBox(wrapper, 'Payments').setValue(false)
    expect(note.text()).toBe('')
  })

  it("isn't offered on a roster without projects to add to (the workspace's, a project's)", async () => {
    userCheck(true)
    const { wrapper } = await openDialog()
    await continueWith(wrapper, 'ann@acme.example')

    expect(wrapper.text()).not.toContain('Add to projects')
  })
})
