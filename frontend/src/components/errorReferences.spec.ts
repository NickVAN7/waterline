/** Every `ErrorState` is given its error, and every `useActionFailure` alert its reference
 * (UI-FBK-17): one left out would look right until someone needs the ID. That a failed action's
 * error reaches `show` is the type check's: the parameter is required. */
import { describe, expect, it } from 'vitest'

const FILES = import.meta.glob<string>('../**/*.vue', {
  query: '?raw',
  import: 'default',
  eager: true,
})
// Their parts fail inside a 200 (`available: false`): there's no error to pass.
const NO_ERROR = ['../views/my_work/MyWorkSection.vue', '../views/my_work/SummaryTiles.vue']

const tags = (name: string, having: RegExp) =>
  Object.entries(FILES).flatMap(([file, source]) =>
    [...source.matchAll(new RegExp(`<${name}\\s[^]*?@\\w+=`, 'g'))]
      .map(([tag]) => ({ file, tag }))
      .filter(({ tag }) => having.test(tag)),
  )

describe('error references', () => {
  it('every ErrorState is given its error', () => {
    const states = tags('ErrorState', /:thing=|thing=/)
    const without = states.filter(({ tag }) => !/\s:error="/.test(tag)).map(({ file }) => file)

    expect(states.length).toBeGreaterThan(30)
    expect(without.sort()).toEqual(NO_ERROR)
  })

  it("every view with useActionFailure gives its alert the failure's reference", () => {
    const users = Object.entries(FILES).filter(([, source]) =>
      source.includes('= useActionFailure()'),
    )
    const without = users
      .filter(([, source]) => !/<Alert\s[^>]*:reference="/.test(source))
      .map(([file]) => file)

    expect(users.length).toBeGreaterThan(10)
    expect(without).toEqual([])
  })
})
