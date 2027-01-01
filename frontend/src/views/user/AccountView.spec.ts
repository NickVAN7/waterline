import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { client } from '@/api/client'
import { applyStoredTheme, THEME_KEY } from '@/composables/useTheme'
import { useCurrentOrgStore } from '@/stores/currentOrg'
import { useCurrentUserStore } from '@/stores/currentUser'
import { expectNoA11yViolations } from '@/test/a11y'
import { failed, me, ok, PASSWORD_POLICY, validationFailed } from '@/test/api'
import { project } from '@/test/projects'
import { testRouter } from '@/test/router'
import { listPage } from '@/test/workspace'

import AccountView from './AccountView.vue'

async function mountView(path = '/account') {
  vi.spyOn(client, 'GET').mockImplementation(((path: string) =>
    Promise.resolve(
      path === '/api/me/sessions' || path === '/api/me/saved-filters'
        ? ok(listPage([]))
        : ok(PASSWORD_POLICY),
    )) as never)
  useCurrentUserStore().me = me()
  const router = await testRouter(path)
  const wrapper = mount(AccountView, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return wrapper
}

async function saveProfile(
  wrapper: Awaited<ReturnType<typeof mountView>>,
  name: string,
  username: string,
) {
  await wrapper.get('#name').setValue(name)
  await wrapper.get('#username').setValue(username)
  await wrapper.findAll('form')[0]!.trigger('submit')
  await flushPromises()
}

const saveButton = (wrapper: Awaited<ReturnType<typeof mountView>>) =>
  // Its hidden reason, while blocked, follows the label in its text.
  wrapper.findAll('button').find((b) => b.text().startsWith('Save profile'))!

beforeEach(() => {
  setActivePinia(createPinia())
})

afterEach(() => {
  document.body.innerHTML = ''
  localStorage.clear()
  applyStoredTheme()
})

describe('AccountView', () => {
  // R0g.4, UI-SHL-6: as My work does.
  it('no project stays selected', async () => {
    const nav = useCurrentOrgStore()
    useCurrentUserStore().me = me()
    await flushPromises() // a new user clears the selection by itself: only the view may, below
    nav.select(project())
    expect(nav.project?.key).toBe('ERP')

    await mountView()

    expect(nav.project).toBeNull()
  })

  it('shows the profile, filled in, the theme choice, and a link to change the password', async () => {
    const wrapper = await mountView()

    expect(wrapper.get('h1').text()).toBe('Account settings')
    // Each section's heading; a closed dialog's title isn't one.
    expect(
      wrapper.findAll('section > h2, section > div > h2, summary > h2').map((h) => h.text()),
    ).toEqual([
      'Profile',
      'Appearance',
      'Password',
      'Saved filters',
      expect.stringMatching(/^Sessions/),
    ])
    expect((wrapper.get('#name').element as HTMLInputElement).value).toBe('Casey Cole')
    expect((wrapper.get('#username').element as HTMLInputElement).value).toBe('casey')
    expect((wrapper.get('#profile-email').element as HTMLInputElement).value).toBe(
      'casey@harbor.example',
    )
    expect(wrapper.find('#email').exists()).toBe(false)
    // Change password is its own page (DL-137), so Save profile is the one primary action.
    expect(wrapper.find('#new_password').exists()).toBe(false)
    expect(wrapper.get('a[href="/account/password"]').text()).toBe('Change password')
    expect(wrapper.findAll('button').map((b) => b.text())).not.toContain('Sign out')
    await expectNoA11yViolations(wrapper)
  })

  it('Sessions is the last section', async () => {
    const wrapper = await mountView()

    const sections = wrapper.findAll('section')
    expect(sections.at(-1)!.get('h2').text()).toMatch(/^Sessions/)
  })

  it('shows each section under an h2, divided from the one before', async () => {
    const wrapper = await mountView()

    const sections = wrapper
      .findAll('section > h2, section > div > h2, summary > h2')
      .map((h) => h.element.closest('section')!.classList)
    expect(sections[0]!.contains('first-of-type:border-t-0')).toBe(true)
    expect(sections.map((classes) => classes.contains('border-t'))).toEqual([
      true,
      true,
      true,
      true,
      true,
    ])
    await expectNoA11yViolations(wrapper)
  })

  it('loaded at #saved-filters, leaves focus alone: a first load moves none (DL-450)', async () => {
    await mountView('/account#saved-filters')

    expect(document.activeElement).toBe(document.body)
  })

  it('offers System, Light, and Dark, with System chosen by default (UI-TOK-2)', async () => {
    const wrapper = await mountView()

    const radios = wrapper.findAll<HTMLInputElement>('input[name=theme]')
    expect(wrapper.get('legend').text()).toBe('Theme')
    // The note is read with the group, not left after it (UI-FRM-3).
    expect(wrapper.get('fieldset').attributes('aria-describedby')).toBe('theme-note')
    expect(wrapper.get('#theme-note').text()).toBe('Saved in this browser only.')
    expect(
      radios.map((r) => [r.element.labels?.[0]?.textContent?.trim(), r.element.checked]),
    ).toEqual([
      ['System (follows your device)', true],
      ['Light', false],
      ['Dark', false],
    ])
  })

  it('applies and stores a chosen theme at once (DL-164)', async () => {
    const wrapper = await mountView()

    await wrapper.get('input[value=dark]').setValue(true)

    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(localStorage.getItem(THEME_KEY)).toBe('dark')
  })

  it('shows the stored theme as chosen', async () => {
    localStorage.setItem(THEME_KEY, 'light')
    applyStoredTheme()

    const wrapper = await mountView()

    expect(wrapper.get<HTMLInputElement>('input[value=light]').element.checked).toBe(true)
  })

  it('blocks Save until a field changes', async () => {
    const patch = vi
      .spyOn(client, 'PATCH')
      .mockResolvedValueOnce(ok({ ...me().user, name: 'Casey Cole' }))
    const wrapper = await mountView()
    const blocked = () => saveButton(wrapper).attributes('aria-disabled') === 'true'
    const reason = () =>
      document.getElementById(saveButton(wrapper).attributes('aria-describedby') ?? '')
    const said = () => wrapper.text().split('No changes to save').length - 1

    expect(blocked()).toBe(true)
    // Its description, in the tooltip only: not on the page at rest (R0f.2, DL-486).
    expect(reason()?.textContent).toBe('No changes to save')
    expect(reason()!.hidden).toBe(true)
    expect(said()).toBe(1)
    await saveButton(wrapper).trigger('click')
    expect(patch).not.toHaveBeenCalled()

    await wrapper.get('#name').setValue('Casey C')
    expect(blocked()).toBe(false)
    expect(said()).toBe(0)
    expect(saveButton(wrapper).attributes('aria-describedby')).toBeUndefined()

    await wrapper.get('#name').setValue('Casey Cole')
    expect(blocked()).toBe(true)

    // The server trims the name: what it answers is what's saved.
    await wrapper.get('#name').setValue('Casey Cole ')
    expect(blocked()).toBe(false)
    await saveButton(wrapper).trigger('click')
    await flushPromises()
    expect(patch).toHaveBeenCalledOnce()
    expect(blocked()).toBe(true)
    expect(reason()?.textContent).toBe('No changes to save')
    expect((wrapper.get('#name').element as HTMLInputElement).value).toBe('Casey Cole')
  })

  // R0f.5. Bugs: `disabled`, so it can't be read or copied by keyboard; the old line left beside it.
  it('the email is a read-only field with who to ask', async () => {
    const wrapper = await mountView()
    const email = wrapper.get<HTMLInputElement>('#profile-email')

    expect(wrapper.get('label[for=profile-email]').text()).toBe('Email')
    expect(email.element.value).toBe('casey@harbor.example')
    expect(email.element.readOnly).toBe(true)
    expect(email.element.disabled).toBe(false)
    expect(email.attributes('autocomplete')).toBeUndefined()
    expect(email.attributes('aria-describedby')).toBe('profile-email-help')
    expect(wrapper.get('#profile-email-help').text()).toBe(
      'To change your email, ask an administrator.',
    )
    // Under the required line, directly above Name.
    expect(
      wrapper
        .findAll('form')[0]!
        .findAll('p, input')
        .slice(0, 4)
        .map((el) => el.attributes('id') ?? el.text()),
    ).toEqual(['* Required field', 'profile-email-help', 'profile-email', 'name'])
    // Nowhere else on the page (a field's value isn't text).
    expect(wrapper.text()).not.toContain('casey@harbor.example')
    // It's no change to save.
    expect(saveButton(wrapper).attributes('aria-disabled')).toBe('true')
    await expectNoA11yViolations(wrapper)
  })

  it('saving sends no email', async () => {
    const patch = vi
      .spyOn(client, 'PATCH')
      .mockResolvedValue(ok({ ...me().user, name: 'Casey C', username: 'cc' }))
    const wrapper = await mountView()
    expect(wrapper.find('#profile-email').exists()).toBe(true)

    await saveProfile(wrapper, 'Casey C', 'cc')

    expect(patch).toHaveBeenCalledExactlyOnceWith('/api/me', {
      body: { name: 'Casey C', username: 'cc' },
    })
  })

  it("sends only the field changed, so an admin's change to the other stands (TD-56)", async () => {
    const patch = vi.spyOn(client, 'PATCH').mockResolvedValue(ok({ ...me().user, name: 'Casey C' }))
    const wrapper = await mountView()

    await saveProfile(wrapper, 'Casey C', 'casey')

    expect(patch).toHaveBeenCalledWith('/api/me', { body: { name: 'Casey C' } })
  })

  it('sends no name a /me reload brought in after the form was filled (TD-56)', async () => {
    const patch = vi.spyOn(client, 'PATCH').mockResolvedValue(ok({ ...me().user, username: 'cc' }))
    const wrapper = await mountView()
    // An admin renamed them meanwhile; a reload of `/me` carries it, the form still shows the old.
    useCurrentUserStore().me = me({ user: { ...me().user, name: 'Casey Renamed' } })

    await saveProfile(wrapper, 'Casey Cole', 'cc')

    expect(patch).toHaveBeenCalledWith('/api/me', { body: { username: 'cc' } })
  })

  it('saves the profile and shows the new name to the rest of the app', async () => {
    const patch = vi
      .spyOn(client, 'PATCH')
      .mockResolvedValue(ok({ ...me().user, name: 'Casey Cole-Park', username: 'casey-park' }))
    const wrapper = await mountView()

    await saveProfile(wrapper, 'Casey Cole-Park', 'casey-park')

    expect(patch).toHaveBeenCalledWith('/api/me', {
      body: { name: 'Casey Cole-Park', username: 'casey-park' },
    })
    expect(useCurrentUserStore().me?.user).toMatchObject({
      name: 'Casey Cole-Park',
      username: 'casey-park',
    })
    // Seen, not only heard: there's no other sign the save worked.
    const saved = wrapper.findAll('[aria-live=polite]')[0]!
    expect(saved.text()).toBe('Profile saved.')
    expect(saved.classes()).not.toContain('sr-only')
    expect(saved.find('svg').exists()).toBe(true)

    // Edited again, it isn't saved any more.
    await wrapper.get('#name').setValue('Casey C.')
    expect(saved.text()).toBe('')
  })

  it("shows the server's message under a refused username and focuses it", async () => {
    vi.spyOn(client, 'PATCH').mockResolvedValue(
      validationFailed([
        { loc: ['body', 'username'], message: 'That username is taken.', type: 'taken' },
      ]),
    )
    const wrapper = await mountView()

    await saveProfile(wrapper, 'Casey Cole', 'max')

    expect(wrapper.get('#username-error').text()).toBe('That username is taken.')
    expect(document.activeElement).toBe(wrapper.get('#username').element)
    expect(useCurrentUserStore().me?.user.username).toBe('casey')
  })

  it('sends nothing with an empty name, and focuses it', async () => {
    const patch = vi.spyOn(client, 'PATCH')
    const wrapper = await mountView()

    await saveProfile(wrapper, '', 'casey')

    expect(patch).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(wrapper.get('#name').element)
  })

  it('shows a failed save as an alert whose Retry saves again', async () => {
    const patch = vi
      .spyOn(client, 'PATCH')
      .mockResolvedValueOnce(failed(503, { code: 'network_error', message: '', details: {} }))
      .mockResolvedValueOnce(ok(me().user))
    const wrapper = await mountView()
    await saveProfile(wrapper, 'Casey Cole', 'casey')
    expect(wrapper.get('[role=alert]').text()).toContain("We couldn't reach the server.")

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Retry')!
      .trigger('click')
    await flushPromises()

    expect(patch).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[role=alert]').exists()).toBe(false)
    // Retry moved focus to the control whose action failed (UI-FRM-7).
    expect(document.activeElement).toBe(saveButton(wrapper).element)
  })

  it('returns focus to Save profile when its failure alert is dismissed, and says so', async () => {
    vi.spyOn(client, 'PATCH').mockResolvedValue(
      failed(503, { code: 'network_error', message: '', details: {} }),
    )
    const wrapper = await mountView()
    await saveProfile(wrapper, 'Casey Cole', 'casey')

    await wrapper.get('button[aria-label="Dismiss alert"]').trigger('click')

    expect(wrapper.find('[role=alert]').exists()).toBe(false)
    expect(document.activeElement).toBe(saveButton(wrapper).element)
    await vi.waitFor(() =>
      expect(wrapper.findAll('.sr-only[aria-live=polite]')[0]!.text()).toBe('Alert dismissed'),
    )
  })
})
