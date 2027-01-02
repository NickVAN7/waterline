import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'

import { expectNoA11yViolations } from '@/test/a11y'

import TextField from './TextField.vue'

afterEach(() => {
  document.body.innerHTML = ''
})

function field(props: Record<string, unknown> = {}) {
  return mount(TextField, {
    props: { id: 'email', label: 'Email', modelValue: '', ...props },
    attachTo: document.body,
  })
}

describe('TextField', () => {
  it('has a visible label tied to its input, and binds its value', async () => {
    const wrapper = field()

    await wrapper.get('input').setValue('casey@harbor.example')

    expect(wrapper.get('label').attributes('for')).toBe('email')
    expect(wrapper.get('label').text()).toBe('Email')
    expect(wrapper.emitted('update:modelValue')).toEqual([['casey@harbor.example']])
    await expectNoA11yViolations(wrapper)
  })

  it('marks a required field with a hidden asterisk and aria-required', async () => {
    const wrapper = field({ required: true })

    expect(wrapper.get('label span').attributes('aria-hidden')).toBe('true')
    expect(wrapper.get('label span').text()).toBe('*')
    expect(wrapper.get('input').attributes('aria-required')).toBe('true')
    await expectNoA11yViolations(wrapper)
  })

  it('ties help text and an error to the input, and marks it invalid', async () => {
    const wrapper = field({ help: 'Your work address.', error: 'Enter an email address.' })
    const input = wrapper.get('input')

    expect(input.attributes('aria-describedby')).toBe('email-help email-error')
    expect(input.attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('#email-help').text()).toBe('Your work address.')
    expect(wrapper.get('#email-error').text()).toBe('Enter an email address.')
    await expectNoA11yViolations(wrapper)
  })

  it('has no error state until there is an error', () => {
    const input = field().get('input')

    expect(input.attributes('aria-invalid')).toBeUndefined()
    expect(input.attributes('aria-describedby')).toBeUndefined()
  })

  // R0f.5, UI-TOK-3. Bugs: `disabled`, which takes no focus, so it can't be copied; the usual
  // classes kept beside the grey ones, the stylesheet's order deciding which show.
  it('read-only, takes focus and is grey with muted text', async () => {
    const wrapper = field({ readonly: true, modelValue: 'casey@harbor.example' })
    const input = wrapper.get('input')

    expect(input.attributes('readonly')).toBeDefined()
    expect(input.attributes('disabled')).toBeUndefined()
    expect(input.classes()).toEqual(
      expect.arrayContaining(['border', 'border-border', 'bg-disabled-bg', 'text-text-muted']),
    )
    expect(input.classes()).not.toContain('bg-bg')
    expect(input.classes()).not.toContain('text-text')
    input.element.focus()
    expect(document.activeElement).toBe(input.element)
    await expectNoA11yViolations(wrapper)

    // Without it, as before.
    await wrapper.setProps({ readonly: false })
    expect(input.attributes('readonly')).toBeUndefined()
    expect(input.classes()).toEqual(
      expect.arrayContaining(['border', 'border-border', 'bg-bg', 'text-text']),
    )
    expect(input.classes()).not.toContain('bg-disabled-bg')
  })

  it('takes focus when asked', () => {
    const wrapper = field()

    ;(wrapper.vm as unknown as { focus: () => void }).focus()

    expect(document.activeElement).toBe(wrapper.get('input').element)
  })
})
