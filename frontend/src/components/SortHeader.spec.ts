import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { expectNoA11yViolations } from '@/test/a11y'

import Icon, { type IconName } from './Icon.vue'
import SortHeader, { sortState } from './SortHeader.vue'

enableAutoUnmount(afterEach)

const VALUES: [string, string] = ['priority', '-priority']
const mountHeader = (sort: string) =>
  mount(SortHeader, { props: { label: 'Priority', values: VALUES, sort } })
const drawn = (name: IconName) => mount(Icon, { props: { name } }).find('svg').element.innerHTML

describe('SortHeader (S4-C15, UI-TBL-2)', () => {
  it.each([
    ['', 'priority', 'arrows-up-down', true],
    ['priority', '-priority', 'arrow-up', false],
    ['-priority', '', 'arrow-down', false],
    ['number', 'priority', 'arrows-up-down', true],
  ] as const)(
    "sorted by '%s', a click sorts by '%s', its icon %s",
    async (sort, next, icon, muted) => {
      const wrapper = mountHeader(sort)
      const button = wrapper.get('button')

      expect(button.text()).toBe('Priority')
      expect(button.attributes('data-sort')).toBe('priority')
      expect(button.find('svg').element.innerHTML).toBe(drawn(icon))
      expect(button.find('svg').classes('text-text-muted')).toBe(muted)
      await button.trigger('click')

      expect(wrapper.emitted('sort')).toEqual([[next]])
    },
  )

  // A sticky header's button the page left under the app's sticky header (S4-C15, CI): focus
  // scrolls the page by the overlap, past its scroll padding, and only when there is one.
  it.each([
    [10, -70],
    [120, undefined],
  ])('focused at y=%i under 80px of scroll padding, scrolls the page by %s', async (top, by) => {
    document.documentElement.style.scrollPaddingTop = '80px'
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
    const wrapper = mount(SortHeader, {
      props: { label: 'Priority', values: VALUES, sort: '' },
      attachTo: document.body,
    })
    const button = wrapper.get('button').element
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue({ top } as DOMRect)

    button.focus()
    await new Promise(requestAnimationFrame)

    expect(scrollBy.mock.calls).toEqual(by === undefined ? [] : [[{ top: by }]])
    document.documentElement.style.scrollPaddingTop = ''
    scrollBy.mockRestore()
  })

  it("gives the th's aria-sort", () => {
    expect(sortState(VALUES, 'priority')).toBe('ascending')
    expect(sortState(VALUES, '-priority')).toBe('descending')
    expect(sortState(VALUES, '')).toBe('none')
  })

  it('has no axe violations in a header', async () => {
    const table = mount(
      {
        components: { SortHeader },
        template:
          '<table><thead><tr><th aria-sort="ascending"><SortHeader label="Priority" :values="[\'priority\', \'-priority\']" sort="priority" /></th></tr></thead></table>',
      },
      { attachTo: document.body },
    )
    expect(table.get('th button').text()).toBe('Priority')
    await expectNoA11yViolations(table)
  })
})
