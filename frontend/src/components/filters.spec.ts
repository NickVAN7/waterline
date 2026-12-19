import { describe, expect, it } from 'vitest'

import { pickFilters } from './filters'

const valid = {
  status: (v: string) => v === 'todo' || v === 'done',
  phase: (v: string) => v === 'p1',
}

describe('pickFilters', () => {
  it.each([
    ['keeps valid values', { status: ['todo', 'done'] }, { status: ['todo', 'done'] }],
    ['drops an unknown value', { status: ['todo', 'old'] }, { status: ['todo'] }],
    ['drops a field left with no value', { status: ['old'] }, {}],
    ['drops an unknown field', { colour: ['red'], colour__is_null: ['true'] }, {}],
    ['keeps None', { phase__is_null: ['true'] }, { phase__is_null: ['true'] }],
    ["drops a None that isn't 'true'", { phase__is_null: ['false', 'p1'] }, {}],
    [
      'takes None over the same field’s values, and leaves the others',
      { phase: ['p1'], phase__is_null: ['true'], status: ['done'] },
      { phase__is_null: ['true'], status: ['done'] },
    ],
    [
      "keeps the values beside a None that isn't 'true'",
      { phase: ['p1'], phase__is_null: ['false'] },
      { phase: ['p1'] },
    ],
  ])('%s', (_name, values, expected) => {
    expect(pickFilters(values as Record<string, string[]>, valid)).toEqual(expected)
  })
})
