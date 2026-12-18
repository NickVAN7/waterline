import { expect, test, type TestInfo } from '@playwright/test'

import { expectNoA11yViolations } from './support/a11y'
import { signIn } from './support/demo'

// Each theme run works in its own project, as one of its members (DL-87).
function runFor(testInfo: TestInfo) {
  return testInfo.project.name === 'dark'
    ? { user: 'finn', name: 'Finn Fischer', key: 'PORTAL' }
    : { user: 'ben', name: 'Ben Brooks', key: 'ERP' }
}

// The day the server files a change under: UTC (DL-416).
const utcDay = (shift = 0) => new Date(Date.now() + shift * 86_400_000).toISOString().slice(0, 10)

test('Activity: a change listed, filtered by item and date range, its ID opening the item (DL-446)', async ({
  page,
}, testInfo) => {
  const { user, name, key } = runFor(testInfo)
  const errors: Error[] = []
  page.on('pageerror', (error) => errors.push(error))
  await signIn(page, user)
  const stamp = Date.now()
  await page.goto(`/acme/projects/${key}/requirements`)
  const origin = { Origin: new URL(page.url()).origin }
  const made = await page.request.post(`/api/projects/${key}/tasks`, {
    headers: origin,
    data: { title: `Activity ${stamp}` },
  })
  expect(made.status()).toBe(201)
  const { number } = (await made.json()) as { number: number }
  const id = `${key}-TA-${number}`

  // From the project navigation: the new task's entry first.
  await page
    .getByRole('navigation', { name: 'Project' })
    .getByRole('link', { name: 'Settings' })
    .click()
  await page
    .getByRole('navigation', { name: 'Project settings' })
    .getByRole('link', { name: 'Activity' })
    .click()
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  const first = page.locator('section ol > li').first()
  await expect(first).toContainText(`On ${id}, ${name} created the task`)
  await expectNoA11yViolations(page)

  // Item: Task, from the keyboard: the popover opens on its first value.
  await page.getByRole('button', { name: 'Add filter' }).click()
  await page.getByRole('menuitem', { name: 'Item' }).click()
  const items = page.getByRole('dialog', { name: 'Item filter' })
  await expect(items.getByRole('checkbox', { name: 'Requirement' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(items.getByRole('checkbox', { name: 'Task' })).toBeFocused()
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Item: Task' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Item: Task' })).toBeFocused()
  await expect(page).toHaveURL(/entity_type=task/)

  // Date: From today, To today (UTC), both inclusive: today's task is listed.
  await page.getByRole('button', { name: 'Add filter' }).click()
  await page.getByRole('menuitem', { name: 'Date' }).click()
  const dates = page.getByRole('dialog', { name: 'Date filter' })
  const from = dates.getByRole('combobox', { name: 'From', exact: true })
  await expect(from).toBeFocused()
  await from.fill(utcDay())
  await from.press('Tab')
  const to = dates.getByRole('combobox', { name: 'To', exact: true })
  await to.fill(utcDay())
  await to.press('Tab')
  await expectNoA11yViolations(page)
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL(
    new RegExp(`changed_at__gt=${utcDay(-1)}.*changed_at__lt=${utcDay(1)}`),
  )
  await expect(first).toContainText(`On ${id}`)

  // A range that ends yesterday has nothing of today's: no results, and Clear filters.
  // From goes back first: a To before From is held at its field, not sent.
  await page.getByRole('button', { name: /^Date: / }).click()
  await from.fill(utcDay(-2))
  await from.press('Tab')
  // Esc straight after typing, without Tab: the day typed is still taken.
  await to.fill(utcDay(-1))
  await page.keyboard.press('Escape')
  await expect(
    page.getByRole('heading', { name: 'No activity matches these filters' }),
  ).toBeVisible()
  await expect(page.locator('section ol > li', { hasText: id })).toHaveCount(0)

  // A refused day typed and closed with Esc (TD-147): the chip keeps the last valid range, and
  // the refusal is said once the popover has gone (the owner, S4-C15).
  const chip = page.getByRole('button', { name: /^Date: / })
  const kept = await chip.innerText()
  await chip.click()
  await to.fill('2026-13-45')
  await page.keyboard.press('Escape')
  await expect(chip).toHaveText(kept)
  await expect(
    page.locator('[aria-live="polite"]', {
      hasText: 'Date filter unchanged: enter a date as YYYY-MM-DD.',
    }),
  ).toHaveCount(1)

  // Its ID opens the task.
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  await page.locator('section ol > li', { hasText: id }).getByRole('link', { name: id }).click()
  await expect(page).toHaveURL(new RegExp(`/tasks/${number}$`))
  expect(errors).toEqual([])
})
