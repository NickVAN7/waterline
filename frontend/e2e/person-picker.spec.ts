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
  const save = page.getByRole('button', { name: 'Save settings', exact: true })
  await expect(save).toHaveAttribute('aria-disabled', 'true')
  await expect(save).toHaveAccessibleDescription('No changes to save')
  // In Save settings' tooltip only, not on the page (R0f.2, DL-486).
  await expect(page.getByText('No changes to save').first()).toBeHidden()
  await expect(page.getByText('Settings saved.')).toHaveCount(0)
  expect(saves).toBe(0)
})

// TD-171: PrimeVue's fields take their size from the preset, ours from the page.
test("the Lead field's text is the size of the Name field's, and its box as high", async ({
  page,
}) => {
  await signIn(page, 'olivia')
  await page.goto('/acme/projects/ERP/settings')
  const name = page.getByRole('textbox', { name: 'Name', exact: true })
  const lead = page.getByRole('combobox', { name: 'Lead', exact: true })

  await expect(name).toHaveCSS('font-size', '16px')
  await expect(lead).toHaveCSS('font-size', '16px')
  const [nameBox, leadBox] = [await name.boundingBox(), await lead.boundingBox()]
  expect(Math.abs(leadBox!.height - nameBox!.height)).toBeLessThan(1)

  // Their text starts at the same place, and the list's options are its size too (R0g.6).
  await expect(name).toHaveCSS('padding-left', '12px')
  await expect(lead).toHaveCSS('padding-left', '12px')
  await lead.press('ControlOrMeta+a')
  await lead.pressSequentially('liam')
  const option = page.getByRole('option', { name: /^Liam Lewis/ })
  await expect(option).toBeVisible()
  await expect(option).toHaveCSS('font-size', '16px')
})
