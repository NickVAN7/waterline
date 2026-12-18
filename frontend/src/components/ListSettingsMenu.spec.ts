import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { expectNoA11yViolations } from '@/test/a11y'
import { stubResizeObserver } from '@/test/overlay'

import ListSettingsMenu from './ListSettingsMenu.vue'

async function mountMenu(checked: boolean) {
  const wrapper = mount(ListSettingsMenu, {
    props: { label: 'Show archived', checked },
    global: { plugins: [PrimeVue], stubs: { transition: false } },
    attachTo: document.body,
  })
  await wrapper.get('button').trigger('click')
  await flushPromises()
  return wrapper
}
const item = () => document.querySelector<HTMLElement>('[role=menuitemcheckbox]')!

beforeEach(stubResizeObserver)
afterEach(() => {
  document.body.innerHTML = ''
})
enableAutoUnmount(afterEach)

describe('ListSettingsMenu (S4-C15, UI-TBL-10)', () => {
  it.each([false, true])('lists the toggle as a checkbox item, checked: %s', async (checked) => {
    const wrapper = await mountMenu(checked)

    expect(wrapper.get('button').attributes()).toMatchObject({
      'aria-label': 'List settings',
      'aria-haspopup': 'menu',
    })
    expect(item().textContent!.trim()).toBe('Show archived')
    expect(item().getAttribute('aria-checked')).toBe(String(checked))
    await expectNoA11yViolations(document.body)
  })

  it('emits the new state and puts focus back on the button after a click', async () => {
    const wrapper = await mountMenu(false)

    item().querySelector<HTMLElement>('a')!.click()
    await flushPromises()

    expect(wrapper.emitted('change')).toEqual([[true]])
    expect(document.activeElement).toBe(wrapper.get('button').element)
  })
})
