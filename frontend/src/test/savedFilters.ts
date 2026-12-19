/** For a project list's spec: open its filter bar's Add filter menu, whose Saved filters group
 * loads the list's saved filters (DL-450, S4-C15), answering that request with none, and read the
 * query it was sent with. */
import { flushPromises } from '@vue/test-utils'
import { vi } from 'vitest'

import { client } from '@/api/client'

import { ok } from './api'
import { listPage } from './workspace'

export async function savedFiltersAsked(): Promise<void> {
  const get = vi.mocked(client.GET)
  const others = get.getMockImplementation()
  get.mockImplementation(((path: string, ...rest: unknown[]) =>
    path === '/api/me/saved-filters'
      ? Promise.resolve(ok(listPage([])))
      : (others as (...args: unknown[]) => unknown)(path, ...rest)) as never)
  const button = [...document.querySelectorAll('button')].find(
    (b) => b.textContent!.trim() === 'Add filter',
  )!
  button.click()
  await flushPromises()
}

export function savedFiltersQuery(): unknown {
  const call = (get().mock.calls as unknown[][]).find(([path]) => path === '/api/me/saved-filters')
  return (call?.[1] as { params: { query: unknown } } | undefined)?.params.query
}

const get = () => vi.mocked(client.GET)
