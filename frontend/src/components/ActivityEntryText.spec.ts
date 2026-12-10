import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import type { components } from '@/api/schema'
import { expectNoA11yViolations } from '@/test/a11y'

import ActivityEntryText from './ActivityEntryText.vue'

type Entry = components['schemas']['ActivityEntry']

function entry(extra: Partial<Entry>): Entry {
  return {
    id: 'a-1',
    entity_type: 'phase',
    entity_id: 'e-1',
    entity_name: 'Build',
    entity_is_active: true,
    action: 'updated',
    field_changed: 'status',
    old_value: 'planned',
    new_value: 'active',
    changed_at: '2026-12-02T15:04:00Z',
    changed_by_id: 'b-1',
    changed_by_name: 'Ben Brooks',
    changed_by_is_active: true,
    old_value_name: null,
    old_value_is_active: null,
    new_value_name: null,
    new_value_is_active: null,
    ...extra,
  }
}
const text = (e: Entry) =>
  mount(ActivityEntryText, { props: { entry: e } })
    .get('p')
    .text()
    .replace(/\s+/g, ' ')

// History covers a task's and a requirement's entries; these are the phase's and the project's.
describe('ActivityEntryText', () => {
  it("says a phase's and the project's status in their own labels", () => {
    expect(text(entry({}))).toBe('Ben Brooks changed the status from Planned to Active')
    expect(
      text(entry({ entity_type: 'project', old_value: 'on_hold', new_value: 'completed' })),
    ).toBe('Ben Brooks changed the status from On hold to Completed')
  })

  it('says a baseline as a calendar day', () => {
    expect(
      text(entry({ field_changed: 'baseline_end', old_value: null, new_value: '2026-03-27' })),
    ).toBe('Ben Brooks changed the baseline end from none to Mar 27, 2026')
  })

  it('says what was created by its type', async () => {
    const created = { action: 'created' as const, field_changed: null, old_value: null }
    expect(text(entry({ ...created, new_value: null }))).toBe('Ben Brooks created the phase')
    const wrapper = mount(ActivityEntryText, {
      props: { entry: entry({ ...created, entity_type: 'project', new_value: null }) },
      attachTo: document.body,
    })
    expect(wrapper.get('p').text()).toBe('Ben Brooks created the project')
    await expectNoA11yViolations(wrapper)
    wrapper.unmount()
  })
})
