/** The side panel's header (UI-SHL-11, DL-489), measured: what sits on which line. */
import { expect, type Locator } from '@playwright/test'

/** The ID and the icon buttons share the top line; under it the title, whose first line its
 * actions (Change status first) share, to its right and in order. Waits for the panel to settle:
 * the window may just have been resized. */
export async function expectPanelHeader(
  panel: Locator,
  { id, title, actions }: { id: string; title: string; actions: string[] },
): Promise<void> {
  const box = async (locator: Locator) => (await locator.boundingBox())!
  const button = (name: string) => panel.getByRole('button', { name, exact: true })
  await expect(async () => {
    const heading = panel.getByRole('heading', { level: 2, name: title, exact: true })
    const name = await box(heading)
    const line = await heading.evaluate((h) => parseFloat(getComputedStyle(h).lineHeight))
    const idBox = await box(panel.getByText(id, { exact: true }).first())
    const top = await Promise.all([
      box(panel.getByRole('link', { name: 'Open full page' })),
      box(button('Copy link')),
      box(button('Close')),
    ])
    for (const icon of top) {
      expect(icon.y, 'the icon buttons are on the line of the ID').toBeLessThan(
        idBox.y + idBox.height,
      )
      expect(icon.y + icon.height).toBeGreaterThan(idBox.y)
      expect(icon.x).toBeGreaterThanOrEqual(idBox.x + idBox.width)
      expect(icon.y + icon.height, 'the title is under them').toBeLessThanOrEqual(name.y + 1)
    }
    let after = name.x + name.width
    for (const action of actions) {
      const at = await box(button(action))
      expect(at.y, `${action} is on the first line of the title`).toBeLessThan(name.y + line)
      expect(at.y + at.height).toBeGreaterThan(name.y)
      expect(at.x, `${action} is after what comes before it`).toBeGreaterThanOrEqual(after - 1)
      after = at.x + at.width
    }
  }).toPass({ timeout: 5_000 })
}
