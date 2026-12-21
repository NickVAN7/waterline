import { expect, test, type TestInfo } from '@playwright/test'

import { expectNoA11yViolations } from './support/a11y'
import { signIn } from './support/demo'

// Each theme run works in its own project, as one of its members (DL-87).
function runFor(testInfo: TestInfo) {
  return testInfo.project.name === 'dark'
    ? { user: 'finn', name: 'Finn Fischer', key: 'PORTAL' }
    : { user: 'ben', name: 'Ben Brooks', key: 'ERP' }
}

test('Workstreams: create one with a lead, move it, archive it, show and unarchive it (DL-444)', async ({
  page,
}, testInfo) => {
  const { user, name, key } = runFor(testInfo)
  await signIn(page, user)
  const stamp = Date.now()
  const first = `Finance ${stamp}`
  const made = `Data ${stamp}`
  await page.goto(`/acme/projects/${key}/requirements`)
  const response = await page.request.post(`/api/projects/${key}/workstreams`, {
    headers: { Origin: new URL(page.url()).origin },
    data: { name: first },
  })
  expect(response.status()).toBe(201)

  // From the project navigation.
  await page
    .getByRole('navigation', { name: 'Project' })
    .getByRole('link', { name: 'Workstreams' })
    .click()
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  await expect(page.getByRole('row', { name: new RegExp(first) })).toBeVisible()
  await expectNoA11yViolations(page)

  // New workstream, its lead picked from the project's members by keyboard.
  await page.getByRole('button', { name: 'New workstream' }).click()
  const dialog = page.getByRole('dialog', { name: 'New workstream' })
  await expect(dialog.getByRole('textbox', { name: 'Name', exact: true })).toBeFocused()
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(made)
  const lead = dialog.getByRole('combobox', { name: 'Lead', exact: true })
  await lead.pressSequentially(user)
  await expect(dialog.getByRole('option', { name: new RegExp(name) })).toBeVisible()
  await expectNoA11yViolations(page)
  await lead.press('ArrowDown')
  await lead.press('Enter')
  await dialog.getByRole('button', { name: 'Create workstream' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText(`${made} created.`)).toBeVisible()
  const row = page.getByRole('row', { name: new RegExp(made) })
  await expect(row).toContainText(name)

  // Move it above the other, by keyboard: focus stays on its menu button.
  const more = row.getByRole('button', { name: `More actions for ${made}` })
  await more.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menu', { name: `More actions for ${made}` })).toBeFocused()
  // Down reaches Edit…, then Move to top, then Move up.
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.getByText(`${made} moved up.`)).toBeVisible()
  const names = page.locator('tbody tr td:nth-child(2) .font-medium')
  await expect(names).toContainText([made, first])
  await expect(more).toBeFocused()

  // Drag it back below the other, by its grip with the mouse (R19.1): pressed on the grip (the
  // cell's centre may miss it, the column being wider), dropped on the other row's lower half.
  // Only these two rows are this run's: others may sit above them, so nothing says "top".
  const other = page.getByRole('row', { name: new RegExp(first) })
  const box = (await other.boundingBox())!
  await row
    .locator('[data-pc-section=reorderablerowhandle]')
    .dragTo(other, { targetPosition: { x: 40, y: box.height - 2 } })
  await expect(page.getByText(`${made} moved after ${first}.`)).toBeVisible()
  // A drop leaves focus where it was, not on a row's ⋯ button and its tooltip (the owner, S4-C19).
  await expect(page.locator('tbody button:focus')).toHaveCount(0)
  await expect(names).toContainText([first, made])

  // Archive it: it leaves the list, focus on the row now in its place.
  await more.click()
  await page.getByRole('menuitem', { name: 'Archive' }).click()
  await expect(page.getByText(`${made} archived.`)).toBeVisible()
  await expect(page.getByRole('row', { name: new RegExp(made) })).toHaveCount(0)
  await expect(page.locator('tbody tr button:focus')).toHaveCount(1)

  // Show archived: it's back with its badge, and the address keeps the choice.
  await page.getByRole('checkbox', { name: 'Show archived' }).check()
  await expect(page).toHaveURL(/include_archived=true/)
  const archived = page.getByRole('row', { name: new RegExp(made) })
  await expect(archived).toContainText('Archived')
  await expectNoA11yViolations(page)
  await archived.getByRole('button', { name: `More actions for ${made}` }).click()
  await page.getByRole('menuitem', { name: 'Unarchive' }).click()
  await expect(page.getByText(`${made} unarchived.`)).toBeVisible()
  await expect(archived).not.toContainText('Archived')
  await expect(archived.getByRole('button', { name: `More actions for ${made}` })).toBeFocused()
})
