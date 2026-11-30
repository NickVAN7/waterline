import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'

import { expectNoA11yViolations } from '@/test/a11y'
import { testRouter } from '@/test/router'

import SidebarLink from './SidebarLink.vue'

async function mountLink(at: string) {
  const router = await testRouter(at)
  const wrapper = mount(
    {
      components: { SidebarLink },
      template: '<nav aria-label="Main"><SidebarLink to="/">My work</SidebarLink></nav>',
    },
    { global: { plugins: [router] }, attachTo: document.body },
  )
  await flushPromises()
  return wrapper
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('SidebarLink', () => {
  it('marks the page you are on with aria-current and the leading bar, not color alone', async () => {
    const link = (await mountLink('/')).get('a')

    expect(link.attributes('aria-current')).toBe('page')
    expect(link.classes()).toEqual(expect.arrayContaining(['border-l-3', 'border-accent']))
    expect(link.classes()).not.toContain('hover:bg-hover')
    await expectNoA11yViolations(document.body)
  })

  it('is a plain link elsewhere, with no bar, which forced colors would draw (TD-112)', async () => {
    const link = (await mountLink('/status')).get('a')

    expect(link.attributes('aria-current')).toBeUndefined()
    // The bar's width as padding instead, so nothing shifts.
    expect(link.classes()).not.toContain('border-l-3')
    expect(link.classes()).toContain('pl-3')
  })

  it('is current on the other tabs of its page too (Tasks on its board, DL-430)', async () => {
    const router = await testRouter('/acme/projects/ERP/tasks/board')
    const wrapper = mount(
      {
        components: { SidebarLink },
        template: `<nav aria-label="Project"><SidebarLink
          :to="{ name: 'project-backlog', params: { orgSlug: 'acme', key: 'ERP' } }"
          :also-on="['project-board']">Tasks</SidebarLink></nav>`,
      },
      { global: { plugins: [router] }, attachTo: document.body },
    )
    await flushPromises()

    expect(wrapper.get('a').attributes('aria-current')).toBe('page')
    expect(wrapper.get('a').classes()).toContain('border-l-3')
  })
})
