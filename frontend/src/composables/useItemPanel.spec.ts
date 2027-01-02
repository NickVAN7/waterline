import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, ref } from 'vue'
import { createRouter, createWebHistory, type Router } from 'vue-router'

import ConfirmDialog from '@/components/ConfirmDialog.vue'
import ItemPanel from '@/components/ItemPanel.vue'
import { stubDialog, stubWidth } from '@/test/overlay'

import { useItemPanel } from './useItemPanel'

// What the panel shows: a field, unsaved once something is typed in it.
const Detail = {
  data: () => ({ text: '' }),
  computed: { dirty: (page: { text: string }) => page.text !== '' },
  template: '<input v-model="text" aria-label="Title" />',
}

/** A list page of the smallest kind: a button that opens TA-7, the panel, and what a delete says. */
function listPage(options: { deletedText?: (id: string) => string }) {
  return defineComponent({
    components: { ConfirmDialog, Detail, ItemPanel },
    setup: () =>
      useItemPanel<number, { dirty: boolean }>({
        parse: (open) => (/^TA-\d+$/.test(open) ? Number(open.slice(3)) : null),
        format: (id) => `TA-${id}`,
        projectKey: () => 'ERP',
        allowed: ref(true),
        reload: () => Promise.resolve(),
        ...options,
      }),
    template: `
      <h1>Tasks</h1>
      <button @click="go(7)">Open TA-7</button>
      <p role="status">{{ said }}</p>
      <ItemPanel
        v-if="panelId"
        ref="panel"
        :title="'ERP-TA-' + panelId"
        :label="'Task ERP-TA-' + panelId"
        @dismiss="dismiss"
        @closed="closed"
      >
        <Detail ref="detail" />
        <button @click="deleted('Go-live')">Delete</button>
      </ItemPanel>
      <ConfirmDialog ref="discarding" />
    `,
  })
}

let router: Router
let unmount: () => void

/** Home, then the list at `at`: two entries of the browser's own history, which records the entry
 * before (the memory history doesn't). */
async function mountAt(
  at: string,
  options: { deletedText?: (id: string) => string } = {},
  state?: { deleted: string },
) {
  router = createRouter({
    history: createWebHistory(),
    routes: [
      { path: '/', component: { template: '<h1>Home</h1>' } },
      { path: '/tasks', component: listPage(options) },
    ],
  })
  await router.push('/')
  const wrapper = mount(
    { template: '<main><RouterView /></main>' },
    { global: { plugins: [router] }, attachTo: document.body },
  )
  unmount = () => wrapper.unmount()
  await router.push({ ...router.resolve(at), state })
  await flushPromises()
}

const panel = () => document.querySelector('aside')
const named = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('button')].find(
    (b) => b.textContent!.trim() === label || b.getAttribute('aria-label') === label,
  )!
async function press(label: string) {
  named(label).click()
  await flushPromises()
}
// The browser goes Back and forward in a later task.
const arrivesAt = (path: string) =>
  vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe(path))

beforeEach(() => {
  stubDialog()
  stubWidth(true)
})
afterEach(() => {
  unmount()
  // Its popstate listener would answer the next test's Back.
  router.options.history.destroy()
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('useItemPanel', () => {
  // Bug: whatever `?open=` holds taken for an item, so a mistyped link opens an empty panel.
  it('an unknown ?open= opens nothing', async () => {
    await mountAt('/tasks?open=nope')

    expect(document.querySelector('h1')!.textContent).toBe('Tasks')
    expect(panel()).toBeNull()
  })

  // Bug: closing replaces or adds an entry, so history grows with each opening.
  it('closes with Back when the list is the entry before', async () => {
    await mountAt('/tasks')
    await press('Open TA-7')
    expect(router.currentRoute.value.fullPath).toBe('/tasks?open=TA-7')
    expect(panel()!.getAttribute('aria-label')).toBe('Task ERP-TA-7')

    await press('Close')

    await arrivesAt('/tasks')
    await vi.waitFor(() => expect(panel()).toBeNull())
    // Gone Back, the opening is still the entry ahead.
    router.forward()
    await arrivesAt('/tasks?open=TA-7')
  })

  // Bug: Back on a shared link leaves the list for whatever page came before it.
  it('replaces the entry on a shared link', async () => {
    await mountAt('/tasks?open=TA-7')
    expect(panel()!.getAttribute('aria-label')).toBe('Task ERP-TA-7')

    await press('Close')

    await arrivesAt('/tasks')
    expect(panel()).toBeNull()
    // Replaced, not added to: the entry before is still the page before the link.
    router.back()
    await arrivesAt('/')
  })

  // Bug: the route changes under unsaved edits, or Keep editing closes the panel anyway.
  it("asks before it drops edits, and stays when they're kept", async () => {
    await mountAt('/tasks?open=TA-7')
    const field = document.querySelector<HTMLInputElement>('input[aria-label=Title]')!
    field.value = 'Card payments'
    field.dispatchEvent(new Event('input'))
    await flushPromises()

    await press('Close')

    const asked = document.querySelector('dialog[open]')!
    expect(asked.textContent).toContain('Discard your changes?')
    expect(asked.textContent).toContain(
      "Your edits to ERP-TA-7 aren't saved. Closing the panel discards them.",
    )

    await press('Keep editing')

    expect(document.querySelector('dialog[open]')).toBeNull()
    expect(router.currentRoute.value.fullPath).toBe('/tasks?open=TA-7')
    expect(panel()!.querySelector<HTMLInputElement>('input[aria-label=Title]')!.value).toBe(
      'Card payments',
    )
  })

  // Bug: the default "moved to Trash." said of an item that has no Trash (S5-C11's milestones).
  it("says the page's own words for a deleted item", async () => {
    await mountAt('/tasks?open=TA-7', { deletedText: (name) => `${name} deleted.` })

    await press('Delete')

    await vi.waitFor(() =>
      expect(document.querySelector('[role=status]')!.textContent).toBe('Go-live deleted.'),
    )
    expect(panel()).toBeNull()
  })

  // Bug: the note stays in the browser's entry, so every reload of the list says it again.
  it('says an item deleted on its own page once, not on a reload', async () => {
    await mountAt('/tasks', {}, { deleted: 'ERP-TA-7' })

    await vi.waitFor(() =>
      expect(document.querySelector('p[role=status]')!.textContent).toBe(
        'ERP-TA-7 moved to Trash.',
      ),
    )
    // What a reload would read: the page's own entry in the browser's history.
    expect(window.history.state.current).toBe('/tasks')
    expect(window.history.state.deleted).toBeUndefined()
  })
})
