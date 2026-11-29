import { expect, test, type Page } from '@playwright/test'

import { expectFocusNotObscured, expectNoA11yViolations } from './support/a11y'
import { signIn } from './support/demo'
import { expectOnlyTokenColors } from './support/theme'

// The backlog (DL-346, DL-372, DL-425; TD-138): a list longer than its region, moved with the
// menu outside it, a task opened in the side panel, and a display sort. Each theme run makes its
// own tasks, named by the run, and searches for them, so the two never meet.
const KEY = 'ERP'
const COUNT = 40

async function createTasks(page: Page, stamp: string) {
  const headers = { Origin: new URL(page.url()).origin }
  for (let n = 1; n <= COUNT; n += 1) {
    const response = await page.request.post(`/api/projects/${KEY}/tasks`, {
      headers,
      data: { title: `Task ${n} ${stamp}` },
    })
    expect(response.status()).toBe(201)
  }
}

const rows = (page: Page) => page.locator('tbody tr[data-task-row]')

test('the backlog: a long list moved by the menu, a task in the panel, in our colors', async ({
  page,
}, testInfo) => {
  await signIn(page, 'liam')
  const stamp = `${testInfo.project.name}-${Date.now()}`
  await createTasks(page, stamp)

  // Tasks in the project's navigation; the search keeps this run's tasks.
  await page.goto(`/acme/projects/${KEY}`)
  await page
    .getByRole('navigation', { name: 'Project' })
    .getByRole('link', { name: 'Tasks' })
    .click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('ERP Rollout tasks')
  await page.getByRole('searchbox', { name: 'Search tasks' }).fill(stamp)
  await expect(page.getByText(`${COUNT} tasks`, { exact: true })).toBeAttached()
  await expect(rows(page).first()).toContainText(`Task 1 ${stamp}`)
  // The scroller draws only what's near the view: fewer rows than tasks.
  expect(await rows(page).count()).toBeLessThan(COUNT)
  await expectNoA11yViolations(page)
  await expectOnlyTokenColors(page, '[data-pc-name=datatable]')

  // Move to bottom, from the keyboard: the moved row, not drawn before, is scrolled to and has
  // focus (TD-138), its place in the whole list read out.
  await rows(page).first().click()
  const move = page.getByRole('button', { name: /^Move ERP-TA-/ })
  await move.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'Move to bottom' }).click()
  const moved = page.locator('tbody tr[data-task-row]', { hasText: `Task 1 ${stamp}` })
  await expect(moved).toBeFocused()
  await expect(moved).toHaveAttribute('aria-rowindex', String(COUNT + 1))
  // Up through the list from there: no focused row under the sticky header (UI-SHL-3).
  for (let step = 0; step < 15; step += 1) await page.keyboard.press('ArrowUp')
  const clear = await page.evaluate(() => {
    const row = document.activeElement!.getBoundingClientRect()
    const header = document.querySelector('thead')!.getBoundingClientRect()
    return row.top >= header.bottom - 1
  })
  expect(clear).toBe(true)
  await expectFocusNotObscured(page, 40)

  // Its ID opens it in the side panel, read-only, named by its title (DL-425); Esc closes it,
  // back on the ID.
  // Back at the top, where the scroller draws it, found by its title.
  await page.getByRole('region', { name: 'Backlog' }).evaluate((region) => (region.scrollTop = 0))
  const link = rows(page)
    .filter({ hasText: `Task 2 ${stamp}` })
    .getByRole('link')
  await link.click()
  await expect(page.getByRole('heading', { level: 2, name: `Task 2 ${stamp}` })).toBeFocused()
  await expect(page.getByRole('link', { name: 'Open full page' })).toHaveCount(0)
  await expectNoA11yViolations(page)
  // The open row marked, and the ID a full pointer target (UI-TOK-6), not by the spacing rule.
  await expectOnlyTokenColors(page, '[data-pc-name=datatable]')
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(24)
  await page.keyboard.press('Escape')
  await expect(link).toBeFocused()

  // A display sort: no moving, and the note says how to move again.
  await page.getByRole('combobox', { name: 'Order' }).selectOption({ label: 'ID' })
  await expect(page.getByText('Sorted by ID: choose Manual order to move tasks.')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Move/ })).toHaveCount(0)

  // Export CSV holds what the list shows.
  const href = await page.getByRole('link', { name: 'Export CSV' }).getAttribute('href')
  const file = await page.request.get(href!)
  expect(file.status()).toBe(200)
  expect((await file.text()).match(new RegExp(stamp, 'g'))).toHaveLength(COUNT)
})
