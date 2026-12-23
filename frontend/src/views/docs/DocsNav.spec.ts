import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { expectNoA11yViolations } from '@/test/a11y'

import DocsNav from './DocsNav.vue'

async function mountAt(path: string) {
  const Page = { template: '<p />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/docs', name: 'docs', component: Page },
      { path: '/docs/:slug', name: 'docs-page', component: Page },
    ],
  })
  await router.push(path)
  const wrapper = mount(DocsNav, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return { wrapper, router }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('DocsNav', () => {
  it('lists Documentation, then each group with its pages (DL-338)', async () => {
    const { wrapper } = await mountAt('/docs')

    const nav = wrapper.get('nav[aria-label="Documentation"]')
    expect(nav.get('a').text()).toBe('Documentation')
    const lists = nav.findAll('ul')
    expect(
      lists.map((ul) => document.getElementById(ul.attributes('aria-labelledby')!)?.textContent),
    ).toEqual(['Get started', 'Using Waterline', 'Administration', 'Reference'])
    expect(lists[2]!.findAll('a').map((a) => a.text())).toEqual([
      'Workspace',
      'Organizations',
      'System status',
    ])
  })

  it('marks the landing page on the landing page, and only it', async () => {
    const { wrapper } = await mountAt('/docs')

    expect(wrapper.findAll('[aria-current="page"]').map((a) => a.text())).toEqual(['Documentation'])
  })

  it('marks the page being read, a section hash included, and not the landing page', async () => {
    const { wrapper } = await mountAt('/docs/trash#restore-a-requirement')

    expect(wrapper.findAll('[aria-current="page"]').map((a) => a.text())).toEqual(['Trash'])
  })

  it("opens the current page's group only", async () => {
    const { wrapper } = await mountAt('/docs/tasks')

    const open = wrapper.findAll('details').map((d) => (d.element as HTMLDetailsElement).open)
    expect(open).toEqual([false, true, false, false])
  })

  it("moving to another page opens that page's group only, even one the reader closed", async () => {
    const { wrapper, router } = await mountAt('/docs/tasks')
    const open = () => wrapper.findAll('details').map((d) => (d.element as HTMLDetailsElement).open)
    wrapper.findAll('summary')[1]!.element.click()
    await flushPromises()
    expect(open()).toEqual([false, false, false, false])

    await router.push('/docs/requirements')
    await flushPromises()
    expect(open()).toEqual([false, true, false, false])

    await router.push('/docs/workspace')
    await flushPromises()
    expect(open()).toEqual([false, false, true, false])
  })

  it('a closed group opens on click', async () => {
    const { wrapper } = await mountAt('/docs')
    const first = wrapper.get('details')
    expect((first.element as HTMLDetailsElement).open).toBe(false)

    first.element.querySelector('summary')!.click()
    await flushPromises()

    expect((first.element as HTMLDetailsElement).open).toBe(true)
  })

  it('has no accessibility violations', async () => {
    const { wrapper } = await mountAt('/docs/trash')

    expect(wrapper.find('[aria-current="page"]').text()).toBe('Trash')
    await expectNoA11yViolations(wrapper)
  })
})
