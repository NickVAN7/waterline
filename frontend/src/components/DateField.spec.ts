import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { expectNoA11yViolations } from '@/test/a11y'
import { stubWidth } from '@/test/overlay'

import DateField from './DateField.vue'

enableAutoUnmount(afterEach)
// PrimeVue's DatePicker asks `matchMedia` as it mounts; jsdom has none.
beforeEach(() => stubWidth(false))

function mountField(modelValue: string | null, error?: string) {
  const emitted: (string | null)[] = []
  const wrapper = mount(DateField, {
    props: {
      id: 'due',
      label: 'Due date',
      help: 'YYYY-MM-DD.',
      error,
      modelValue,
      // v-model, as a host binds it.
      'onUpdate:modelValue': (value: string | null) => {
        emitted.push(value)
        void wrapper.setProps({ modelValue: value })
      },
    },
    global: { plugins: [PrimeVue] },
    attachTo: document.body,
  })
  return { wrapper, emitted, input: () => wrapper.get<HTMLInputElement>('#due').element }
}
async function type(input: HTMLInputElement, text: string) {
  input.value = text
  input.dispatchEvent(new Event('input'))
  input.dispatchEvent(new Event('blur'))
  await flushPromises()
}

// East and west of UTC: a `toISOString()` slip is a day off on one side, a date read as UTC
// midnight on the other (UI-SVR-8). Node reads `TZ` as it changes.
describe.each(['Asia/Tokyo', 'America/Los_Angeles'])('DateField (DL-438), in %s', (zone) => {
  let was: string | undefined
  beforeAll(() => {
    was = process.env.TZ
    process.env.TZ = zone
  })
  afterAll(() => {
    process.env.TZ = was
  })

  it("shows the API's date as the calendar day, never a day off", () => {
    const { input } = mountField('2026-12-01')

    expect(input().value).toBe('2026-12-01')
  })

  it("sends a typed day as the API's YYYY-MM-DD, and an emptied field as none", async () => {
    const { input, emitted } = mountField(null)

    await type(input(), '2026-03-05')
    await type(input(), '')

    expect(emitted).toEqual(['2026-03-05', null])
  })

  it("keeps text that isn't a date, over a date already set, and sends it so the server says why (UI-FRM-4)", async () => {
    const { input, emitted, wrapper } = mountField('2026-12-01')

    await type(input(), '2026-13-01')
    // The server's 422 arrives: the field re-renders, invalid.
    await wrapper.setProps({ error: 'Enter a real date.' })
    await flushPromises()

    expect(emitted.at(-1)).toBe('2026-13-01')
    expect(input().value).toBe('2026-13-01')
    expect(input().getAttribute('aria-invalid')).toBe('true')
    // Back into it to fix it: the picker re-renders on focus, and the text stays.
    input().focus()
    input().dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(input().value).toBe('2026-13-01')
  })

  it('takes the typed text on an Enter that submits without a blur, a partial date parsed on the way', async () => {
    const { input, emitted } = mountField('2026-12-01')

    // `2026-12-3` parses as PrimeVue reads each keystroke; `2026-12-32` doesn't.
    input().value = '2026-12-3'
    input().dispatchEvent(new Event('input'))
    input().value = '2026-12-32'
    input().dispatchEvent(new Event('input'))
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter' }))
    await flushPromises()

    expect(emitted.at(-1)).toBe('2026-12-32')
    expect(input().value).toBe('2026-12-32')
  })
})

describe('DateField (DL-438)', () => {
  it('is labelled, described by its help and error, marked invalid, its calendar button named for it', async () => {
    const { input } = mountField('2026-12-01', 'The due date is before the start.')

    expect(document.querySelector('label[for="due"]')!.textContent).toContain('Due date')
    expect(input().getAttribute('aria-invalid')).toBe('true')
    const described = input().getAttribute('aria-describedby')!.split(' ')
    expect(described.map((id) => document.getElementById(id)!.textContent!.trim())).toEqual([
      'YYYY-MM-DD.',
      'The due date is before the start.',
    ])
    expect(document.querySelector('button[aria-label="Choose the due date"]')).not.toBeNull()
    await expectNoA11yViolations(document.body)
  })
})
