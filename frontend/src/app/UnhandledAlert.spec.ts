import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, RouterView, useRoute } from 'vue-router'

import { useActionFailure } from '@/composables/useActionFailure'
import { expectNoA11yViolations } from '@/test/a11y'
import { stubDialog, stubResizeObserver } from '@/test/overlay'

import UnhandledAlert from './UnhandledAlert.vue'
import { UNHANDLED_ERRORS, UNHANDLED_MESSAGE } from './unhandledErrors'

beforeEach(() => {
  stubResizeObserver()
  stubDialog()
})
afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})
enableAutoUnmount(afterEach)

/** The alert above a page, as `App.vue` has it; `/breaks` is a page that fails as it's made. */
async function mountApp() {
  const state = useActionFailure()
  const fail = async () => {
    await state.show(UNHANDLED_MESSAGE, undefined)
    await flushPromises()
  }
  const page = {
    template: `<main><h1>Page</h1><button id="save">Save</button>
      <dialog id="outer"><h2>Edit</h2><button id="send">Send</button>
        <dialog id="inner"><h2>Delete?</h2></dialog></dialog></main>`,
  }
  const breaks = defineComponent(() => {
    void state.show(UNHANDLED_MESSAGE, undefined)
    return () => h('main', h('h1', 'Broken'))
  })
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: page },
      { path: '/other', component: page },
      { path: '/breaks', component: breaks },
    ],
  })
  await router.push('/')
  const Root = defineComponent(() => {
    const route = useRoute()
    return () => [h(UnhandledAlert), h(RouterView, { key: route.path })]
  })
  mount(Root, {
    global: { plugins: [router], provide: { [UNHANDLED_ERRORS as symbol]: state } },
    attachTo: document.body,
  })
  await flushPromises()
  return { state, fail, router }
}

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const alerts = () => document.querySelectorAll('[role=alert]')
const dismiss = async () => {
  find('[aria-label="Dismiss alert"]').click()
  await flushPromises()
}

describe('UnhandledAlert (UI-FBK-18)', () => {
  it('leaves focus on the control that failed, and Dismiss goes back to it', async () => {
    const { fail } = await mountApp()
    find('#save').focus()

    await fail()

    expect(alerts()).toHaveLength(1)
    expect(document.activeElement).toBe(find('#save'))
    await expectNoA11yViolations(document.body)
    find('[aria-label="Dismiss alert"]').focus()
    await dismiss()
    expect(alerts()).toHaveLength(0)
    expect(document.activeElement).toBe(find('#save'))
  })

  it('keeps focus in the alert when the error repeats, and still goes back to the control', async () => {
    const { fail } = await mountApp()
    find('#save').focus()
    await fail()
    find('[aria-label="Dismiss alert"]').focus()

    await fail()

    expect(document.activeElement).toBe(alerts()[0])
    await dismiss()
    expect(document.activeElement).toBe(find('#save'))
  })

  it('shows in the innermost open dialog, then moves out as each closes', async () => {
    const { fail } = await mountApp()
    const outer = find<HTMLDialogElement>('#outer')
    const inner = find<HTMLDialogElement>('#inner')
    outer.showModal()
    inner.showModal()

    await fail()
    expect(alerts()[0]!.closest('dialog')).toBe(inner)

    inner.close()
    await flushPromises()
    expect(alerts()[0]!.closest('dialog')).toBe(outer)

    outer.close()
    await flushPromises()
    expect(alerts()).toHaveLength(1)
    expect(alerts()[0]!.closest('dialog')).toBeNull()
  })

  it("in a dialog, Dismiss goes to the dialog's title when nothing had focus, and is said there", async () => {
    const { fail } = await mountApp()
    find<HTMLDialogElement>('#outer').showModal()
    await fail()

    await dismiss()

    expect(document.activeElement).toBe(find('#outer h2'))
    await vi.waitFor(() => expect(find('#outer').textContent).toContain('Alert dismissed'))
  })

  it("goes when another page opens, but not on a list's query", async () => {
    const { fail, router } = await mountApp()
    await fail()

    await router.push('/?offset=50')
    expect(alerts()).toHaveLength(1)

    await router.push('/other')
    await flushPromises()
    expect(alerts()).toHaveLength(0)
  })

  it("shows the new page's own error, though opening it clears the last one", async () => {
    const { fail, router } = await mountApp()
    await fail()

    await router.push('/breaks')
    await flushPromises()

    expect(alerts()).toHaveLength(1)
  })
})
