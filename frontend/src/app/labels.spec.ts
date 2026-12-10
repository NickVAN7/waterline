import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { deviceLabel, localDay, taskTypeLabel } from './labels'

describe('deviceLabel', () => {
  it.each([
    [
      'Firefox on Windows',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0',
    ],
    [
      'Edge on Windows',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0',
    ],
    [
      'Opera on macOS',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0',
    ],
    [
      'Chrome on Android',
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
    ],
    [
      'Safari on iOS',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    ],
    [
      'Safari on macOS',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
    ],
    [
      'Chrome on ChromeOS',
      'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
    ],
    ['Firefox on Linux', 'Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0'],
    [
      'Firefox on iOS',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/132.0 Mobile/15E148 Safari/605.1.15',
    ],
    [
      'Edge on Android',
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36 EdgA/130.0.0.0',
    ],
    [
      'Edge on iOS',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 EdgiOS/130.0.0.0 Mobile/15E148 Safari/605.1.15',
    ],
  ])('reads %s', (label, userAgent) => {
    expect(deviceLabel(userAgent)).toBe(label)
  })

  it('names what it knows of the rest (DL-299)', () => {
    expect(deviceLabel('curl/8.5.0')).toBe('Unknown device')
    expect(deviceLabel('SomeApp/1.0 (Windows NT 10.0)')).toBe('A browser on Windows')
    expect(deviceLabel('Firefox/132.0')).toBe('Firefox')
    expect(deviceLabel(null)).toBe('Unknown device')
    expect(deviceLabel('')).toBe('Unknown device')
  })
})

describe('taskTypeLabel (design-doc §1.1)', () => {
  it.each([
    ['bug', 'erp', 'Defect'],
    ['bug', 'software', 'Bug'],
    ['bug', 'general', 'Bug'],
    ['config', 'erp', 'Configuration'],
    ['feature', 'software', 'Feature'],
  ] as const)('reads a %s task on a %s project as %s', (type, projectType, label) => {
    expect(taskTypeLabel(type, projectType)).toBe(label)
  })
})

// East and west of UTC: the user's own day, never the UTC one (DL-415). Node reads `TZ` as it
// changes.
describe.each([
  ['Asia/Tokyo', '2026-03-06'],
  ['America/Los_Angeles', '2026-03-05'],
])('localDay, in %s', (zone, day) => {
  let was: string | undefined
  beforeAll(() => {
    was = process.env.TZ
    process.env.TZ = zone
  })
  afterAll(() => {
    process.env.TZ = was
  })

  it("is the browser's date, padded as the API's YYYY-MM-DD", () => {
    // 2026-03-06 01:00 in Tokyo, 2026-03-05 08:00 in Los Angeles.
    expect(localDay(new Date('2026-03-05T16:00:00Z'))).toBe(day)
  })
})
