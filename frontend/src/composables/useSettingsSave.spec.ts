import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import { useFormErrors } from './useFormErrors'
import { useSettingsSave } from './useSettingsSave'

type Values = { name: string; modules: string[] }

function setup(saved?: () => Values) {
  const values = ref<Values>({ name: 'Acme', modules: ['raid'] })
  const { unchanged } = useSettingsSave({
    values,
    saved,
    form: ref(),
    errors: useFormErrors({ name: 'Name' }),
    focus: vi.fn(),
    reload: vi.fn(),
  })
  return { values, unchanged }
}

// The save itself is tested through its screens (WorkspaceSettingsView, ProjectSettingsView).
describe("useSettingsSave's `unchanged` (R14.4)", () => {
  it("is true until a value differs, and again when it's typed back", () => {
    const { values, unchanged } = setup(() => ({ name: 'Acme', modules: ['raid'] }))
    expect(unchanged.value).toBe(true)

    values.value.name = 'Acme 2'
    expect(unchanged.value).toBe(false)
    values.value.name = 'Acme'
    expect(unchanged.value).toBe(true)

    // Within a list too: the project's modules.
    values.value.modules.push('budget')
    expect(unchanged.value).toBe(false)
  })

  it("doesn't count a list's order: a choice ticked off and on again is no change", () => {
    const { values, unchanged } = setup(() => ({ name: 'Acme', modules: ['raid', 'budget'] }))
    values.value.modules = ['budget', 'raid']

    expect(unchanged.value).toBe(true)
  })

  it('follows what is saved: a save makes the typed values the unchanged ones', () => {
    const saved = ref<Values>({ name: 'Acme', modules: ['raid'] })
    const { values, unchanged } = setup(() => saved.value)
    values.value.name = 'Acme 2'
    expect(unchanged.value).toBe(false)

    saved.value = { name: 'Acme 2', modules: ['raid'] }

    expect(unchanged.value).toBe(true)
  })

  it('is always false without `saved`: that form never blocks its Save', () => {
    expect(setup().unchanged.value).toBe(false)
  })
})
