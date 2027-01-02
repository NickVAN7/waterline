import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { expectNoA11yViolations } from '@/test/a11y'

import Button from './Button.vue'

afterEach(() => {
  document.body.innerHTML = ''
})
enableAutoUnmount(afterEach)

const REASON = 'No changes to save'
function mountSave(props: { blocked?: boolean; reason?: string }) {
  const wrapper = mount(Button, {
    props,
    slots: { default: 'Save profile' },
    attachTo: document.body,
  })
  const button = wrapper.get('button')
  return {
    wrapper,
    button,
    /** What `aria-describedby` points at. */
    described: () => document.getElementById(button.attributes('aria-describedby') ?? ''),
    // jsdom only guesses at `:focus-visible`: focus as from the keyboard (`tip.spec.ts`).
    focusByKeyboard: () => {
      vi.spyOn(button.element, 'matches').mockImplementation((s) => s === ':focus-visible')
      button.element.focus()
    },
  }
}
/** What the tooltip says, or null while none shows. */
const tooltip = () => document.querySelector('[role=tooltip]:not([hidden])')?.textContent ?? null

describe('Button', () => {
  it('is a plain button that emits clicks', async () => {
    const wrapper = mount(Button, { slots: { default: 'Save changes' }, attachTo: document.body })

    await wrapper.get('button').trigger('click')

    expect(wrapper.get('button').attributes('type')).toBe('button')
    expect(wrapper.text()).toBe('Save changes')
    expect(wrapper.emitted('click')).toHaveLength(1)
    await expectNoA11yViolations(wrapper)
  })

  it('while pending shows its pending label, stays focusable, and ignores clicks', async () => {
    const wrapper = mount(Button, {
      props: { pending: true, pendingLabel: 'Signing in…', type: 'submit' },
      slots: { default: 'Sign in' },
      attachTo: document.body,
    })
    const button = wrapper.get('button')

    await button.trigger('click')

    expect(button.attributes('aria-disabled')).toBe('true')
    expect(button.attributes('disabled')).toBeUndefined()
    expect(button.text()).toBe('Signing in…')
    expect(wrapper.emitted('click')).toBeUndefined()
    await expectNoA11yViolations(wrapper)
  })

  it('keeps the width it had while pending, and lets go after', async () => {
    const wrapper = mount(Button, {
      props: { variant: 'secondary' },
      slots: { default: 'Check again' },
      attachTo: document.body,
    })
    // jsdom has no layout: give the button the width a browser would have measured.
    Object.defineProperty(wrapper.get('button').element, 'offsetWidth', { value: 117 })

    await wrapper.setProps({ pending: true })
    expect(wrapper.get('button').element.style.minWidth).toBe('117px')

    await wrapper.setProps({ pending: false })
    expect(wrapper.get('button').element.style.minWidth).toBe('')
  })

  it('stops a pending submit button from submitting its form again', async () => {
    let submits = 0
    const form = document.createElement('form')
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      submits += 1
    })
    document.body.append(form)
    const wrapper = mount(Button, {
      props: { pending: true, type: 'submit' },
      slots: { default: 'Save' },
      attachTo: form,
    })

    await wrapper.get('button').trigger('click')

    expect(submits).toBe(0)
  })

  it('while blocked keeps its label, stays focusable, and neither clicks nor submits (UI-FRM-15)', async () => {
    let submits = 0
    const form = document.createElement('form')
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      submits += 1
    })
    document.body.append(form)
    const wrapper = mount(Button, {
      props: { blocked: true, type: 'submit' },
      slots: { default: 'Create project' },
      attachTo: form,
    })
    const button = wrapper.get('button')

    await button.trigger('click')

    expect(button.attributes('aria-disabled')).toBe('true')
    expect(button.attributes('disabled')).toBeUndefined()
    expect(button.text()).toBe('Create project')
    expect(wrapper.emitted('click')).toBeUndefined()
    expect(submits).toBe(0)
    // Drawn as unavailable with the disabled tokens, not the accent (UI-TOK-10).
    expect(button.classes()).toEqual(
      expect.arrayContaining(['bg-disabled-bg', 'text-disabled-text', 'border-disabled-border']),
    )
    expect(button.classes()).not.toContain('bg-accent')
  })

  // R0f.2, DL-486. Bugs: the reason only for a mouse, in the button's name, or on the page at rest.
  it("a blocked button's reason is its description, and shows on focus", async () => {
    const { wrapper, button, described, focusByKeyboard } = mountSave({
      blocked: true,
      reason: REASON,
    })

    expect(described()?.textContent).toBe(REASON)
    // `hidden` keeps it off the page and out of the name; inside, `Button` keeps its one root.
    expect(described()!.hidden).toBe(true)
    expect(button.element.contains(described())).toBe(true)
    expect(tooltip()).toBeNull()
    await expectNoA11yViolations(wrapper)

    focusByKeyboard()

    expect(tooltip()).toBe(REASON)
  })

  // Bug: a changed form's Save still says there is nothing to save.
  it('a reason says nothing once the button is not blocked, a tooltip that shows going too', async () => {
    const { wrapper, button, focusByKeyboard } = mountSave({ blocked: true, reason: REASON })
    focusByKeyboard()
    expect(tooltip()).toBe(REASON)

    await wrapper.setProps({ blocked: false })

    expect(tooltip()).toBeNull()
    expect(button.attributes('aria-describedby')).toBeUndefined()
    expect(button.text()).toBe('Save profile')
    button.element.blur()
    button.element.focus()
    expect(tooltip()).toBeNull()
  })

  // Project settings has two. Bug: one fixed id, so both point at the first.
  it('two blocked buttons each point at their own reason', () => {
    const wrapper = mount(
      {
        components: { Button },
        template: `<Button blocked reason="No changes to save">Save settings</Button>
          <Button blocked reason="Choose a level first">Save restriction</Button>`,
      },
      { attachTo: document.body },
    )

    const reasons = wrapper
      .findAll('button')
      .map((b) => document.getElementById(b.attributes('aria-describedby') ?? '')?.textContent)
    expect(reasons).toEqual(['No changes to save', 'Choose a level first'])
  })
})
