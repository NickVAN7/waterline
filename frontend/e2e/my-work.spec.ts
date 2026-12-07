import { expect, test } from '@playwright/test'

import { expectFocusNotObscured, expectNoA11yViolations } from './support/a11y'
import { signIn } from './support/demo'

// S3-C29: My work's summary tiles and task sections (DL-349, DL-415). Each theme run assigns
// itself its own task, due yesterday by the browser's day, so it's overdue; Critical sorts it
// first. A tile moves focus to its section; the row opens the task.
test('My work: a tile leads to Assigned to you, where an overdue task opens', async ({
  page,
}, testInfo) => {
  await signIn(page, 'liam')
  const stamp = `mywork-${testInfo.project.name}-${Date.now()}`
  const headers = { Origin: new URL(page.url()).origin }
  const { user } = await (await page.request.get('/api/auth/me')).json()
  const created = await page.request.post('/api/projects/ERP/tasks', {
    headers,
    data: { title: `Overdue ${stamp}`, priority: 'critical' },
  })
  expect(created.status()).toBe(201)
  const { number, version } = await created.json()
  const yesterday = await page.evaluate(() => {
    const at = new Date()
    at.setDate(at.getDate() - 1)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`
  })
  const updated = await page.request.patch(`/api/projects/ERP/tasks/${number}`, {
    headers,
    data: { version, assignee_id: user.id, due_date: yesterday },
  })
  expect(updated.status()).toBe(200)
  expect(await updated.json()).toMatchObject({ assignee_id: user.id, due_date: yesterday })
  await page.reload()

  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Summary',
    'Favorite projects',
    'Projects',
    'Approvals waiting for you',
    'Assigned to you',
    'Waiting for your review',
  ])
  const summary = page.getByRole('region', { name: 'Summary' })
  const due = summary.getByRole('link', { name: /overdue or due this week/ })
  await expect(due).toContainText(/\d+ overdue$/)
  await expectNoA11yViolations(page)

  await due.focus()
  await page.keyboard.press('Enter')
  const assigned = page.getByRole('region', { name: 'Assigned to you' })
  await expect(assigned.getByRole('heading', { name: 'Assigned to you' })).toBeFocused()
  await expect(page).toHaveURL(/\/$/)
  const row = assigned.getByRole('listitem').filter({ hasText: `Overdue ${stamp}` })
  await expect(row).toContainText(`ERP-TA-${number}`)
  await expect(row).toContainText('Overdue')
  await expect(row).toContainText('Critical')
  await expectFocusNotObscured(page)

  await row.getByRole('link', { name: `Overdue ${stamp}` }).click()
  await expect(page).toHaveURL(`/acme/projects/ERP/tasks/${number}`)
})
