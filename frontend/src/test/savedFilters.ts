/** For a project list's spec: open its filter bar's Saved filters menu, answering its request with
 * none, and read the query that request was sent with (DL-450). */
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
    (b) => b.textContent!.trim() === 'Saved filters',
  )!
  button.click()
  await flushPromises()
}

export function savedFiltersQuery(): unknown {
  const call = (get().mock.calls as unknown[][]).find(([path]) => path === '/api/me/saved-filters')
  return (call?.[1] as { params: { query: unknown } } | undefined)?.params.query
}

const get = () => vi.mocked(client.GET)
