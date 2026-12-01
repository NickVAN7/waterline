import { expect, test } from '@playwright/test'

import { expectNoA11yViolations } from './support/a11y'
import { signIn } from './support/demo'
import { expectOnlyTokenColors } from './support/theme'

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
  // The people and planning (S3-C23a): an assignee from the picker, a due date typed, the
  // calendar opened (its colors our tokens, axe), and an estimate.
  const assignee = page.getByRole('combobox', { name: 'Assignee' })
  await assignee.fill('ben')
  await page.getByRole('option', { name: /^Ben/ }).click()
  const due = page.getByRole('combobox', { name: 'Due date', exact: true })
  await due.fill('2026-12-20')
  await due.locator('xpath=following-sibling::button').click()
  await expect(page.locator('.p-datepicker-panel')).toBeVisible()
  // Its transitions done: a color mid-way is neither token.
  await page.waitForFunction(
    () =>
      document.querySelector('.p-datepicker-panel')!.getAnimations({ subtree: true }).length === 0,
  )
  // Colors first: axe scrolls as it checks, and PrimeVue closes the calendar on any scroll.
  await expectOnlyTokenColors(page, '.p-datepicker-panel')
  await expectNoA11yViolations(page)
  await page.keyboard.press('Escape')
  await expect(page.locator('.p-datepicker-panel')).toBeHidden()
  await page.getByRole('spinbutton', { name: 'Estimate', exact: true }).fill('5')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(
    page.getByRole('heading', { level: 1, name: `Ledger posted ${stamp}` }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Edit' })).toBeFocused()
  const fact = (term: string) =>
    page.locator('main dl > div', { has: page.getByText(term, { exact: true }) })
  await expect(fact('Assignee')).toContainText('Ben')
  // The day itself, as the browser's locale writes it: never a day off (UI-SVR-8).
  await expect(fact('Due date')).toContainText(
    new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(2026, 11, 20)),
  )
  await expect(fact('Estimate')).toContainText('5')

  // Change status: In progress (the badge under the h1, not the live region saying so).
  await page.getByRole('button', { name: /^Change status/ }).click()
  await page.getByRole('menuitem', { name: 'In progress' }).click()
  await expect(page.locator('main header').getByText('Status: In progress')).toBeVisible()
  await page.reload()
  await expect(page.locator('main header').getByText('Status: In progress')).toBeVisible()
})

test.describe('below 80rem, the panel a modal dialog', () => {
  test.use({ viewport: { width: 1100, height: 800 } })

  test("Esc in the edit form's calendar closes the calendar, not the dialog (traps)", async ({
    page,
  }, testInfo) => {
    await signIn(page, 'liam')
    const stamp = `calendar-${testInfo.project.name}-${Date.now()}`
    const created = await page.request.post('/api/projects/ERP/tasks', {
      headers: { Origin: new URL(page.url()).origin },
      data: { title: `Calendar ${stamp}` },
    })
    const { number } = await created.json()
    await page.goto(`/acme/projects/ERP/tasks/backlog?open=TA-${number}`)
    const dialog = page.getByRole('dialog', { name: `Calendar ${stamp}` })
    await expect(dialog).toBeVisible()

    await dialog.getByRole('button', { name: 'Edit' }).click()
    // Named "Editing ERP-TA-n" now (F17).
    const editing = page.getByRole('dialog', { name: `Editing ERP-TA-${number}` })
    const start = editing.getByRole('combobox', { name: 'Start date', exact: true })
    await start.locator('xpath=following-sibling::button').click()
    await expect(page.locator('.p-datepicker-panel')).toBeVisible()
    await expectNoA11yViolations(page)
    await page.keyboard.press('Escape')

    await expect(page.locator('.p-datepicker-panel')).toBeHidden()
    await expect(editing).toBeVisible()
    await expect(editing.getByRole('textbox', { name: 'Title', exact: true })).toBeVisible()
  })
})
