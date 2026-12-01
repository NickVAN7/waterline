import { expect, test, type Locator, type Page } from '@playwright/test'

import { expectFocusNotObscured, expectNoA11yViolations } from './support/a11y'
import { signIn } from './support/demo'
import { expectOnlyTokenColors } from './support/theme'

// The board (DL-346, DL-430, DL-431; UI-SVR-1 to 7): a real drag across columns that the server
// agrees to, a drag it refuses snapping back with its message, the status menu, and Open. Each
// theme run makes its own tasks, named by the run, and searches for them.
const KEY = 'ERP'

async function createTask(page: Page, title: string, assignee?: string) {
  const headers = { Origin: new URL(page.url()).origin }
  const created = await page.request.post(`/api/projects/${KEY}/tasks`, {
    headers,
    data: { title },
  })
  expect(created.status()).toBe(201)
  const { number, version } = await created.json()
  if (assignee) {
    const assigned = await page.request.patch(`/api/projects/${KEY}/tasks/${number}`, {
      headers,
      data: { version, assignee_id: assignee },
    })
    expect(assigned.status()).toBe(200)
  }
  return number as number
}

const column = (page: Page, label: string) =>
  page.locator('.wx-column').filter({ has: page.locator('.wx-title', { hasText: label }) })
const card = (page: Page, title: string) => page.getByRole('button', { name: new RegExp(title) })
// The board's Change status, Move, and Open, on the filters' line (DL-433).
const actions = (page: Page) => page.locator('#task-actions')

// A pointer drag, step by step, as a person makes it: SVAR starts a drag past a few pixels.
async function drag(page: Page, from: Locator, to: Locator) {
  const a = (await from.boundingBox())!
  const b = (await to.boundingBox())!
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10, { steps: 5 })
  await page.mouse.move(b.x + b.width / 2, b.y + 40, { steps: 15 })
  await page.mouse.up()
}

// Wide enough for all five columns: a drop is aimed at a column's box, which must be on screen
// (narrower, the board scrolls sideways).
test.use({ viewport: { width: 1800, height: 900 } })

test('the board: full width, a drag and Change status allowed and refused, selecting opens', async ({
  page,
}, testInfo) => {
  await signIn(page, 'liam')
  const stamp = `board-${testInfo.project.name}-${Date.now()}`
  const members = await page.request.get(`/api/projects/${KEY}/members?q=liam`)
  const liam = (await members.json()).items[0].user_id as string
  await createTask(page, `Draft ${stamp}`)
  const mine = await createTask(page, `Liam's ${stamp}`, liam)
  // One in Done, the last column, which the open panel pushes off the narrowed board.
  const finished = await createTask(page, `Finished ${stamp}`)
  const read = await page.request.get(`/api/projects/${KEY}/tasks/${finished}`)
  const done = await page.request.patch(`/api/projects/${KEY}/tasks/${finished}`, {
    headers: { Origin: new URL(page.url()).origin },
    data: { version: (await read.json()).version, status: 'done' },
  })
  expect(done.status()).toBe(200)

  // The Board tab, carrying the search.
  await page.goto(`/acme/projects/${KEY}/tasks/backlog?q=${stamp}`)
  await page
    .getByRole('navigation', { name: 'Task views' })
    .getByRole('link', { name: 'Board' })
    .click()
  await expect(page).toHaveURL(new RegExp(`/tasks/board\\?q=${stamp}`))
  await expect(page.getByRole('region', { name: 'Task board' })).toBeVisible()
  await expect(column(page, 'To do').getByRole('button')).toHaveCount(2)
  await expectNoA11yViolations(page)
  await expectOnlyTokenColors(page, '.wx-kanban')
  // Under forced colors only the current tab has its bar: a transparent one would show (TD-112).
  await page.emulateMedia({ forcedColors: 'active' })
  const bars = await page
    .getByRole('navigation', { name: 'Task views' })
    .getByRole('link')
    .evaluateAll((links) =>
      links.map((a) => [a.textContent?.trim(), getComputedStyle(a).borderBottomWidth]),
    )
  expect(bars).toEqual([
    ['Backlog', '0px'],
    ['Board', '3px'],
  ])
  await page.emulateMedia({ forcedColors: 'none' })

  // A drag to In progress: the server agrees, and a reload keeps it there.
  await drag(page, card(page, `Draft ${stamp}`), column(page, 'In progress'))
  await expect(column(page, 'In progress').getByRole('button', { name: /Draft/ })).toBeVisible()
  await page.reload()
  await expect(column(page, 'In progress').getByRole('button', { name: /Draft/ })).toBeVisible()

  // The columns share the board's width (DL-433): the last one ends at the board's edge.
  const edges = await page.evaluate(() => {
    const board = document.querySelector('.wx-content')!.getBoundingClientRect()
    const columns = Array.from(document.querySelectorAll('.wx-column'), (c) =>
      c.getBoundingClientRect(),
    )
    return { board: board.right, last: columns.at(-1)!.right, first: columns[0]!.width }
  })
  expect(Math.abs(edges.board - edges.last)).toBeLessThan(2)
  expect(edges.first).toBeGreaterThan(280)
  // Change status and Move on the filters' line (DL-433).
  const search = (await page.getByRole('searchbox', { name: 'Search tasks' }).boundingBox())!
  const status = (await page.getByRole('button', { name: /^Change status/ }).boundingBox())!
  expect(Math.abs(status.y + status.height - (search.y + search.height))).toBeLessThan(4)

  // Enter selects the card, which opens it beside the board (DL-432): no Open button, the open
  // card marked, in our colors.
  await expect(page.getByRole('button', { name: /^Open/ })).toHaveCount(0)
  await card(page, `Liam's ${stamp}`).focus()
  await page.keyboard.press('Enter')
  // Focus kept on the card, so a keyboard user browses (DL-435).
  await expect(page.getByRole('heading', { level: 2, name: `Liam's ${stamp}` })).toBeVisible()
  await expect(card(page, `Liam's ${stamp}`)).toBeFocused()
  await expect(card(page, `Liam's ${stamp}`)).toHaveAttribute('aria-current', 'true')
  await expectNoA11yViolations(page)
  await expectOnlyTokenColors(page, '.wx-kanban')
  // Closed, the card stays selected, with focus.
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(card(page, `Liam's ${stamp}`)).toBeFocused()
  await expect(page.getByText(`ERP-TA-${mine} selected.`)).toBeAttached()
  await expectFocusNotObscured(page, 40)

  // A card in Done: the panel narrows the board to its columns' minimum, and the card chosen is
  // scrolled back into view.
  await card(page, `Finished ${stamp}`).click()
  await expect(page.getByRole('heading', { level: 2, name: `Finished ${stamp}` })).toBeVisible()
  await expect(card(page, `Finished ${stamp}`)).toBeInViewport()
  await page.getByRole('button', { name: 'Close' }).click()
  await card(page, `Liam's ${stamp}`).click()
  await page.getByRole('button', { name: 'Close' }).click()

  // Change status, the drag's alternative (UI-SVR-6), on the filters' line: the server agrees to
  // Blocked, with the menu open checked for axe.
  await actions(page)
    .getByRole('button', { name: /^Change status/ })
    .click()
  await expect(page.getByRole('menuitem', { name: 'Blocked' })).toBeVisible()
  await expectNoA11yViolations(page)
  await page.getByRole('menuitem', { name: 'Blocked' }).click()
  await expect(column(page, 'Blocked').getByRole('button', { name: /Liam's/ })).toBeVisible()

  // Ben, a member, may not move Liam's task to Done (design-doc §6): the drop snaps back, and
  // the reason is shown.
  await page.context().clearCookies()
  await signIn(page, 'ben')
  await page.goto(`/acme/projects/${KEY}/tasks/board?q=${stamp}`)
  await drag(page, card(page, `Liam's ${stamp}`), column(page, 'Done'))
  await expect(page.getByRole('alert')).toContainText(`You can't move ERP-TA-${mine} to Done.`)
  await expect(column(page, 'Blocked').getByRole('button', { name: /Liam's/ })).toBeVisible()
  await expect(column(page, 'Done').getByRole('button', { name: /Liam's/ })).toHaveCount(0)
  await expectNoA11yViolations(page)
  // And through Change status: refused the same way, the card where it was.
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await card(page, `Liam's ${stamp}`).click()
  await expect(page.getByRole('heading', { level: 2, name: `Liam's ${stamp}` })).toBeVisible()
  // The board's own, not the open task's in the panel.
  await actions(page)
    .getByRole('button', { name: /^Change status/ })
    .click()
  await page.getByRole('menuitem', { name: 'Done' }).click()
  await expect(page.getByRole('alert')).toContainText(`You can't move ERP-TA-${mine} to Done.`)
  await expect(column(page, 'Blocked').getByRole('button', { name: /Liam's/ })).toBeVisible()
})

test('a reader selects and opens a card, with no menus and no drag (DL-431)', async ({
  page,
}, testInfo) => {
  await signIn(page, 'liam')
  const stamp = `reader-${testInfo.project.name}-${Date.now()}`
  await createTask(page, `Read only ${stamp}`)
  await page.context().clearCookies()

  await signIn(page, 'dev')
  await page.goto(`/acme/projects/${KEY}/tasks/board?q=${stamp}`)
  await expect(page.getByRole('button', { name: /^Move/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Change status' })).toHaveCount(0)
  // A press and a pull: no drag starts, so SVAR draws no ghost card (the wrapper stops it).
  const box = (await card(page, `Read only ${stamp}`).boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 30, { steps: 10 })
  await expect(page.locator('.wx-ghost')).toHaveCount(0)
  await page.mouse.up()
  await expect(column(page, 'To do').getByRole('button', { name: /Read only/ })).toBeVisible()

  // Selecting opens it (DL-432).
  await card(page, `Read only ${stamp}`).click()
  await expect(page.getByRole('heading', { level: 2, name: `Read only ${stamp}` })).toBeVisible()
  await expectNoA11yViolations(page)
})

test.describe('below 80rem, where the panel covers the board', () => {
  test.use({ viewport: { width: 1100, height: 800 } })

  test('selecting only selects; Open opens the task over the board (DL-432)', async ({
    page,
  }, testInfo) => {
    await signIn(page, 'liam')
    const stamp = `narrow-${testInfo.project.name}-${Date.now()}`
    const number = await createTask(page, `Narrow ${stamp}`)
    await page.goto(`/acme/projects/${KEY}/tasks/board?q=${stamp}`)

    await card(page, `Narrow ${stamp}`).click()
    await expect(page.getByText(`ERP-TA-${number} selected.`)).toBeAttached()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.getByRole('button', { name: `Open ERP-TA-${number}` }).click()

    await expect(
      page.getByRole('dialog').getByRole('heading', { level: 2, name: `Narrow ${stamp}` }),
    ).toBeFocused()
    await expectNoA11yViolations(page)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: `Open ERP-TA-${number}` })).toBeFocused()
  })
})
