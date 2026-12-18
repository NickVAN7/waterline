import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { expectNoA11yViolations } from '@/test/a11y'
import { choosePerson, openPicker, pickerOptions, typeInPicker } from '@/test/picker'

import RequirementPicker from './RequirementPicker.vue'

const OPTIONS = [
  { value: '', label: 'None' },
  { value: 'r1', label: 'ERP-RQ-1 Invoicing' },
  { value: 'r12', label: 'ERP-RQ-12 Refunds by card' },
]

function mountPicker(props: Partial<InstanceType<typeof RequirementPicker>['$props']> = {}) {
  const wrapper = mount(RequirementPicker, {
    props: { id: 'req', label: 'Requirement', options: OPTIONS, modelValue: '', ...props },
    global: { plugins: [PrimeVue] },
    attachTo: document.body,
  })
  // v-model, as a parent binds it.
  void wrapper.setProps({
    'onUpdate:modelValue': (modelValue: string) => wrapper.setProps({ modelValue }),
  })
  return wrapper
}
const field = () => document.querySelector<HTMLInputElement>('#req')!
async function leave() {
  field().dispatchEvent(new Event('change'))
  field().blur()
  await flushPromises()
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.useRealTimers()
})
enableAutoUnmount(afterEach)

describe('RequirementPicker (TD-143)', () => {
  it('finds a requirement by part of its title, in any case, and chooses it by keyboard', async () => {
    const wrapper = mountPicker()
    await flushPromises()

    await typeInPicker('req', 'refUNDS')
    expect(pickerOptions('req')).toEqual(['ERP-RQ-12 Refunds by card'])
    await expectNoA11yViolations(wrapper)
    await choosePerson('req', 'refunds')

    expect(wrapper.props('modelValue')).toBe('r12')
    expect(field().value).toBe('ERP-RQ-12 Refunds by card')
  })

  it('lets Tab leave while its choice is highlighted, not pulling focus back', async () => {
    mountPicker()
    const next = document.body.appendChild(document.createElement('button'))
    await openPicker('req')
    // Its choice, "None", highlighted (in a browser it is as the list opens).
    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown' }))
    await flushPromises()
    expect(
      document.getElementById(field().getAttribute('aria-activedescendant')!)?.textContent,
    ).toBe('None')

    // The browser moves focus on after the keydown; PrimeVue's choice on Tab would take it back.
    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true }))
    next.focus()
    await new Promise((resolve) => setTimeout(resolve, 10))
    await flushPromises()

    expect(document.activeElement).toBe(next)
  })

  it("doesn't select its text once focus has moved on, which in a browser takes focus back", async () => {
    mountPicker()
    const next = document.body.appendChild(document.createElement('button'))
    const select = vi.spyOn(HTMLInputElement.prototype, 'select')

    field().focus()
    next.focus()
    await new Promise((resolve) => setTimeout(resolve, 10))

    expect(select).not.toHaveBeenCalled()
  })

  it('finds one by its ID', async () => {
    mountPicker()

    await typeInPicker('req', 'RQ-12')

    expect(pickerOptions('req')).toEqual(['ERP-RQ-12 Refunds by card'])
  })

  it('opens on focus with every option, None first, though one is chosen', async () => {
    mountPicker({ modelValue: 'r1' })
    await flushPromises()
    expect(field().value).toBe('ERP-RQ-1 Invoicing')

    field().focus()
    await flushPromises()

    expect(pickerOptions('req')).toEqual(OPTIONS.map((o) => o.label))
  })

  it('lists 20 at a time, the last row saying how many more there are', async () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      value: `r${i}`,
      label: `ERP-RQ-${i} Item`,
    }))
    mountPicker({ options: many, modelValue: 'r0' })

    await typeInPicker('req', 'item')

    const listed = pickerOptions('req')
    expect(listed).toHaveLength(21)
    expect(listed.at(-1)).toBe('10 more matches, click to expand')
  })

  it('says when no requirement matches', async () => {
    const wrapper = mountPicker()

    await typeInPicker('req', 'zzz')

    expect(pickerOptions('req').filter((o) => o.includes('ERP'))).toEqual([])
    expect(wrapper.text()).toContain('No requirements match.')
    expect(wrapper.text()).not.toContain('No one found.')
  })

  it('keeps what was chosen when the text typed is left without choosing', async () => {
    const wrapper = mountPicker({ modelValue: 'r1' })

    await typeInPicker('req', 'refu')
    expect(wrapper.props('modelValue')).toBe('r1')
    await leave()

    expect(field().value).toBe('ERP-RQ-1 Invoicing')
    expect(wrapper.props('modelValue')).toBe('r1')
  })

  it('chooses None', async () => {
    const wrapper = mountPicker({ modelValue: 'r1' })

    await choosePerson('req', 'none')

    expect(wrapper.props('modelValue')).toBe('')
    expect(field().value).toBe('None')
  })

  it('follows its caller: a new value, and a label the loaded list brings', async () => {
    const wrapper = mountPicker({
      options: [OPTIONS[0]!, { value: 'r1', label: 'Loading…' }],
      modelValue: 'r1',
    })
    expect(field().value).toBe('Loading…')

    await wrapper.setProps({ options: OPTIONS })
    await flushPromises()
    expect(field().value).toBe('ERP-RQ-1 Invoicing')

    await wrapper.setProps({ modelValue: '' })
    await flushPromises()
    expect(field().value).toBe('None')
  })

  it('stays closed on focus while it has an error, whose text the list would cover', async () => {
    mountPicker({ error: "It isn't there any more." })

    expect(await openPicker('req')).toEqual([])
    expect(document.activeElement).toBe(field())

    await typeInPicker('req', 'invo')
    expect(pickerOptions('req')).toEqual(['ERP-RQ-1 Invoicing'])
  })

  it('is disabled while its options load', () => {
    mountPicker({ disabled: true, help: 'Loading the requirements…' })

    expect(field().disabled).toBe(true)
  })
})
