import { expect, test, type Page } from '@playwright/test'

import { expectFocusNotObscured, expectNoA11yViolations } from './support/a11y'
import { signIn } from './support/demo'
import { expectOnlyTokenColors } from './support/theme'

// The backlog (DL-346, DL-372, DL-425; TD-138): a list longer than its region, moved with the
// menu outside it, a task opened in the side panel, and a display sort (Sort by, a column header). Each theme run makes its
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

// How far List settings' right edge is from the table's, in px (S5-C0i).
async function settingsToTable(page: Page) {
  const button = (await page.getByRole('button', { name: 'List settings' }).boundingBox())!
  const table = (await page.locator('[data-pc-name=datatable]').boundingBox())!
  return Math.abs(button.x + button.width - (table.x + table.width))
}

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
  // The empty deleted-task message takes no space (UI-SHL-11): the views' tabs sit as close under
  // the header as with no message there at all (the stack's gap-6 less the tabs' -mt-3).
  const header = await page.locator('main header').first().boundingBox()
  const views = await page.getByRole('navigation', { name: 'Task views' }).boundingBox()
  expect(Math.round(views!.y - (header!.y + header!.height))).toBe(12)
  await page.getByRole('searchbox', { name: 'Search tasks' }).fill(stamp)
  await expect(page.locator('p[aria-live="polite"]', { hasText: `${COUNT} tasks` })).toBeAttached()
  // The match count, shown too (R15.5), not only said.
  const count = page.locator('span', { hasText: new RegExp(`^${COUNT} tasks$`) })
  await expect(count).toBeVisible()
  // Under the list, in view without scrolling the page; the list starts 12px under the filters.
  await expect(count).toBeInViewport({ ratio: 1 })
  const list = (await page.locator('[data-pc-name=datatable]').boundingBox())!
  const add = (await page.getByRole('button', { name: 'Add filter' }).boundingBox())!
  expect(Math.round(list.y - add.y - add.height)).toBe(12)
  expect((await count.boundingBox())!.y).toBeGreaterThanOrEqual(list.y + list.height)
  await expect(rows(page).first()).toContainText(`Task 1 ${stamp}`)
  // The handle doesn't make its row taller than the scroller counts on: 3rem and a border (R0j.8).
  expect((await rows(page).first().boundingBox())!.height).toBeLessThanOrEqual(49)
  // The scroller draws only what's near the view: fewer rows than tasks.
  expect(await rows(page).count()).toBeLessThan(COUNT)
  await expectNoA11yViolations(page)
  await expectOnlyTokenColors(page, '[data-pc-name=datatable]')
  // List settings ends the filters' line, over the table's right edge.
  await expect.poll(() => settingsToTable(page)).toBeLessThanOrEqual(1)

  // Move to bottom, from the keyboard: the moved row, not drawn before, is scrolled to and has
  // focus (TD-138), its place in the whole list read out.
  await rows(page).first().click()
  // At 80rem the selected row is the open task (DL-432): selecting opened it beside the list, focus
  // kept on the row (DL-435).
  const first = rows(page).filter({ hasText: `Task 1 ${stamp}` })
  await expect(page.getByRole('heading', { level: 2, name: `Task 1 ${stamp}` })).toBeVisible()
  await expect(first).toBeFocused()
  // Closed, the row is still selected, with focus back on it.
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(first).toHaveAttribute('aria-selected', 'true')
  await expect(first).toBeFocused()
  // A task selected, Move comes before List settings, which stays at the right edge.
  const move = page.getByRole('button', { name: /^Move ERP-TA-/ })
  await expect(move).toBeVisible()
  await expect.poll(() => settingsToTable(page)).toBeLessThanOrEqual(1)
  await move.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'Move to bottom' }).click()
  // The menu gone before focus moves on: closing, it still covers the last column's header.
  await expect(page.getByRole('menu')).toHaveCount(0)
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
  // The task's own page, from the panel (DL-436).
  await expect(page.getByRole('link', { name: 'Open full page' })).toHaveAttribute(
    'href',
    /\/acme\/projects\/ERP\/tasks\/\d+$/,
  )
  await expectNoA11yViolations(page)
  // The open row marked, and the ID a full pointer target (UI-TOK-6), not by the spacing rule.
  await expectOnlyTokenColors(page, '[data-pc-name=datatable]')
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(24)
  await page.keyboard.press('Escape')
  await expect(link).toBeFocused()

  // A display sort, from Add filter's Sort by group (S4-C15): a chip, no moving, and the note says
  // how to move again.
  await page.getByRole('button', { name: 'Add filter' }).click()
  await page
    .getByRole('menu', { name: 'Add filter' })
    .getByRole('menuitem', { name: 'Sort by ID' })
    .click()
  await expect(page.getByRole('button', { name: 'Sort: ID, lowest first' })).toBeVisible()
  // A click closes the menu without putting focus back: the item does (UI-TBL-10).
  await expect(page.getByRole('button', { name: 'Add filter' })).toBeFocused()
  await expect(
    page.getByText('Sorted by ID, lowest first: remove the sort to move tasks.'),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: /^Move/ })).toHaveCount(0)
  // Its column header: sorted, and again the other way, focus staying on it.
  const idColumn = page.getByRole('columnheader', { name: 'ID', exact: true })
  await expect(idColumn).toHaveAttribute('aria-sort', 'ascending')
  await idColumn.getByRole('button').click()
  await expect(page.getByRole('button', { name: 'Sort: ID, highest first' })).toBeVisible()
  await expect(idColumn).toHaveAttribute('aria-sort', 'descending')
  await expect(idColumn.getByRole('button')).toBeFocused()
  await expectNoA11yViolations(page)
  // In the chip's popover, an arrow key moves to the next sort and applies it, still open; Enter on
  // the sort chosen closes it, focus on the chip.
  const sortPopover = page.getByRole('dialog', { name: 'Sort' })
  await page.getByRole('button', { name: 'Sort: ID, highest first' }).click()
  await expect(sortPopover.getByRole('radio', { name: 'ID' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  const nextSort = page.getByRole('button', { name: 'Sort: Last updated, newest first' })
  await expect(nextSort).toBeVisible()
  await expect(sortPopover.getByRole('radio', { name: 'Last updated' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(sortPopover).toBeHidden()
  await expect(nextSort).toBeFocused()
  // Beside the panel the filters' line wraps, with no Move on it while sorted: List settings is
  // still over the table's right edge.
  await rows(page).first().getByRole('link').click()
  await expect(page.getByRole('button', { name: 'Close' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Move/ })).toHaveCount(0)
  await expect.poll(() => settingsToTable(page)).toBeLessThanOrEqual(1)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Close' })).toHaveCount(0)

  // Export CSV holds what the list shows.
  const href = await page.getByRole('link', { name: 'Export CSV' }).getAttribute('href')
  const file = await page.request.get(href!)
  expect(file.status()).toBe(200)
  expect((await file.text()).match(new RegExp(stamp, 'g'))).toHaveLength(COUNT)
})

test('the backlog filtered by a person picked in the filter, then by None (DL-428, DL-442)', async ({
  page,
}, testInfo) => {
  await signIn(page, 'liam')
  const stamp = `people-${testInfo.project.name}-${Date.now()}`
  const headers = { Origin: new URL(page.url()).origin }
  const members = await page.request.get(`/api/projects/${KEY}/members?q=liam`)
  const liam = (await members.json()).items[0].user_id as string
  // Created, then assigned: a new task takes its assignee through an update.
  for (const title of [`Mine ${stamp}`, `Nobody's ${stamp}`]) {
    const response = await page.request.post(`/api/projects/${KEY}/tasks`, {
      headers,
      data: { title },
    })
    expect(response.status()).toBe(201)
    if (!title.startsWith('Mine')) continue
    const { number, version } = await response.json()
    const assigned = await page.request.patch(`/api/projects/${KEY}/tasks/${number}`, {
      headers,
      data: { version, assignee_id: liam },
    })
    expect(assigned.status()).toBe(200)
  }
  await page.goto(`/acme/projects/${KEY}/tasks/backlog`)
  await page.getByRole('searchbox', { name: 'Search tasks' }).fill(stamp)
  await expect(page.locator('p[aria-live="polite"]', { hasText: /^2 tasks$/ })).toBeAttached()

  // Add filter → Assignee, by mouse (traps.md): its popover opens on its first value, None.
  await page.getByRole('button', { name: 'Add filter' }).click()
  await page.getByRole('menuitem', { name: 'Assignee', exact: true }).click()
  const popover = page.getByRole('dialog', { name: 'Assignee filter' })
  await expect(popover.getByRole('checkbox', { name: 'None' })).toBeFocused()
  await expect(popover.getByRole('radio')).toHaveCount(0)

  // A person chosen by mouse from the picker's list: applied, and the popover closes, focus on the
  // chip (S5-C0i).
  const picker = popover.getByRole('combobox', { name: 'Add a person' })
  await picker.click()
  await picker.pressSequentially('liam')
  await page.getByRole('option', { name: /^Liam Lewis/ }).click()
  const chip = page.getByRole('button', { name: 'Assignee: Liam Lewis' })
  await expect(chip).toBeFocused()
  await expect(popover).toBeHidden()
  await expect(page.locator('p[aria-live="polite"]', { hasText: /^1 task$/ })).toBeAttached()
  await expect(rows(page)).toHaveText([new RegExp(`Mine ${stamp}`)])

  // The chip opens it again, the person ticked.
  await chip.click()
  await expect(popover.getByRole('checkbox', { name: 'Liam Lewis' })).toBeChecked()
  await expectNoA11yViolations(page)

  // Esc in the picker's open list closes the list, not the popover: one layer at a time.
  await picker.click()
  await picker.pressSequentially('li')
  await expect(page.getByRole('option', { name: /^Liam Lewis/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('option', { name: /^Liam Lewis/ })).toHaveCount(0)
  await expect(popover).toBeVisible()
  // Esc again, the list closed: the popover closes, focus back on its chip (S3-C33 review).
  await expect(picker).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(popover).toBeHidden()
  await expect(chip).toBeFocused()

  // None, with Enter, which a native box ignores: it unticks the person, the unassigned task is the
  // one left; the popover closes and the same key doesn't open it again. The URL keeps it.
  await chip.click()
  await popover.getByRole('checkbox', { name: 'None' }).focus()
  await page.keyboard.press('Enter')
  const noneChip = page.getByRole('button', { name: 'Assignee: None' })
  await expect(noneChip).toBeFocused()
  await expect(rows(page)).toHaveText([new RegExp(`Nobody's ${stamp}`)])
  await expect(popover).toBeHidden()
  await expect(noneChip).toHaveAttribute('aria-expanded', 'false')
  await page.reload()
  await expect(noneChip).toBeVisible()
  await expect(rows(page)).toHaveText([new RegExp(`Nobody's ${stamp}`)])

  // The last value unticked with Space: the chip goes, focus on Add filter, its menu left closed.
  await noneChip.click()
  await expect(popover.getByRole('checkbox', { name: 'None' })).toBeFocused()
  await page.keyboard.press('Space')
  await expect(page.locator('p[aria-live="polite"]', { hasText: /^2 tasks$/ })).toBeAttached()
  await expect(page.getByRole('button', { name: 'Add filter' })).toBeFocused()
  await expect(popover).toBeHidden()
  await expect(page.getByRole('button', { name: 'Remove Assignee filter' })).toHaveCount(0)
  await expect(page.getByRole('menu')).toHaveCount(0)
})

test('a long Workstream filter: found by name, ticked without losing focus (DL-428)', async ({
  page,
}, testInfo) => {
  await signIn(page, 'liam')
  const stamp = `rq-${testInfo.project.name}-${Date.now()}`
  const headers = { Origin: new URL(page.url()).origin }
  // Workstreams, not requirements: no other spec counts the project's workstreams, while the
  // requirements spec expects its tree as it made it.
  for (let n = 1; n <= 12; n += 1) {
    const response = await page.request.post(`/api/projects/${KEY}/workstreams`, {
      headers,
      data: { name: `Stream ${n} ${stamp}` },
    })
    expect(response.status()).toBe(201)
  }
  const task = await page.request.post(`/api/projects/${KEY}/tasks`, {
    headers,
    data: {
      title: `A task with a title long enough to need an ellipsis beside the panel ${stamp}`,
    },
  })
  expect(task.status()).toBe(201)
  const { number } = await task.json()
  await page.goto(`/acme/projects/${KEY}/tasks/backlog`)

  await page.getByRole('button', { name: 'Add filter' }).click()
  await page.getByRole('menuitem', { name: 'Workstream' }).click()
  const popover = page.getByRole('dialog', { name: 'Workstream filter' })
  const find = popover.getByRole('searchbox', { name: 'Find workstream' })
  await find.fill(stamp)
  await expect(popover.getByText(/more: type to find them\./)).toHaveCount(0)
  const twelfth = popover.getByRole('checkbox', { name: new RegExp(`Stream 12 ${stamp}$`) })
  await twelfth.focus()
  await page.keyboard.press('Space')
  // The choice closes the popover, focus on its chip (S5-C0i), which opens it again.
  const chip = page.getByRole('button', { name: new RegExp(`^Workstream: Stream 12`) })
  await expect(chip).toBeFocused()
  await expect(popover).toBeHidden()
  await chip.click()
  await expect(twelfth).toBeChecked()
  await expect(twelfth).toBeFocused()
  await find.fill('nothing like it')
  await expect(popover.getByText('No workstream matches.')).toBeVisible()
  await expectNoA11yViolations(page)
  await page.keyboard.press('Escape')

  // With a task open in the panel, titles end in an ellipsis (S3-C20's critique).
  await page.getByRole('button', { name: /^Remove Workstream filter/ }).click()
  await page.getByRole('searchbox', { name: 'Search tasks' }).fill(stamp)
  await rows(page)
    .getByRole('link', { name: `ERP-TA-${number}` })
    .click()
  const title = rows(page).getByText(/A task with a title long enough/)
  await expect(title).toHaveCSS('text-overflow', 'ellipsis')
  expect(await title.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
})

test.describe('below 80rem, where the panel covers the list', () => {
  test.use({ viewport: { width: 1100, height: 800 } })

  test('selecting a row only selects; its ID opens the task over the list (DL-432)', async ({
    page,
  }, testInfo) => {
    await signIn(page, 'liam')
    const stamp = `narrow-${testInfo.project.name}-${Date.now()}`
    const headers = { Origin: new URL(page.url()).origin }
    const created = await page.request.post(`/api/projects/${KEY}/tasks`, {
      headers,
      data: { title: `Narrow ${stamp}` },
    })
    const { number } = await created.json()
    await page.goto(`/acme/projects/${KEY}/tasks/backlog?q=${stamp}`)

    await rows(page).first().click()
    await expect(page.getByText(`ERP-TA-${number} selected.`)).toBeAttached()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page).not.toHaveURL(/open=/)
    await rows(page)
      .first()
      .getByRole('link', { name: `ERP-TA-${number}` })
      .click()

    await expect(
      page.getByRole('dialog').getByRole('heading', { level: 2, name: `Narrow ${stamp}` }),
    ).toBeFocused()
    await expectNoA11yViolations(page)
  })
})

test('a row dragged by its handle with the mouse moves', async ({ page }, testInfo) => {
  await signIn(page, 'liam')
  const stamp = `drag-${testInfo.project.name}-${Date.now()}`
  const headers = { Origin: new URL(page.url()).origin }
  for (const n of [1, 2]) {
    const response = await page.request.post(`/api/projects/${KEY}/tasks`, {
      headers,
      data: { title: `Task ${n} ${stamp}` },
    })
    expect(response.status()).toBe(201)
  }
  await page.goto(`/acme/projects/${KEY}/tasks/backlog`)
  await page.getByRole('searchbox', { name: 'Search tasks' }).fill(stamp)
  await expect(rows(page)).toHaveCount(2)
  await expect(rows(page).first()).toContainText(`Task 1 ${stamp}`)

  // Pressed on the grip, as a pointer user does (a press on its svg once started nothing; the
  // cell's centre misses the grip in a column wider than it, S4-C19).
  const handle = rows(page).nth(1).locator('[data-pc-section=reorderablerowhandle]')
  await handle.dragTo(rows(page).first(), { targetPosition: { x: 40, y: 2 } })

  await expect(rows(page).first()).toContainText(`Task 2 ${stamp}`)
  await page.reload()
  await page.getByRole('searchbox', { name: 'Search tasks' }).fill(stamp)
  await expect(rows(page).first()).toContainText(`Task 2 ${stamp}`)
})
