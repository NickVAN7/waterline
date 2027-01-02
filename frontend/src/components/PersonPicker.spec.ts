import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/client'
import { ANNOUNCE_DELAY_MS } from '@/composables/useAnnouncer'
import { expectNoA11yViolations } from '@/test/a11y'
import { choosePerson } from '@/test/picker'

import PersonPicker, {
  personSearch,
  remaining,
  type Person,
  type PersonPage,
} from './PersonPicker.vue'

const ANN: Person = { user_id: 'u-ann', name: 'Ann Lee', email: 'ann@acme.example' }
const BO: Person = { user_id: 'u-bo', name: 'Bo Diaz', email: 'bo@acme.example' }
// A page of people, with how many more the server has past it.
const page = (items: Person[], more = 0): PersonPage => ({ items, more })
const UNREACHABLE = new ApiError(503, { code: 'network_error', message: '', details: {} })

function mountPicker(
  search: (q: string, offset: number) => Promise<PersonPage>,
  modelValue: Person | null = null,
) {
  const wrapper = mount(PersonPicker, {
    props: { id: 'who', label: 'Person', help: 'Search by name.', search, modelValue },
    global: { plugins: [PrimeVue] },
    attachTo: document.body,
  })
  // v-model, as a parent binds it.
  void wrapper.setProps({
    'onUpdate:modelValue': (value: Person | null) => wrapper.setProps({ modelValue: value }),
  })
  return wrapper
}

type Wrapper = ReturnType<typeof mountPicker>

async function type(wrapper: Wrapper, text: string, wait = 400) {
  vi.useFakeTimers()
  const input = wrapper.get<HTMLInputElement>('#who')
  input.element.focus()
  input.element.value = text
  await input.trigger('input')
  await vi.advanceTimersByTimeAsync(wait)
  vi.useRealTimers()
  await flushPromises()
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.useRealTimers()
})
enableAutoUnmount(afterEach)

describe('PersonPicker (DL-422)', () => {
  it('lists what the search finds for the typed text, each with name and email', async () => {
    const search = vi.fn().mockResolvedValue(page([ANN, BO]))
    const wrapper = mountPicker(search)

    await type(wrapper, 'a')

    expect(search).toHaveBeenLastCalledWith('a', 0)
    expect(wrapper.findAll('[role="option"]').map((o) => o.text())).toEqual([
      'Ann Lee (ann@acme.example)',
      'Bo Diaz (bo@acme.example)',
    ])
    expect(wrapper.get('label[for="who"]').text()).toBe('Person')
    // Never a Tab stop, even once it scrolls: the field's arrow keys reach the options (TD-155).
    expect(wrapper.get('#who-list').attributes('tabindex')).toBe('-1')
    await expectNoA11yViolations(wrapper)
  })

  it('opens on focus with the first page, an empty query (DL-137)', async () => {
    const search = vi.fn().mockResolvedValue(page([ANN]))
    const wrapper = mountPicker(search)

    wrapper.get<HTMLInputElement>('#who').element.focus()
    await flushPromises()

    expect(search).toHaveBeenCalledWith('', 0)
    expect(wrapper.findAll('[role="option"]')).toHaveLength(1)
  })

  // UI-FRM-14 (TD-137). Bug: PrimeVue cancels every Esc in the field, so a dialog round it never
  // closed on Esc once the list was shut.
  it('lets Esc through to its dialog once its list is closed, and closes the list first', async () => {
    const wrapper = mountPicker(vi.fn().mockResolvedValue(page([ANN])))
    await type(wrapper, 'a')
    const field = wrapper.get<HTMLInputElement>('#who')
    const esc = () => {
      const event = new KeyboardEvent('keydown', {
        key: 'Escape',
        code: 'Escape',
        bubbles: true,
        cancelable: true,
      })
      field.element.dispatchEvent(event)
      return event
    }
    expect(field.attributes('aria-expanded')).toBe('true')

    expect(esc().defaultPrevented).toBe(true)
    // PrimeVue hides it in a timeout.
    await vi.waitFor(() => expect(field.attributes('aria-expanded')).toBe('false'))
    // What's around the picker still hears it (a popover's Esc, an edit form's own `.prevent`).
    // Bug (S3-C33 review): stopping the key hid it from them.
    const heard = vi.fn()
    document.addEventListener('keydown', heard)
    const closed = esc()
    document.removeEventListener('keydown', heard)
    expect(closed.defaultPrevented).toBe(false)
    expect(heard).toHaveBeenCalledOnce()
    // An outer handler may still cancel it, as the panel's edit form does.
    const cancelled = new KeyboardEvent('keydown', {
      key: 'Escape',
      code: 'Escape',
      bubbles: true,
      cancelable: true,
    })
    document.addEventListener('keydown', (event) => event.preventDefault(), { once: true })
    field.element.dispatchEvent(cancelled)
    expect(cancelled.defaultPrevented).toBe(true)
  })

  // Bug (S4-C15, CI): Esc closed the list, then PrimeVue's debounced search opened it again.
  it('keeps the list closed after Esc, its typed search not yet sent', async () => {
    const search = vi.fn().mockResolvedValue(page([ANN]))
    const wrapper = mountPicker(search)
    await type(wrapper, 'a')
    const field = wrapper.get<HTMLInputElement>('#who')
    expect(field.attributes('aria-expanded')).toBe('true')

    vi.useFakeTimers()
    field.element.value = 'an'
    await field.trigger('input')
    await field.trigger('keydown', { key: 'Escape', code: 'Escape' })
    await vi.advanceTimersByTimeAsync(1000)
    vi.useRealTimers()
    await flushPromises()

    expect(search).not.toHaveBeenCalledWith('an', 0)
    expect(field.attributes('aria-expanded')).toBe('false')
    expect(wrapper.findAll('[role="option"]')).toHaveLength(0)
  })

  it('sets the model to the person chosen, and back to null as the user types again', async () => {
    const wrapper = mountPicker(vi.fn().mockResolvedValue(page([ANN])))
    await type(wrapper, 'ann')
    const input = wrapper.get('#who')
    await input.trigger('keydown', { code: 'ArrowDown', key: 'ArrowDown' })
    await input.trigger('keydown', { code: 'Enter', key: 'Enter' })
    await flushPromises()

    expect(wrapper.props('modelValue')).toEqual(ANN)
    expect(wrapper.get<HTMLInputElement>('#who').element.value).toBe('Ann Lee (ann@acme.example)')

    await type(wrapper, 'an')
    expect(wrapper.props('modelValue')).toBeNull()
  })

  // S5-C0b's UI review. Bug: a name typed over the choice and left saved no one (an e2e covers Enter).
  it('puts the choice back when the text left behind names no one', async () => {
    const wrapper = mountPicker(vi.fn().mockResolvedValue(page([])), ANN)
    await flushPromises()
    const input = wrapper.get<HTMLInputElement>('#who')

    await type(wrapper, '')
    await type(wrapper, 'zz')
    expect(wrapper.props('modelValue')).toBeNull()
    await input.trigger('change')
    await flushPromises()

    expect(wrapper.props('modelValue')).toEqual(ANN)
    expect(input.element.value).toBe('Ann Lee (ann@acme.example)')
  })

  // UI review, pass 2. Bug: a screen reader user last heard "zz", and the field changed back unsaid.
  it('says the choice it puts back', async () => {
    const wrapper = mountPicker(vi.fn().mockResolvedValue(page([])), ANN)
    await flushPromises()
    await type(wrapper, 'zz')
    vi.useFakeTimers()

    await wrapper.get('#who').trigger('change')
    await vi.advanceTimersByTimeAsync(ANNOUNCE_DELAY_MS)

    expect(wrapper.get('p.sr-only[aria-live=polite]').text()).toBe('Person is still Ann Lee.')
  })

  // UI review, pass 2. Bug: PrimeVue closed the list on Enter, and Down couldn't open it again.
  it('keeps its list open on Enter with nobody highlighted, Down then reaching the first', async () => {
    const wrapper = mountPicker(vi.fn().mockResolvedValue(page([ANN])))
    await type(wrapper, 'ann')
    const input = wrapper.get('#who')

    await input.trigger('keydown', { code: 'Enter', key: 'Enter' })
    // PrimeVue hides its list a task later.
    await new Promise((resolve) => setTimeout(resolve))
    await flushPromises()
    expect(input.attributes('aria-expanded')).toBe('true')
    await input.trigger('keydown', { code: 'ArrowDown', key: 'ArrowDown' })
    await input.trigger('keydown', { code: 'Enter', key: 'Enter' })
    await flushPromises()

    expect(wrapper.props('modelValue')).toEqual(ANN)
  })

  it('stays empty once emptied and left, whatever is typed and left after', async () => {
    const wrapper = mountPicker(vi.fn().mockResolvedValue(page([])), ANN)
    await flushPromises()
    const input = wrapper.get<HTMLInputElement>('#who')

    for (const text of ['', 'zz']) {
      await type(wrapper, text)
      await input.trigger('change')
      await flushPromises()

      expect(wrapper.props('modelValue')).toBeNull()
      expect(input.element.value).toBe('')
    }
  })

  it('empties the field when the caller clears the model (an approver added to the list)', async () => {
    const wrapper = mountPicker(vi.fn().mockResolvedValue(page([])), ANN)
    expect(wrapper.get<HTMLInputElement>('#who').element.value).toBe('Ann Lee (ann@acme.example)')

    await wrapper.setProps({ modelValue: null })

    expect(wrapper.get<HTMLInputElement>('#who').element.value).toBe('')
  })

  it('empties the field when the caller takes the choice and clears it at once (DL-422)', async () => {
    // The approver list's way: the model goes from null to the person and back in one tick.
    const wrapper = mount(PersonPicker, {
      props: {
        id: 'who',
        label: 'Person',
        search: vi.fn().mockResolvedValue(page([ANN])),
        modelValue: null,
        // Bound, but kept at null: the caller cleared it.
        'onUpdate:modelValue': () => undefined,
      },
      global: { plugins: [PrimeVue] },
      attachTo: document.body,
    })

    await choosePerson('who', 'ann')

    expect(wrapper.emitted('update:modelValue')).toEqual([[ANN]])
    expect(wrapper.get<HTMLInputElement>('#who').element.value).toBe('')
  })

  it('keeps its list closed when focus has moved on before the search answers', async () => {
    // A dialog's first focus can pass through the field (a browser's own `showModal()` focus
    // before the dialog's `data-autofocus`): the answer, or PrimeVue's open after two frames,
    // must not open the list once focus is elsewhere. Bug: the approvers' list open on opening.
    let answer: (people: PersonPage) => void = () => undefined
    const search = vi.fn(() => new Promise<PersonPage>((resolve) => (answer = resolve)))
    const wrapper = mountPicker(search)
    const elsewhere = document.body.appendChild(document.createElement('button'))

    wrapper.get<HTMLInputElement>('#who').element.focus()
    await flushPromises()
    elsewhere.focus()
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    answer(page([ANN, BO]))
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(search).toHaveBeenCalledWith('', 0)
    expect(document.querySelector('[role="listbox"]')).toBeNull()
  })

  it("doesn't open its list on focus once someone is chosen (DL-137)", async () => {
    const search = vi.fn().mockResolvedValue(page([ANN]))
    const wrapper = mountPicker(search, ANN)

    wrapper.get<HTMLInputElement>('#who').element.focus()
    await flushPromises()

    expect(search).not.toHaveBeenCalled()
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
  })

  it('says a failed search under the field, tied to it, and tells the caller', async () => {
    const wrapper = mountPicker(vi.fn().mockRejectedValue(UNREACHABLE))

    await type(wrapper, 'ann')

    expect(wrapper.get('#who-search-failed').text()).toBe(
      "Couldn't search. Type again to try again.",
    )
    expect(wrapper.get('#who').attributes('aria-describedby')).toBe('who-help who-search-failed')
    // The focus's search failed too: the last is the typed one.
    expect(wrapper.emitted('failed')!.at(-1)).toEqual([UNREACHABLE])
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('clears the failure once a search works again', async () => {
    const search = vi
      .fn()
      .mockRejectedValueOnce(UNREACHABLE)
      .mockResolvedValue(page([ANN]))
    const wrapper = mountPicker(search)
    await type(wrapper, 'ann')

    await type(wrapper, 'anne')

    expect(wrapper.find('#who-search-failed').exists()).toBe(false)
    expect(wrapper.get('#who').attributes('aria-describedby')).toBe('who-help')
  })

  it('announces each failed search, a second in a row too (UI-FRM-6)', async () => {
    const wrapper = mountPicker(vi.fn().mockRejectedValue(UNREACHABLE))
    vi.useFakeTimers()
    const input = wrapper.get<HTMLInputElement>('#who')
    const region = () => wrapper.findAll('[aria-live="polite"]').at(-1)!.text()

    input.element.value = 'ann'
    await input.trigger('input')
    await vi.advanceTimersByTimeAsync(500)
    expect(region()).toBe("Couldn't search. Type again to try again.")

    input.element.value = 'anne'
    await input.trigger('input')
    await vi.advanceTimersByTimeAsync(350)
    expect(region()).toBe('')
    await vi.advanceTimersByTimeAsync(200)
    expect(region()).toBe("Couldn't search. Type again to try again.")
  })

  it('marks the field required and invalid as asked, with its error', async () => {
    const wrapper = mount(PersonPicker, {
      props: {
        id: 'who',
        label: 'Person',
        required: true,
        error: 'Choose someone.',
        search: vi.fn(),
        modelValue: null,
      },
      global: { plugins: [PrimeVue] },
      attachTo: document.body,
    })
    const input = wrapper.get('#who')

    expect(input.attributes('aria-required')).toBe('true')
    expect(input.attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('#who-error').text()).toBe('Choose someone.')
    await expectNoA11yViolations(wrapper)
  })

  describe('past a full page (DL-423)', () => {
    const CY: Person = { user_id: 'u-cy', name: 'Cy Moss', email: 'cy@acme.example' }
    const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')]
    // PrimeVue's status regions: its search result's and its selection's.
    const statuses = () =>
      [...document.querySelectorAll('[role="status"]')].map((region) => region.textContent)
    // Down to the `presses`th option, then Enter, as a keyboard user chooses it.
    async function choose(wrapper: Wrapper, presses: number) {
      const input = wrapper.get('#who')
      const down = { code: 'ArrowDown', key: 'ArrowDown' }
      await Promise.all(Array.from({ length: presses }, () => input.trigger('keydown', down)))
      await input.trigger('keydown', { code: 'Enter', key: 'Enter' })
      await flushPromises()
    }

    it('ends the list with a muted row saying how many more match', async () => {
      const wrapper = mountPicker(vi.fn().mockResolvedValue(page([ANN, BO], 12)))

      await type(wrapper, 'a')

      expect(options().map((o) => o.textContent)).toEqual([
        'Ann Lee (ann@acme.example)',
        'Bo Diaz (bo@acme.example)',
        '12 more matches, click to expand',
      ])
      expect(options()[2]!.querySelector('span')!.className).toBe('text-text-muted')
      // The combobox names the list that scrolls (axe's `scrollable-region-focusable`).
      expect(wrapper.get('#who').attributes('aria-controls')).toBe(
        document.querySelector('[role="listbox"]')!.id,
      )
      await expectNoA11yViolations(wrapper)
    })

    it('says "1 more match" for one', async () => {
      const wrapper = mountPicker(vi.fn().mockResolvedValue(page([ANN], 1)))

      await type(wrapper, 'a')

      expect(options().at(-1)!.textContent).toBe('1 more match, click to expand')
    })

    it('has no such row when nothing more matches', async () => {
      const wrapper = mountPicker(vi.fn().mockResolvedValue(page([ANN, BO])))

      await type(wrapper, 'a')

      expect(options()).toHaveLength(2)
    })

    it('adds the next page when chosen, keeping what was typed, the list open, and choosing no one', async () => {
      // The first page from 0 (on focus and as typed), the next from 20.
      const search = vi.fn((_: string, offset: number) =>
        Promise.resolve(offset === 0 ? page([ANN, BO], 1) : page([CY])),
      )
      const wrapper = mountPicker(search)
      await type(wrapper, 'a')

      vi.useFakeTimers({ toFake: ['setTimeout'] })
      await choose(wrapper, 3)
      vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
      vi.useRealTimers()
      await flushPromises()

      expect(search).toHaveBeenLastCalledWith('a', 20)
      expect(options().map((o) => o.textContent)).toEqual([
        'Ann Lee (ann@acme.example)',
        'Bo Diaz (bo@acme.example)',
        'Cy Moss (cy@acme.example)',
      ])
      expect(wrapper.get<HTMLInputElement>('#who').element.value).toBe('a')
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
      // The first person added is the active option, where the row was.
      const active = wrapper.get('#who').attributes('aria-activedescendant')!
      expect(document.getElementById(active)!.textContent).toBe('Cy Moss (cy@acme.example)')
      // PrimeVue's status message, counting the people, not the last row.
      expect(statuses()).toContain('3 people listed.')
    })

    it('counts a full page and its row as the people only', async () => {
      const wrapper = mountPicker(vi.fn().mockResolvedValue(page([ANN, BO], 12)))

      await type(wrapper, 'a')

      expect(statuses()).toContain('2 people listed.')
    })

    it('asks for each next page from where the last one ended', async () => {
      const people = Array.from({ length: 45 }, (_, i) => ({
        user_id: `u${i}`,
        name: `P${i}`,
        email: `p${i}@acme.example`,
      }))
      const search = vi.fn((_: string, offset: number) => {
        const items = people.slice(offset, offset + 20)
        return Promise.resolve(page(items, 45 - offset - items.length))
      })
      const wrapper = mountPicker(search)
      await type(wrapper, 'p')

      await choose(wrapper, 21)
      await new Promise((resolve) => setTimeout(resolve, 10))
      await choose(wrapper, 41)
      await new Promise((resolve) => setTimeout(resolve, 10))

      expect(search.mock.calls.map(([, offset]) => offset).slice(-2)).toEqual([20, 40])
      expect(options()).toHaveLength(45)
    })

    it('keeps an empty field empty when the row is chosen with nothing typed', async () => {
      const search = vi.fn((_: string, offset: number) =>
        Promise.resolve(offset === 0 ? page([ANN, BO], 1) : page([CY])),
      )
      const wrapper = mountPicker(search)
      wrapper.get<HTMLInputElement>('#who').element.focus()
      await flushPromises()

      await choose(wrapper, 3)

      expect(search).toHaveBeenLastCalledWith('', 20)
      expect(wrapper.get<HTMLInputElement>('#who').element.value).toBe('')
    })

    it('drops a page that answers after the text has changed', async () => {
      let late: (value: PersonPage) => void = () => undefined
      const search = vi.fn((q: string, offset: number) =>
        offset === 20
          ? new Promise<PersonPage>((resolve) => (late = resolve))
          : Promise.resolve(q === 'an' ? page([ANN]) : page([ANN, BO], 5)),
      )
      const wrapper = mountPicker(search)
      await type(wrapper, 'a')
      await choose(wrapper, 3)

      await type(wrapper, 'an')
      late(page([CY]))
      await flushPromises()

      expect(options().map((o) => o.textContent)).toEqual(['Ann Lee (ann@acme.example)'])
    })

    it('drops a failure that answers after the text has changed', async () => {
      let fail: (error: ApiError) => void = () => undefined
      const search = vi.fn((q: string, offset: number) =>
        offset === 20
          ? new Promise<PersonPage>((_, reject) => (fail = reject))
          : Promise.resolve(q === 'an' ? page([ANN]) : page([ANN, BO], 5)),
      )
      const wrapper = mountPicker(search)
      await type(wrapper, 'a')
      await choose(wrapper, 3)

      await type(wrapper, 'an')
      fail(UNREACHABLE)
      await flushPromises()

      expect(options().map((o) => o.textContent)).toEqual(['Ann Lee (ann@acme.example)'])
      expect(wrapper.find('#who-search-failed').exists()).toBe(false)
      expect(wrapper.emitted('failed')).toBeUndefined()
    })

    it('never says no one was found while the next page loads', async () => {
      let answer: (value: PersonPage) => void = () => undefined
      const search = vi.fn((_: string, offset: number) =>
        offset === 20
          ? new Promise<PersonPage>((resolve) => (answer = resolve))
          : Promise.resolve(page([ANN, BO], 1)),
      )
      const wrapper = mountPicker(search)
      await type(wrapper, 'a')

      await choose(wrapper, 3)
      await new Promise((resolve) => setTimeout(resolve, 10))

      expect(statuses()).not.toContain('No one found.')
      answer(page([CY]))
      await flushPromises()
    })

    it('says a failed next page under the field', async () => {
      const search = vi.fn((_: string, offset: number) =>
        offset === 0 ? Promise.resolve(page([ANN], 5)) : Promise.reject(UNREACHABLE),
      )
      const wrapper = mountPicker(search)
      await type(wrapper, 'a')

      await choose(wrapper, 2)

      expect(wrapper.get('#who-search-failed').text()).toBe(
        "Couldn't search. Type again to try again.",
      )
    })
  })

  describe('remaining (DL-423)', () => {
    it.each([
      [25, 0, 20, 5],
      [25, 20, 5, 0],
      [45, 20, 20, 5],
    ])('a total of %i from offset %i with %i people leaves %i', (total, offset, count, left) => {
      expect(remaining({ items: Array.from({ length: count }), total }, offset)).toBe(left)
    })
  })

  // Bug: an empty `q` sent (the API refuses it), or `more` counting only the people kept.
  it('personSearch leaves an empty q out and counts the rest', async () => {
    const fetch = vi.fn().mockResolvedValue({ items: [ANN, BO], total: 45 })
    const search = personSearch(fetch, (people: Person[]) =>
      people.filter((person) => person.user_id !== 'u-ann'),
    )

    // 45 in all, less the 20 before this page and the 2 the server returned in it.
    expect(await search('', 20)).toEqual({ items: [BO], more: 23 })
    expect(fetch).toHaveBeenLastCalledWith({ limit: 20, offset: 20 })

    await search('bo', 0)
    expect(fetch).toHaveBeenLastCalledWith({ limit: 20, offset: 0, q: 'bo' })
  })
})
