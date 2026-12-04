import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, describe, expect, it } from 'vitest'

import { expectNoA11yViolations } from '@/test/a11y'

import NumberField from './NumberField.vue'

enableAutoUnmount(afterEach)

function mountField(modelValue: string | null, error?: string) {
  const emitted: (string | null)[] = []
  const wrapper = mount(NumberField, {
    props: {
      id: 'estimate',
      label: 'Estimate',
      help: 'Points or hours.',
      error,
      modelValue,
      'onUpdate:modelValue': (value: string | null) => emitted.push(value),
    },
    global: { plugins: [PrimeVue] },
    attachTo: document.body,
  })
  return { emitted, input: () => wrapper.get<HTMLInputElement>('#estimate').element }
}

describe('NumberField (DL-438)', () => {
  it("shows the API's decimal without its trailing zeros or grouping", () => {
    const { input } = mountField('1250.50')

    expect(input().value).toBe('1250.5')
  })

  it('sends what was typed as a decimal string, and an emptied field as none', async () => {
    const { input, emitted } = mountField(null)

    input().value = '3.25'
    input().dispatchEvent(new Event('blur'))
    await flushPromises()
    input().value = ''
    input().dispatchEvent(new Event('blur'))
    await flushPromises()

    expect(emitted).toEqual(['3.25', null])
  })

  it('sends a third decimal as typed, for the server to judge, never dropped or rounded', async () => {
    const { input, emitted } = mountField(null)

    input().value = '1.255'
    input().dispatchEvent(new Event('blur'))
    await flushPromises()

    expect(emitted).toEqual(['1.255'])
  })

  it('is labelled, described by its help and error, and marked invalid', async () => {
    const { input } = mountField('3', 'Must be at most 9,999,999.99.')

    expect(document.querySelector('label[for="estimate"]')!.textContent).toContain('Estimate')
    expect(input().getAttribute('aria-invalid')).toBe('true')
    const described = input().getAttribute('aria-describedby')!.split(' ')
    expect(described.map((id) => document.getElementById(id)!.textContent!.trim())).toEqual([
      'Points or hours.',
      'Must be at most 9,999,999.99.',
    ])
    await expectNoA11yViolations(document.body)
  })
})
