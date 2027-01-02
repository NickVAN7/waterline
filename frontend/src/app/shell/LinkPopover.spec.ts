import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { expectNoA11yViolations } from '@/test/a11y'
import { stubResizeObserver } from '@/test/overlay'
import { testRouter } from '@/test/router'

import LinkPopover, { type PopoverLink } from './LinkPopover.vue'

const link = (id: string): PopoverLink => ({ id, label: `Link ${id}`, to: `/${id}` })

beforeEach(stubResizeObserver)
afterEach(() => {
  document.body.innerHTML = ''
})

describe('LinkPopover', () => {
  it('renders groups with their headings', async () => {
    const groups = [
      { label: 'Favorites', links: [link('a')] },
      { label: 'Empty', links: [] },
      { label: 'Everything', links: [link('b'), link('c')] },
    ]
    const wrapper = mount(LinkPopover, {
      props: { name: 'Projects', links: groups.flatMap((g) => g.links), groups },
      global: { plugins: [await testRouter('/'), PrimeVue], stubs: { transition: false } },
      slots: { button: 'Projects' },
      attachTo: document.body,
    })
    await flushPromises()
    await wrapper.get('button').trigger('click')
    await flushPromises()

    const rendered = [...document.querySelectorAll('[role=group]')]
    expect(
      rendered.map((g) => [
        document.getElementById(g.getAttribute('aria-labelledby')!)?.textContent?.trim(),
        [...g.querySelectorAll('li a')].map((a) => a.getAttribute('href')),
      ]),
    ).toEqual([
      ['Favorites', ['/a']],
      ['Everything', ['/b', '/c']],
    ])
    await expectNoA11yViolations(document.body)
  })

  // R0g.2, UI-TOK-9. Bugs: bold text alone marks it; the bar on every row, which forced colors
  // would draw (TD-112); names that don't line up.
  it('the current one has the bar', async () => {
    const wrapper = mount(LinkPopover, {
      props: { name: 'Projects', links: [link('a'), link('b')], currentId: 'b' },
      global: { plugins: [await testRouter('/'), PrimeVue], stubs: { transition: false } },
      slots: { button: 'Projects' },
      attachTo: document.body,
    })
    await flushPromises()
    await wrapper.get('button').trigger('click')
    await flushPromises()

    const [other, current] = [...document.querySelectorAll('[role=dialog] li a')]
    expect(current!.getAttribute('aria-current')).toBe('true')
    expect([...current!.classList]).toEqual(
      expect.arrayContaining([
        'ml-px',
        'border-l-3',
        'border-accent',
        'bg-selected',
        'pl-2',
        'font-semibold',
      ]),
    )
    // No hover tint over the selected one.
    expect([...current!.classList]).not.toContain('hover:bg-hover')
    expect(other!.getAttribute('aria-current')).toBeNull()
    // The bar's width as padding instead, so the names line up.
    expect([...other!.classList]).toEqual(expect.arrayContaining(['pl-3', 'hover:bg-hover']))
    expect([...other!.classList]).not.toContain('border-l-3')
    await expectNoA11yViolations(document.body)
  })
})

enableAutoUnmount(afterEach)
