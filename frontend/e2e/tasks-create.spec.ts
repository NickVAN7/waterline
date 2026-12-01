import { expect, test } from '@playwright/test'

import { expectNoA11yViolations } from './support/a11y'
import { signIn } from './support/demo'

// Creating a task (DL-434): New task on the Tasks page, its full page, and a requirement's Add
// task. The one requirement made is in Globex's INV, whose tree no test counts (DL-87): the
// requirements spec expects ERP's and PORTAL's as it makes them. Each theme run names its tasks by
// the run.

test('New task: created from the backlog, it opens selected beside the list', async ({
  page,
}, testInfo) => {
  await signIn(page, 'liam')
  const stamp = `create-${testInfo.project.name}-${Date.now()}`
  await page.goto('/acme/projects/ERP/tasks/backlog')

  await page.getByRole('button', { name: 'New task' }).click()
  const dialog = page.getByRole('dialog', { name: 'Create a task' })
  await expect(dialog.getByRole('textbox', { name: 'Title', exact: true })).toBeFocused()
  await expectNoA11yViolations(page)
  await dialog.getByRole('textbox', { name: 'Title', exact: true }).fill(`Defect ${stamp}`)
  // A bug is a Defect on an ERP project (design-doc §1.1).
  await dialog.getByRole('combobox', { name: 'Type' }).selectOption({ label: 'Defect' })
  await dialog.getByRole('button', { name: 'Create task' }).click()

  await expect(page).toHaveURL(/\/tasks\/backlog\?open=TA-\d+$/)
  await expect(page.getByRole('heading', { level: 2, name: `Defect ${stamp}` })).toBeFocused()
  const row = page.locator('tbody tr[data-task-row]', { hasText: `Defect ${stamp}` })
  await expect(row).toHaveAttribute('aria-selected', 'true')
  await expectNoA11yViolations(page)
})

test('New task as a full page: what was typed comes along, and it lands on the board', async ({
  page,
}, testInfo) => {
  await signIn(page, 'liam')
  const stamp = `full-${testInfo.project.name}-${Date.now()}`
  await page.goto('/acme/projects/ERP/tasks/board')

  await page.getByRole('button', { name: 'New task' }).click()
  const dialog = page.getByRole('dialog', { name: 'Create a task' })
  await dialog.getByRole('textbox', { name: 'Title', exact: true }).fill(`Full ${stamp}`)
  await dialog.getByRole('button', { name: 'Open as a full page' }).click()

  await expect(page).toHaveURL('/acme/projects/ERP/tasks/new')
  await expect(page.getByRole('heading', { level: 1, name: 'Create a task' })).toBeFocused()
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue(
    `Full ${stamp}`,
  )
  await expectNoA11yViolations(page)
  await page.getByRole('button', { name: 'Create task' }).click()

  await expect(page).toHaveURL(/\/tasks\/board\?open=TA-\d+$/)
  await expect(page.getByRole('heading', { level: 2, name: `Full ${stamp}` })).toBeVisible()
})

test("a requirement's Add task: its requirement chosen, the task opens in the backlog", async ({
  page,
}, testInfo) => {
  // In Globex's INV, whose requirements no tree test counts (DL-87), with one of its own.
  await signIn(page, 'ivan')
  const stamp = `add-${testInfo.project.name}-${Date.now()}`
  const made = await page.request.post('/api/projects/INV/requirements', {
    headers: { Origin: new URL(page.url()).origin },
    data: { title: `Stock count ${stamp}` },
  })
  expect(made.status()).toBe(201)
  const { number } = await made.json()
  await page.goto(`/globex/projects/INV/requirements/${number}`)

  await page.getByRole('button', { name: 'Add task' }).click()
  const dialog = page.getByRole('dialog', { name: 'Create a task' })
  await expect(
    dialog.getByRole('combobox', { name: 'Requirement' }).locator('option:checked'),
  ).toHaveText(`INV-RQ-${number} Stock count ${stamp}`)
  await dialog.getByRole('textbox', { name: 'Title', exact: true }).fill(`Count ${stamp}`)
  await dialog.getByRole('button', { name: 'Create task' }).click()

  await expect(page).toHaveURL(/\/globex\/projects\/INV\/tasks\/backlog\?open=TA-\d+$/)
  await expect(page.getByRole('heading', { level: 2, name: `Count ${stamp}` })).toBeVisible()
})
