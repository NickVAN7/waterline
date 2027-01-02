import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'

import { expectNoA11yViolations } from '@/test/a11y'
import { testRouter } from '@/test/router'

import PageTabs from './PageTabs.vue'

afterEach(() => {
  document.body.innerHTML = ''
})

const BACKLOG = '/acme/projects/ERP/tasks/backlog'
const BOARD = '/acme/projects/ERP/tasks/board?q=tax'

/** Two tabs, Board the current one, on `path`. */
async function mountTabs(path = '/') {
  return mount(PageTabs, {
    props: {
      label: 'Task views',
      tabs: [
        { label: 'Backlog', to: BACKLOG, current: false },
        { label: 'Board', to: BOARD, current: true },
      ],
    },
    attrs: { class: '-mt-3' },
    global: { plugins: [await testRouter(path)] },
    attachTo: document.body,
  })
}

describe('PageTabs', () => {
  // R0f.1. Bug: the router's own match marks a tab too (Backlog's page here), beside the one the
  // page says is current.
  it('marks the current tab', async () => {
    const wrapper = await mountTabs(BACKLOG)

    expect(
      wrapper
        .findAll('a')
        .map((a) => [a.text(), a.attributes('href'), a.attributes('aria-current')]),
    ).toEqual([
      ['Backlog', BACKLOG, undefined],
      ['Board', BOARD, 'page'],
    ])
    await expectNoA11yViolations(wrapper)
  })

  it('names its nav', async () => {
    const wrapper = await mountTabs()

    expect(wrapper.element.tagName).toBe('NAV')
    expect(wrapper.attributes('aria-label')).toBe('Task views')
  })

  // UI-TOK-9, UI-SHL-16; TD-112: forced colors would draw a transparent border on the others.
  it('draws the current tab with an accent bar, the others with no border at all', async () => {
    const wrapper = await mountTabs()
    const [backlog, board] = wrapper.findAll('a')

    expect(wrapper.classes()).toEqual(
      expect.arrayContaining(['flex', 'flex-wrap', 'gap-x-4', 'border-b', '-mt-3']),
    )
    const shared = ['-mb-px', 'px-3', 'pb-3', 'text-lg', 'font-medium', 'no-underline']
    expect(board!.classes()).toEqual(
      expect.arrayContaining([...shared, 'border-b-3', 'border-accent', 'text-text']),
    )
    expect(backlog!.classes()).toEqual(expect.arrayContaining([...shared, 'text-text-muted']))
    expect(backlog!.classes().filter((name) => name.startsWith('border'))).toEqual([])
  })
})
