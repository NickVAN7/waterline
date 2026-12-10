import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { expectNoA11yViolations } from '@/test/a11y'
import { stubResizeObserver } from '@/test/overlay'

import StatusMenu from './StatusMenu.vue'

const OPTIONS = [
  { value: 'todo', label: 'To do' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'done', label: 'Done' },
]

async function mountMenu(props: { note?: string; blockedBy?: string } = {}) {
  const wrapper = mount(StatusMenu, {
    props: { name: 'PMT-TA-7', status: 'in_progress', options: OPTIONS, ...props },
    global: { plugins: [PrimeVue], stubs: { transition: false } },
    attachTo: document.body,
  })
  await flushPromises()
  return wrapper
}

const items = () => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')]
const list = () => document.querySelector<HTMLElement>('[role=menu]')!
const run = (li: HTMLElement) =>
  li.querySelector<HTMLElement>('[data-pc-section=itemcontent]')!.click()

beforeEach(stubResizeObserver)
afterEach(() => {
  document.body.innerHTML = ''
})
enableAutoUnmount(afterEach)

describe('StatusMenu', () => {
  it('lists the options, the current one marked and not a choice (DL-395)', async () => {
    const wrapper = await mountMenu()

    await wrapper.get('button').trigger('click')
    await flushPromises()

    expect(wrapper.get('button').attributes('aria-label')).toBe('Change status of PMT-TA-7')
    expect(items().map((li) => li.textContent!.trim())).toEqual([
      'To do',
      'In progress (current)',
      'Done',
    ])
    expect(items().map((li) => li.getAttribute('aria-disabled'))).toEqual([null, 'true', null])
    await expectNoA11yViolations(document.body)
  })

  it('emits the status chosen, and nothing for the current one', async () => {
    const wrapper = await mountMenu()
    await wrapper.get('button').trigger('click')
    await flushPromises()

    run(items()[1]!)
    run(items()[2]!)

    expect(wrapper.emitted('change')).toEqual([['done']])
  })

  it('describes the list with the note when there is one', async () => {
    const wrapper = await mountMenu({ note: 'Approved is set by an approval.' })
    await wrapper.get('button').trigger('click')
    await flushPromises()

    expect(document.getElementById(list().getAttribute('aria-describedby')!)!.textContent).toBe(
      'Approved is set by an approval.',
    )
  })

  it('has no description without a note', async () => {
    const wrapper = await mountMenu()
    await wrapper.get('button').trigger('click')
    await flushPromises()

    expect(list().hasAttribute('aria-describedby')).toBe(false)
  })

  it('is blocked, pointing at the reason, and opens nothing while blocked (UI-TOK-10)', async () => {
    const wrapper = await mountMenu({ blockedBy: 'board-hint' })

    await wrapper.get('button').trigger('click')
    await flushPromises()

    expect(wrapper.get('button').attributes('aria-disabled')).toBe('true')
    expect(wrapper.get('button').attributes('aria-describedby')).toBe('board-hint')
    expect(items()).toEqual([])
  })
})
