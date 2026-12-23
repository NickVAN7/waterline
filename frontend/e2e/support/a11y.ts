/**
 * The end-to-end accessibility helpers (docs/ui-design-guide.md §9). Here, unlike jsdom, there is
 * layout, so contrast and target size are really checked.
 */
import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, type Page } from '@playwright/test'

export const A11Y_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

/** Fail on any axe violation on the page once it's still: an overlay mid-fade has partial opacity,
 * which axe would report as low contrast. */
export async function expectNoA11yViolations(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== 'running'),
  )
  // `options` first: `withTags` adds to them. `target-size` is off by default in axe-core. Only
  // violations in full, in one run in the page (the app has no frames): the per-frame mode sends
  // every node checked back to Playwright, too big to parse on a 501-row tree.
  const { violations } = await new AxeBuilder({ page })
    .setLegacyMode()
    .options({ rules: { 'target-size': { enabled: true } }, resultTypes: ['violations'] })
    .withTags(A11Y_TAGS)
    .analyze()
  const found = violations.map(
    (v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`,
  )
  expect(found, `axe violations:\n${found.join('\n')}`).toEqual([])
}

/**
 * Focus Not Obscured (WCAG 2.4.11), which axe doesn't automate: Tab forward through the page and
 * then back, and after each press the element at the centre of the focused element's box, as
 * much of it as is in the viewport, must be that element or inside it, never a sticky header or
 * toast drawn over it. Going back matters: scrolling up is what puts an element at the top edge,
 * under a sticky header. (A table region taller than the viewport has its whole box's centre
 * off-screen, under nothing: S2-C0h.)
 */
export async function expectFocusNotObscured(page: Page, maxPresses = 100): Promise<void> {
  const covered: string[] = []
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let press = 0; press < maxPresses; press += 1) {
      await page.keyboard.press(key)
      // A popup closing as focus leaves it still covers the next control until its transition
      // ends (TD-155): judge what stays, not a frame of the fade. Endless shimmers are skipped.
      await page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
            .map((animation) => animation.finished.catch(() => undefined)),
        ),
      )
      const focus = await page.evaluate(() => {
        const element = document.activeElement
        if (!element || element === document.body) return undefined
        const box = element.getBoundingClientRect()
        const top = Math.max(box.top, 0)
        const bottom = Math.min(box.bottom, window.innerHeight)
        const hit = document.elementFromPoint(box.left + box.width / 2, (top + bottom) / 2)
        const name = element.outerHTML.slice(0, 80)
        const clear = hit !== null && (hit === element || element.contains(hit))
        // What covers it, so an intermittent failure names its cause (TD-155).
        return { name, clear, by: hit?.outerHTML.slice(0, 120) ?? 'nothing (off screen)' }
      })
      // Past the last element focus goes to the browser's UI (body here), which ends the pass.
      if (!focus) break
      if (!focus.clear) covered.push(`${key}: ${focus.name} under ${focus.by}`)
    }
  }
  expect(covered, 'focused elements drawn under something else').toEqual([])
}

/** The two elements are drawn without overlapping (WCAG 1.4.10: a squeezed toolbar wraps, never
 * stacks one control over another). */
export async function expectNotOverlapping(a: Locator, b: Locator): Promise<void> {
  const [one, two] = [(await a.boundingBox())!, (await b.boundingBox())!]
  const apart =
    one.x + one.width <= two.x ||
    two.x + two.width <= one.x ||
    one.y + one.height <= two.y ||
    two.y + two.height <= one.y
  expect(apart, `${JSON.stringify(one)} overlaps ${JSON.stringify(two)}`).toBe(true)
}
