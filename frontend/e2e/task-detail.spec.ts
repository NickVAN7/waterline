import { expect, test } from '@playwright/test'

import { expectNoA11yViolations } from './support/a11y'
import { signIn } from './support/demo'

// A task's detail (DL-436, DL-435): selected in the backlog it opens beside the list with focus
// kept on the row; its full page; Edit; the status menu. Each theme run makes its own task.

test('a task: opened by selecting it, its page, Edit, and Change status', async ({
  page,
}, testInfo) => {
  await signIn(page, 'liam')
  const stamp = `detail-${testInfo.project.name}-${Date.now()}`
  const created = await page.request.post('/api/projects/ERP/tasks', {
    headers: { Origin: new URL(page.url()).origin },
    data: { title: `Ledger ${stamp}`, type: 'bug', description_md: '## Steps\n\nPost it.' },
  })
  expect(created.status()).toBe(201)
  const { number } = await created.json()
  await page.goto(`/acme/projects/ERP/tasks/backlog?q=${stamp}`)

  // Selected, it opens beside the list, focus kept on the row (DL-435).
  const row = page.locator('tbody tr[data-task-row]', { hasText: `Ledger ${stamp}` })
  await row.click()
  await expect(page.getByRole('heading', { level: 2, name: `Ledger ${stamp}` })).toBeVisible()
  await expect(row).toBeFocused()
  const panel = page.getByRole('complementary', { name: `Task ERP-TA-${number}` })
  await expect(panel.getByText('No requirement')).toBeVisible()
  await expectNoA11yViolations(page)

  // Its facts go to two columns by the pane's width, not the window's (TD-121): one at 400px.
  const columns = () =>
    panel
      .locator('dl')
      .first()
      .evaluate((dl) => getComputedStyle(dl).gridTemplateColumns.split(' ').length)
  expect(await columns()).toBe(2)
  const separator = page.getByRole('separator', { name: 'Resize the panel' })
  // Dragged right as far as it goes: the pane at its narrowest.
  const edge = (await separator.boundingBox())!
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2)
  await page.mouse.down()
  await page.mouse.move(edge.x + 600, edge.y + edge.height / 2, { steps: 5 })
  await page.mouse.up()
  await expect(separator).toHaveAttribute('aria-valuenow', '400')
  await expect.poll(columns).toBe(1)
  await row.focus()

  // Its own page, from the panel.
  await panel.getByRole('link', { name: 'Open full page' }).click()
  await expect(page).toHaveURL(`/acme/projects/ERP/tasks/${number}`)
  await expect(page.getByRole('heading', { level: 1, name: `Ledger ${stamp}` })).toBeFocused()
  await expect(page).toHaveTitle(`ERP-TA-${number} · Waterline`)
  await expectNoA11yViolations(page)

  // Edit: the title, saved, the page renamed.
  await page.getByRole('button', { name: 'Edit' }).click()
  await expect(
    page.getByRole('heading', { level: 1, name: `Editing ERP-TA-${number}` }),
  ).toBeVisible()
  const title = page.getByRole('textbox', { name: 'Title', exact: true })
  await expect(title).toBeFocused()
  await expectNoA11yViolations(page)
  await title.fill(`Ledger posted ${stamp}`)
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(
    page.getByRole('heading', { level: 1, name: `Ledger posted ${stamp}` }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Edit' })).toBeFocused()

  // Change status: In progress (the badge under the h1, not the live region saying so).
  await page.getByRole('button', { name: /^Change status/ }).click()
  await page.getByRole('menuitem', { name: 'In progress' }).click()
  await expect(page.locator('main header').getByText('Status: In progress')).toBeVisible()
  await page.reload()
  await expect(page.locator('main header').getByText('Status: In progress')).toBeVisible()
})
