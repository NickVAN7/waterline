import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'

import { expectNoA11yViolations } from '@/test/a11y'

import FavoriteStar from './FavoriteStar.vue'

enableAutoUnmount(afterEach)

const mountStar = (favorite: boolean, pending = false) =>
  mount(FavoriteStar, {
    props: { name: 'ERP rollout', favorite, pending },
    attachTo: document.body,
  })

describe('FavoriteStar (DL-305)', () => {
  it.each([false, true])('is a toggle named for its project, pressed: %s', async (favorite) => {
    const wrapper = mountStar(favorite)
    const button = wrapper.get('button')

    expect(button.attributes('aria-label')).toBe('Favorite ERP rollout')
    expect(button.attributes('aria-pressed')).toBe(String(favorite))
    expect(button.find('svg').attributes('fill')).toBe(favorite ? 'currentColor' : 'none')
    await button.trigger('click')

    expect(wrapper.emitted('toggle')).toHaveLength(1)
    await expectNoA11yViolations(wrapper)
  })

  it('while pending is aria-disabled and sends nothing', async () => {
    const wrapper = mountStar(false, true)

    await wrapper.get('button').trigger('click')

    expect(wrapper.get('button').attributes('aria-disabled')).toBe('true')
    expect(wrapper.emitted('toggle')).toBeUndefined()
  })
})
