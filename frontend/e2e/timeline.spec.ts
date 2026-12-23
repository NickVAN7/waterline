import { expect, test, type TestInfo } from '@playwright/test'

import { expectNoA11yViolations } from './support/a11y'
import { signIn } from './support/demo'

// Each theme run works in its own project, as one of its members (DL-87).
function runFor(testInfo: TestInfo) {
  return testInfo.project.name === 'dark'
    ? { user: 'finn', key: 'PORTAL' }
    : { user: 'ben', key: 'ERP' }
}

test('the Timeline: create a phase, move it, a bad date refused at its field, delete one (DL-444)', async ({
  page,
}, testInfo) => {
  const { user, key } = runFor(testInfo)
  await signIn(page, user)
  const stamp = Date.now()
  const build = `Build ${stamp}`
  const design = `Design ${stamp}`
  await page.goto(`/acme/projects/${key}/requirements`)
  const made = await page.request.post(`/api/projects/${key}/phases`, {
    headers: { Origin: new URL(page.url()).origin },
    data: { name: build },
  })
  expect(made.status()).toBe(201)

  // From the project navigation.
  await page
    .getByRole('navigation', { name: 'Project' })
    .getByRole('link', { name: 'Timeline' })
    .click()
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  await expect(page.getByRole('row', { name: new RegExp(build) })).toBeVisible()
  await expectNoA11yViolations(page)

  // New phase, in its dialog.
  await page.getByRole('button', { name: 'New phase' }).click()
  const dialog = page.getByRole('dialog', { name: 'New phase' })
  await expect(dialog.getByRole('textbox', { name: 'Name', exact: true })).toBeFocused()
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(design)
  await dialog.getByRole('combobox', { name: 'Start date', exact: true }).fill('2026-01-05')
  await dialog.getByRole('combobox', { name: 'End date', exact: true }).fill('2026-02-27')
  await dialog.getByRole('combobox', { name: 'Status', exact: true }).selectOption('Completed')
  await expectNoA11yViolations(page)
  await dialog.getByRole('button', { name: 'Create phase' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText(`${design} created.`)).toBeVisible()
  const designRow = page.getByRole('row', { name: new RegExp(design) })
  await expect(designRow).toContainText('Completed')
  await expect(designRow).toContainText('Jan 5, 2026')

  // Move it to the top, by keyboard: focus stays on its menu button.
  const more = designRow.getByRole('button', { name: `More actions for ${design}` })
  await more.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menuitem', { name: 'Move down (already last)' })).toBeVisible()
  // A blocked item's label starts where the others' do, its wrapped line too, not right-aligned
  // by the actions cell (R19.2).
  // Every line of every label, measured in one frame: the menu may still be sliding in.
  const starts = await page
    .getByRole('menu', { name: `More actions for ${design}` })
    .evaluate((menu) =>
      Array.from(menu.querySelectorAll('[data-pc-section=itemlabel]')).flatMap((label) => {
        const range = document.createRange()
        range.selectNodeContents(label)
        return Array.from(range.getClientRects(), (line) => Math.round(line.left))
      }),
    )
  // Edit…, Move to top, Move up and Delete… on one line each; the two blocked ones wrap to two,
  // the case that showed the shift.
  expect(starts).toHaveLength(8)
  expect(new Set(starts).size).toBe(1)
  // Focus is on the menu with no item active: Down reaches Edit…, then Move to top.
  await expect(page.getByRole('menu', { name: `More actions for ${design}` })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.getByText(`${design} moved to the top.`)).toBeVisible()
  // The drag handle's cell comes first, then the name's.
  const names = page.locator('tbody tr td:nth-child(2)')
  await expect(names.first()).toHaveText(design)
  await expect(more).toBeFocused()

  // Drag it below the next one, by its handle with the mouse (R19.1): pressed on the grip (the
  // cell's centre may miss it, the column being wider than the grip), dropped on the next row's lower half.
  const second = await names.nth(1).innerText()
  const rows = page.locator('tbody tr')
  const box = (await rows.nth(1).boundingBox())!
  // In forced colors, where the drop lands still shows: a CanvasText border (TD-157).
  await page.emulateMedia({ forcedColors: 'active' })
  await rows.first().locator('[data-pc-section=reorderablerowhandle]').hover()
  await page.mouse.down()
  await rows.nth(1).hover({ position: { x: 40, y: box.height - 4 } })
  await rows.nth(1).hover({ position: { x: 41, y: box.height - 2 } })
  await expect(rows.nth(1).locator('td').first()).toHaveCSS('border-bottom-width', '2px')
  await page.mouse.up()
  await page.emulateMedia({ forcedColors: 'none' })
  await expect(page.getByText(`${design} moved after ${second}.`)).toBeVisible()
  await expect(names.nth(1)).toHaveText(design)

  // An end before its start: the server's reason at the field, focus there.
  await more.click()
  await page.getByRole('menuitem', { name: 'Edit…' }).click()
  const editing = page.getByRole('dialog', { name: `Edit ${design}` })
  const end = editing.getByRole('combobox', { name: 'End date', exact: true })
  await end.fill('2025-12-01')
  await editing.getByRole('button', { name: 'Save phase' }).click()
  await expect(end).toBeFocused()
  await expect(end).toHaveAttribute('aria-invalid', 'true')
  await expectNoA11yViolations(page)
  await editing.getByRole('button', { name: 'Cancel' }).click()
  await expect(editing).toBeHidden()

  // Delete the other, confirmed: gone, and focus on the row now last.
  await page
    .getByRole('row', { name: new RegExp(build) })
    .getByRole('button', { name: `More actions for ${build}` })
    .click()
  await page.getByRole('menuitem', { name: 'Delete…' }).click()
  const confirm = page.getByRole('dialog', { name: `Delete ${build}?` })
  await confirm.getByRole('button', { name: 'Delete phase' }).click()
  await expect(page.getByText(`${build} deleted.`)).toBeVisible()
  await expect(page.getByRole('row', { name: new RegExp(build) })).toHaveCount(0)
  await expect(page.locator('tbody tr').last().getByRole('button')).toBeFocused()
})
