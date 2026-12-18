/** For a list's spec: its List settings menu and the toggle in it (S4-C15). */
import { flushPromises, type VueWrapper } from '@vue/test-utils'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Wrapper = VueWrapper<any>

export const listSettingsButton = (wrapper: Wrapper) =>
  wrapper.find<HTMLButtonElement>('button[aria-label="List settings"]')

/** Opens the menu and returns its checkbox item (PrimeVue puts the menu at the end of `<body>`). */
export async function openListSettings(wrapper: Wrapper): Promise<HTMLElement> {
  await listSettingsButton(wrapper).trigger('click')
  await flushPromises()
  return document.querySelector<HTMLElement>('[role=menuitemcheckbox]')!
}

/** The toggle's label and state, read from the menu, opened and closed again. */
export async function listSetting(wrapper: Wrapper): Promise<{ label: string; checked: boolean }> {
  const item = await openListSettings(wrapper)
  const read = {
    label: item.textContent!.trim(),
    checked: item.getAttribute('aria-checked') === 'true',
  }
  await listSettingsButton(wrapper).trigger('click')
  await flushPromises()
  return read
}

/** Opens the menu and chooses its toggle. */
export async function chooseListSetting(wrapper: Wrapper): Promise<void> {
  const item = await openListSettings(wrapper)
  item.querySelector<HTMLElement>('a')!.click()
  await flushPromises()
}
