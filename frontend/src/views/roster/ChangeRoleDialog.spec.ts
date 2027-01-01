import { flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { ApiError } from '@/api/client'

import { expectNoA11yViolations } from '@/test/a11y'
import { stubDialog } from '@/test/overlay'
import { choosePerson } from '@/test/picker'

import ChangeRoleDialog from './ChangeRoleDialog.vue'
import { fakeRoster, invalid, PEOPLE } from './fakeRoster'

const OLGA = { ...PEOPLE[0]!, role: 'owner' as const }

async function openDialog() {
  const roster = fakeRoster()
  const wrapper = mount(ChangeRoleDialog, {
    props: { roster },
    global: { plugins: [PrimeVue] },
    attachTo: document.body,
  })
  await wrapper.vm.open(OLGA)
  await flushPromises()
  return { wrapper, roster }
}

async function submit(wrapper: Awaited<ReturnType<typeof openDialog>>['wrapper']) {
  await wrapper.get('form').trigger('submit')
  await flushPromises()
}

const LAST_OWNER = invalid({
  loc: ['body', 'role'],
  message: 'Olga Owner is the last owner. Choose who becomes owner.',
  type: 'last_owner',
})

beforeEach(stubDialog)
afterEach(() => {
  document.body.innerHTML = ''
})

describe('ChangeRoleDialog', () => {
  it('opens on the current role', async () => {
    const { wrapper } = await openDialog()

    expect(wrapper.get('h2').text()).toBe('Change the role of Olga Owner')
    expect(wrapper.get<HTMLSelectElement>('#role-change').element.value).toBe('owner')
    await expectNoA11yViolations(wrapper)
  })

  it('changes the role, without a new owner, and says so', async () => {
    const { wrapper, roster } = await openDialog()
    await wrapper.get('#role-change').setValue('admin')

    await submit(wrapper)

    expect(roster.changeRole).toHaveBeenCalledWith('u-olga', 'admin', undefined)
    expect(wrapper.emitted('done')).toEqual([["Olga Owner's role changed."]])
  })

  // A native select would show it blank, and still send it.
  it('goes back to the current role when the chosen one is no longer offered', async () => {
    const { wrapper, roster } = await openDialog()
    await wrapper.get('#role-change').setValue('admin')

    await wrapper.setProps({
      roster: { ...roster, rolesFor: () => roster.roles.filter((r) => r.value !== 'admin') },
    })

    expect(wrapper.get<HTMLSelectElement>('#role-change').element.value).toBe('owner')
  })

  it('sends nothing when the role is unchanged, so no new owner travels with a no-op (TD-26)', async () => {
    const { wrapper, roster } = await openDialog()

    await submit(wrapper)

    expect(roster.changeRole).not.toHaveBeenCalled()
    expect(wrapper.get('dialog').attributes('open')).toBeUndefined()
  })

  it('brings up the replacement-owner picker when the last owner steps down (DL-59)', async () => {
    const { wrapper, roster } = await openDialog()
    roster.changeRole.mockRejectedValueOnce(LAST_OWNER)
    await wrapper.get('#role-change').setValue('admin')

    await submit(wrapper)

    expect(wrapper.text()).toContain('Olga Owner is the last owner. Choose who becomes owner.')
    expect(document.activeElement?.id).toBe('role-change-owner')
    expect(wrapper.get('#role-change-owner').attributes('role')).toBe('combobox')
    await expectNoA11yViolations(wrapper)
  })

  it('then sends the change with the new owner', async () => {
    const { wrapper, roster } = await openDialog()
    roster.changeRole.mockRejectedValueOnce(LAST_OWNER)
    await wrapper.get('#role-change').setValue('admin')
    await submit(wrapper)

    await choosePerson('role-change-owner', 'ada')
    await submit(wrapper)

    expect(roster.changeRole).toHaveBeenLastCalledWith('u-olga', 'admin', 'u-ada')
    expect(wrapper.emitted('done')).toHaveLength(1)
  })

  it('asks for a new owner before sending again without one', async () => {
    const { wrapper, roster } = await openDialog()
    roster.changeRole.mockRejectedValueOnce(LAST_OWNER)
    await wrapper.get('#role-change').setValue('admin')
    await submit(wrapper)

    await submit(wrapper)

    expect(roster.changeRole).toHaveBeenCalledOnce()
    expect(wrapper.get('#role-change-owner-error').text()).toBe('This is required.')
  })

  it('tells the page on a 403, so it reloads what the user may do (UI-FRM-7)', async () => {
    const { wrapper, roster } = await openDialog()
    roster.changeRole.mockRejectedValue(
      new ApiError(403, { code: 'forbidden', message: '', details: {} }),
    )
    await wrapper.get('#role-change').setValue('member')

    await submit(wrapper)

    expect(wrapper.emitted('refused')).toHaveLength(1)
  })

  it('returns focus to Change role when its alert is dismissed (UI-FBK-13)', async () => {
    const { wrapper, roster } = await openDialog()
    roster.changeRole.mockRejectedValue(
      new ApiError(503, { code: 'network_error', message: '', details: {} }),
    )
    await wrapper.get('#role-change').setValue('member')
    await submit(wrapper)

    await wrapper.get('button[aria-label="Dismiss alert"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(document.activeElement?.textContent?.trim()).toBe('Change role')
  })
})
