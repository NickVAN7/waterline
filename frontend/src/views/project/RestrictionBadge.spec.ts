import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import { expectNoA11yViolations } from '@/test/a11y'

import RestrictionBadge from './RestrictionBadge.vue'

const badge = (
  restriction_level: 'internal' | 'confidential' | null,
  restriction_categories: ('financial' | 'proprietary' | 'pii' | 'export_controlled')[] = [],
) =>
  mount(RestrictionBadge, {
    props: { project: { restriction_level, restriction_categories } },
  })

describe('RestrictionBadge', () => {
  it.each([
    // Each with its tone's icon (UI-FBK-6), told apart by a path of its own.
    ['internal', 'Internal', 'info', 'M12 11v5'],
    ['confidential', 'Confidential', 'warning', 'M12 9v4'],
  ] as const)(
    'shows a %s project in the %s tone, by its text',
    async (level, label, tone, path) => {
      // The categories that restrict nothing aren't shown (R0k.1, DL-485).
      const wrapper = badge(level, ['financial', 'proprietary', 'pii'])

      expect(wrapper.text()).toBe(`Restriction: ${label}`)
      expect(wrapper.get('span').classes()).toContain(`text-tone-${tone}-fg`)
      expect(wrapper.find(`path[d="${path}"]`).exists()).toBe(true)
      await expectNoA11yViolations(wrapper)
    },
  )

  // R0k.1, DL-485. Bug: a badge reading "No restriction level" alone, for what nobody can see.
  it('no badge for hidden categories alone', () => {
    expect(badge(null, ['financial', 'proprietary', 'pii']).html()).toBe('<!--v-if-->')
  })

  it('export control still shows', () => {
    expect(badge('confidential', ['financial', 'export_controlled']).text()).toBe(
      'Restriction: Confidential · Export-controlled',
    )
    // Without a level, in Internal's tone, as every rule treats it.
    const unleveled = badge(null, ['export_controlled', 'pii'])
    expect(unleveled.text()).toBe('Restriction: No restriction level · Export-controlled')
    expect(unleveled.get('span').classes()).toContain('text-tone-info-fg')
  })

  it('shows nothing for a project with no level and no categories', () => {
    expect(badge(null).html()).toBe('<!--v-if-->')
  })

  it('names no categories when there are none', () => {
    expect(badge('confidential').text()).toBe('Restriction: Confidential')
  })

  it('says what it is to a screen reader only (DL-179)', () => {
    expect(badge('internal').get('.sr-only').text()).toBe('Restriction:')
  })
})
