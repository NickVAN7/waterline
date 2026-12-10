import { describe, expect, it } from 'vitest'

import { readBack } from './draft'

describe('readBack', () => {
  it.each([
    ['/acme/projects/ERP/requirements/1', '/acme/projects/ERP/requirements/1'],
    ['//evil.example/x', undefined],
    ['/\\evil.example/x', undefined],
    ['https://evil.example', undefined],
    [42, undefined],
  ])('takes %j as %j: a path in this app only', (back, expected) => {
    expect(readBack({ back })).toBe(expected)
  })
})
