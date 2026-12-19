import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import { expectNoA11yViolations } from '@/test/a11y'

import DetailsGroup from './DetailsGroup.vue'
import ItemDetails from './ItemDetails.vue'

const FACT = '<div><dt>Priority</dt><dd>High</dd></div>'

describe('ItemDetails and DetailsGroup (DL-451)', () => {
  // Bug: the groups' h3s with no h2 above them, skipping a level beside Description's h2.
  it('heads the details "Details" for screen readers, each group an h3 over its grid', async () => {
    const wrapper = mount(
      {
        components: { ItemDetails, DetailsGroup },
        template: `<main><ItemDetails><DetailsGroup heading="Overview" list>${FACT}</DetailsGroup></ItemDetails></main>`,
      },
      { attachTo: document.body },
    )

    const region = wrapper.get('section[aria-labelledby]')
    const h2 = wrapper.get('h2')
    expect([h2.text(), h2.classes()]).toEqual(['Details', ['sr-only']])
    expect(region.attributes('aria-labelledby')).toBe(h2.attributes('id'))
    expect(wrapper.get('h3').text()).toBe('Overview')
    expect(wrapper.get('h3 + dl').text()).toBe('PriorityHigh')
    await expectNoA11yViolations(wrapper)
    wrapper.unmount()
  })

  it('with a summary, shows it and holds the groups in a closed More details', async () => {
    const wrapper = mount(
      {
        components: { ItemDetails, DetailsGroup },
        template: `<main><ItemDetails><template #summary>${FACT}</template><DetailsGroup heading="Overview" list>${FACT}</DetailsGroup></ItemDetails></main>`,
      },
      { attachTo: document.body },
    )

    expect(wrapper.get('section > dl').text()).toBe('PriorityHigh')
    const details = wrapper.get('details')
    expect(details.attributes('open')).toBeUndefined()
    expect(details.get('summary').text()).toBe('More details')
    expect(details.get('h3').text()).toBe('Overview')
    await expectNoA11yViolations(wrapper)
    wrapper.unmount()
  })

  it('without a summary, renders the groups as before', async () => {
    const wrapper = mount(
      {
        components: { ItemDetails, DetailsGroup },
        template: `<main><ItemDetails><DetailsGroup heading="Overview" list>${FACT}</DetailsGroup></ItemDetails></main>`,
      },
      { attachTo: document.body },
    )

    expect(wrapper.find('details').exists()).toBe(false)
    await expectNoA11yViolations(wrapper)
    wrapper.unmount()
  })

  // Bug: a form's fields inside a `dl`, which may hold only term and value groups.
  it("holds a form's fields in a div, not a dl, without `list`", () => {
    const wrapper = mount(DetailsGroup, {
      props: { heading: 'People' },
      slots: { default: '<input aria-label="Assignee" />' },
    })

    expect(wrapper.find('dl').exists()).toBe(false)
    expect(wrapper.get('h3 + div').find('input').exists()).toBe(true)
  })
})
