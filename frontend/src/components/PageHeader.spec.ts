import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'

import { expectNoA11yViolations } from '@/test/a11y'

import PageHeader from './PageHeader.vue'

afterEach(() => {
  document.body.innerHTML = ''
})

describe('PageHeader', () => {
  it("is the page's one h1, with its primary actions beside it (UI-SHL-8)", async () => {
    const wrapper = mount(PageHeader, {
      props: { title: 'Workspace staff' },
      slots: { default: '<button type="button">Add person</button>' },
      attachTo: document.body,
    })

    expect(wrapper.findAll('h1').map((h) => h.text())).toEqual(['Workspace staff'])
    expect(wrapper.get('button').text()).toBe('Add person')
    await expectNoA11yViolations(wrapper)
  })

  it('renders no actions container without actions', () => {
    const wrapper = mount(PageHeader, { props: { title: 'Users' } })

    expect([...wrapper.get('h1').element.parentElement!.children].map((el) => el.tagName)).toEqual([
      'H1',
    ])
  })

  it('draws what follows the title beside it, outside the h1', () => {
    const wrapper = mount(PageHeader, {
      props: { title: 'Acme overview' },
      slots: { 'after-title': '<span class="after">(acme)</span>' },
    })

    expect(wrapper.get('h1').text()).toBe('Acme overview')
    expect(wrapper.get('h1').find('.after').exists()).toBe(false)
    expect(wrapper.get('.after').element.previousElementSibling).toBe(wrapper.get('h1').element)
  })
})
