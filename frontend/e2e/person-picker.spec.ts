import { expect, test } from '@playwright/test'

import { signIn } from './support/demo'

// S5-C0b's UI review: typing over the saved lead empties the picker's choice, and Enter with no option
// highlighted submitted the form, so "ann" then Enter saved no lead. Only a browser submits a form on
// Enter, so jsdom can't show it. Nothing is saved, so the two theme runs can share the project.
test("text that names no one never replaces the project's lead (UI-FRM-12)", async ({ page }) => {
  await signIn(page, 'olivia')
  await page.goto('/acme/projects/ERP/settings')
  const lead = page.getByRole('combobox', { name: 'Lead', exact: true })
  await expect(lead).not.toHaveValue('')
  const saved = await lead.inputValue()
  let saves = 0
  page.on('request', (request) => {
    if (request.method() === 'PATCH') saves += 1
  })

  await lead.press('ControlOrMeta+a')
  await lead.pressSequentially('zz')
  // Before the search answers, then after it, its list open.
  await lead.press('Enter')
  await expect(page.getByText('No one found.').first()).toBeVisible()
  await lead.press('Enter')
  await expect(lead).toHaveValue('zz')
  await expect(lead).toHaveAttribute('aria-expanded', 'true')

  // Left with no one chosen, it shows the lead again, and there's nothing to save.
  await lead.press('Tab')
  await expect(lead).toHaveValue(saved)
  await expect(page.getByText('No changes to save').first()).toBeVisible()
  await expect(page.getByText('Settings saved.')).toHaveCount(0)
  expect(saves).toBe(0)
})
