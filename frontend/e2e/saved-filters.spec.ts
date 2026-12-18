import { expect, test } from '@playwright/test'

import { expectNoA11yViolations } from './support/a11y'
import { signIn } from './support/demo'

// A saved filter reapplies (S3-C32, DL-450; the slice's Done when): saved from the backlog's bar,
// applied again after the bar is cleared, then deleted in Account settings. Each theme run names
// its task and its filter by the run, so the two never meet.
const KEY = 'ERP'

test('a saved filter reapplies, and is deleted in Account settings', async ({ page }, testInfo) => {
  await signIn(page, 'liam')
  const stamp = `${testInfo.project.name}-${Date.now()}`
  const title = `Saved filter task ${stamp}`
  const created = await page.request.post(`/api/projects/${KEY}/tasks`, {
    headers: { Origin: new URL(page.url()).origin },
    data: { title },
  })
  expect(created.status()).toBe(201)

  await page.goto(`/acme/projects/${KEY}/tasks/backlog`)
  const search = page.getByRole('searchbox', { name: 'Search tasks' })
  await search.fill(stamp)
  await expect(page.locator('p[aria-live="polite"]', { hasText: /^1 task$/ })).toBeAttached()

  // Saved under a name, from the Saved filters group at the end of Add filter's menu (S4-C15).
  const menu = page.getByRole('button', { name: 'Add filter' })
  await menu.click()
  await expect(
    page.getByRole('menu', { name: 'Add filter' }).getByText('Saved filters', { exact: true }),
  ).toBeVisible()
  await expectNoA11yViolations(page)
  await page.getByRole('menuitem', { name: 'Save current filters…' }).click()
  const dialog = page.getByRole('dialog', { name: 'Save current filters' })
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(`Mine ${stamp}`)
  await expectNoA11yViolations(page)
  await dialog.getByRole('button', { name: 'Save filter' }).click()
  await expect(page.getByText(`Saved "Mine ${stamp}".`)).toBeVisible()
  await expect(menu).toBeFocused()

  // Cleared, then applied again: the search is back, and so is the task.
  await search.fill('')
  await expect(page).not.toHaveURL(/[?&]q=/)
  await menu.click()
  await page.getByRole('menuitem', { name: `Mine ${stamp}` }).click()
  await expect(search).toHaveValue(stamp)
  await expect(page.getByText(`Applied "Mine ${stamp}".`)).toBeVisible()
  await expect(menu).toBeFocused()
  await expect(page.getByRole('row', { name: new RegExp(title) })).toBeVisible()

  // Managed in Account settings: the section's heading has focus; deleted, it's gone.
  await menu.click()
  await page.getByRole('menuitem', { name: 'Manage saved filters' }).click()
  await expect(page).toHaveURL('/account#saved-filters')
  await expect(page.getByRole('heading', { level: 2, name: 'Saved filters' })).toBeFocused()
  const more = page.getByRole('button', { name: `More actions for Mine ${stamp}, ERP Tasks` })
  await expectNoA11yViolations(page)
  await more.click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByRole('button', { name: 'Delete filter' }).click()
  await expect(page.getByText(`Deleted "Mine ${stamp}".`)).toBeVisible()
  await expect(more).toHaveCount(0)
  await expectNoA11yViolations(page)
})
