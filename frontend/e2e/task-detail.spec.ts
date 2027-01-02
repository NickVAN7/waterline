import { expect, type Locator, type Page, test, type TestInfo } from '@playwright/test'

import { expectNoA11yViolations } from './support/a11y'
import { signIn } from './support/demo'
import { expectPanelHeader } from './support/panel'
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
  // The facts beyond the summary line are behind More details (R16.2).
  await panel.getByText('More details').click()
  await expect(panel.getByText('No requirement')).toBeVisible()
  await expectNoA11yViolations(page)

  // Its facts are in one column, each value beside its term on one line (DL-491 (6)).
  const columns = (grid: Locator) =>
    grid.first().evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)
  expect(await columns(panel.locator('details dl'))).toBe(1)
  const stacked = await panel.locator('details dl > div').evaluateAll((pairs) =>
    pairs
      .filter((pair) => {
        const [term, value] = ['dt', 'dd'].map((part) =>
          pair.querySelector(part)!.getBoundingClientRect(),
        )
        return value!.left < term!.right || value!.top >= term!.bottom
      })
      .map((pair) => pair.textContent),
  )
  expect(stacked).toEqual([])
  // The edit form keeps two, by the pane's width, not the window's (TD-121): one at 400px.
  const formColumns = () => columns(panel.locator('form section:has(> h3) > div'))
  await panel.getByRole('button', { name: 'Actions', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Edit' }).click()
  await expect(panel.getByRole('textbox', { name: 'Title', exact: true })).toBeFocused()
  expect(await formColumns()).toBe(2)
  const separator = page.getByRole('separator', { name: 'Resize the panel' })
  // Dragged right as far as it goes: the pane at its narrowest.
  const edge = (await separator.boundingBox())!
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2)
  await page.mouse.down()
  await page.mouse.move(edge.x + 600, edge.y + edge.height / 2, { steps: 5 })
  await page.mouse.up()
  await expect(separator).toHaveAttribute('aria-valuenow', '400')
  await expect.poll(formColumns).toBe(1)
  await panel.getByRole('button', { name: 'Cancel' }).click()
  await panel.getByText('More details').click()
  // Nothing scrolls sideways at the pane's narrowest: the summary's names and phase break when
  // they must (WCAG 1.4.10, S4-C16a's review).
  // The test task has no phase: a long unbroken one written into the summary's Phase value.
  await panel
    .locator('section > dl dt', { hasText: 'Phase' })
    .locator('xpath=following-sibling::dd')
    .evaluate((dd) => (dd.textContent = 'Phase'.repeat(16)))
  expect(
    await panel.evaluate((aside) =>
      [aside, ...Array.from(aside.querySelectorAll('*'))].every(
        (e) =>
          !['auto', 'scroll'].includes(getComputedStyle(e).overflowX) ||
          e.scrollWidth <= e.clientWidth,
      ),
    ),
  ).toBe(true)
  // An icon button's name shows on keyboard focus too, in our tokens (TD-107, UI-STY-6).
  // Reached by Tab: focus set by script after the drag's mouse press isn't `:focus-visible`.
  await panel.getByRole('button', { name: 'Close' }).focus()
  await page.keyboard.press('Shift+Tab')
  await expect(panel.getByRole('button', { name: 'Copy link' })).toBeFocused()
  await expect(page.getByRole('tooltip')).toHaveText('Copy link')
  await expectOnlyTokenColors(page, '[role=tooltip]')
  await row.focus()

  // Its own page, from the panel.
  await panel.getByRole('link', { name: 'Open full page' }).click()
  await expect(page).toHaveURL(`/acme/projects/ERP/tasks/${number}`)
  await expect(page.getByRole('heading', { level: 1, name: `Ledger ${stamp}` })).toBeFocused()
  await expect(page).toHaveTitle(`ERP-TA-${number} · Waterline`)
  await expectNoA11yViolations(page)
  // At 320 px its tab is inside the page, and nothing scrolls sideways (WCAG 1.4.10).
  const size = page.viewportSize()!
  await page.setViewportSize({ width: 320, height: size.height })
  await expect(page.getByRole('tab', { name: 'History' })).toBeVisible()
  expect(
    await page
      .getByRole('tab')
      .evaluateAll((tabs) => tabs.map((t) => t.getBoundingClientRect().right <= innerWidth)),
  ).toEqual([true])
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0)
  await page.setViewportSize(size)

  // Edit: the title, saved, the page renamed.
  await page.getByRole('button', { name: 'Actions', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Edit' }).click()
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
  // The reporter, reassigned by the project's admin (TD-144), from its picker by keyboard.
  const reporter = page.getByRole('combobox', { name: 'Reporter' })
  await reporter.fill('chloe')
  await expect(page.getByRole('option', { name: /^Chloe/ })).toBeVisible()
  await reporter.press('ArrowDown')
  await reporter.press('Enter')
  await expect(reporter).toHaveValue(/^Chloe/)
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(
    page.getByRole('heading', { level: 1, name: `Ledger posted ${stamp}` }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Actions', exact: true })).toBeFocused()
  const fact = (term: string) =>
    page.locator('main dl > div', { has: page.getByText(term, { exact: true }) })
  await expect(fact('Assignee')).toContainText('Ben')
  await page.getByText('More details').click()
  // The day itself, as the browser's locale writes it: never a day off (UI-SVR-8).
  await expect(fact('Due date')).toContainText(
    new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(2026, 11, 20)),
  )
  await expect(fact('Estimate')).toContainText('5')
  await expect(fact('Reporter')).toContainText('Chloe')

  // Change status: In progress (the badge under the h1, not the live region saying so).
  // From its own button (DL-489); in its menu only the current status has the check, after its
  // label, so none is indented.
  const changeStatus = page.getByRole('button', {
    name: `Change status of ERP-TA-${number}`,
    exact: true,
  })
  await changeStatus.click()
  const current = page.getByRole('menuitem', { name: 'To do (current)' })
  await expect(page.getByRole('menuitem').locator('svg')).toHaveCount(1)
  const check = (await current.locator('svg').boundingBox())!
  const label = (await current.getByText('To do (current)').boundingBox())!
  expect(check.x).toBeGreaterThanOrEqual(label.x + label.width)
  await page.getByRole('menuitem', { name: 'In progress' }).click()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(page.locator('main header').getByText('Status: In progress')).toBeVisible()
  await expect(changeStatus).toBeFocused()
  await page.reload()
  await expect(page.locator('main header').getByText('Status: In progress')).toBeVisible()
})

// DL-489, R0j.1, R0j.2, R0j.5: beside the list at the default width, then as the overlay.
test("the panel's title shares its line with Change status and Actions, across 80rem", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, 'liam')
  const title = `Header ${testInfo.project.name} ${Date.now()}`
  const created = await page.request.post('/api/projects/ERP/tasks', {
    headers: { Origin: new URL(page.url()).origin },
    data: { title },
  })
  const { number } = await created.json()
  const id = `ERP-TA-${number}`
  await page.goto(`/acme/projects/ERP/tasks/backlog?open=TA-${number}`)
  const header = { id, title, actions: [`Change status of ${id}`, 'Actions'] }

  const pane = page.getByRole('complementary', { name: `Task ${id}` })
  await expectPanelHeader(pane, header)
  await expectNoA11yViolations(page)
  // In the Tab order: Close, then past the title (no stop of its own) to the actions.
  await pane.getByRole('button', { name: 'Close' }).focus()
  await page.keyboard.press('Tab')
  await expect(pane.getByRole('button', { name: header.actions[0], exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(pane.getByRole('button', { name: 'Actions', exact: true })).toBeFocused()

  // Crossing the width keeps the actions, and they work.
  await page.setViewportSize({ width: 1000, height: 800 })
  const overlay = page.getByRole('dialog', { name: title })
  await expectPanelHeader(overlay, header)
  await expectNoA11yViolations(page)
  const change = overlay.getByRole('button', { name: header.actions[0], exact: true })
  await change.click()
  await page.getByRole('menuitem', { name: 'In progress' }).click()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(change).toBeFocused()

  await page.setViewportSize({ width: 1440, height: 900 })
  await expectPanelHeader(pane, header)
})

/** A new task with a subtask, open in the panel 1000px wide (a modal dialog), its title focused. */
async function openNarrowPanel(page: Page, testInfo: TestInfo, height = 800) {
  await page.setViewportSize({ width: 1000, height })
  await signIn(page, 'liam')
  const stamp = `tip-${testInfo.project.name}-${Date.now()}`
  const headers = { Origin: new URL(page.url()).origin }
  const created = await page.request.post('/api/projects/ERP/tasks', {
    headers,
    data: { title: `Tooltip ${stamp}` },
  })
  const { number } = await created.json()
  await page.request.post(`/api/projects/ERP/tasks/${number}/subtasks`, {
    headers,
    data: { title: 'Map', description: '' },
  })
  await page.goto(`/acme/projects/ERP/tasks/backlog?open=TA-${number}`)
  const dialog = page.getByRole('dialog', { name: `Tooltip ${stamp}` })
  await expect(dialog.getByRole('heading', { name: `Tooltip ${stamp}` })).toBeFocused()
  const id = `ERP-TA-${number}.1`
  const more = dialog.getByRole('button', { name: `Actions for ${id}`, exact: true })
  await expect(more).toBeAttached()
  return {
    dialog,
    copy: dialog.getByRole('button', { name: 'Copy link' }),
    // The control before ⋯: the row's box, a description being added from ⋯ (S5-C0j).
    beforeMore: dialog.getByRole('checkbox', { name: 'Map' }),
    more,
    tooltip: page.getByRole('tooltip'),
  }
}

/** From the panel's title back by keyboard: Close, then Copy link. */
async function tabToCopyLink(page: Page, copy: Locator) {
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(copy).toBeFocused()
}

/** On top at its center: behind the dialog, or inert outside it, another element answers. */
const onTop = (tooltip: Locator) =>
  tooltip.evaluate((tip) => {
    const box = tip.getBoundingClientRect()
    return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === tip
  })

/** How many px the tooltip's gap under or over its button, or between their centers, is off. */
async function offBy(
  expected: number,
  button: Locator,
  tooltip: Locator,
  gap: 'under' | 'over' | 'center',
) {
  const at = (await button.boundingBox())!
  const tip = (await tooltip.boundingBox())!
  const gaps = {
    under: tip.y - (at.y + at.height),
    over: at.y - (tip.y + tip.height),
    center: tip.x + tip.width / 2 - (at.x + at.width / 2),
  }
  return Math.abs(gaps[gap] - expected)
}

/** Well past the 100 ms it waits before it hides: what shows after this stays. */
const pastItsHide = (page: Page) =>
  page.evaluate(() => new Promise((done) => setTimeout(done, 400)))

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

    await dialog.getByRole('button', { name: 'Actions', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Edit' }).click()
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

  // S3-C33 review: Esc in the Assignee picker, its list closed, reaches the edit form's own
  // `.prevent`, so the panel stays open and asks nothing; before, the picker's Esc fix hid it.
  test("Esc in the edit form's Assignee picker does nothing once its list is closed", async ({
    page,
  }, testInfo) => {
    await signIn(page, 'liam')
    const stamp = `assignee-${testInfo.project.name}-${Date.now()}`
    const created = await page.request.post('/api/projects/ERP/tasks', {
      headers: { Origin: new URL(page.url()).origin },
      data: { title: `Assignee ${stamp}` },
    })
    const { number } = await created.json()
    await page.goto(`/acme/projects/ERP/tasks/backlog?open=TA-${number}`)
    await page
      .getByRole('dialog', { name: `Assignee ${stamp}` })
      .getByRole('button', { name: 'Actions', exact: true })
      .click()
    await page.getByRole('menuitem', { name: 'Edit' }).click()
    const editing = page.getByRole('dialog', { name: `Editing ERP-TA-${number}` })
    const assignee = editing.getByRole('combobox', { name: 'Assignee' })
    await assignee.focus()
    await expect(assignee).toHaveAttribute('aria-expanded', 'true')
    await page.keyboard.press('Escape')
    await expect(assignee).toHaveAttribute('aria-expanded', 'false')

    await page.keyboard.press('Escape')

    await expect(editing).toBeVisible()
    await expect(page.getByRole('dialog', { name: 'Discard your changes?' })).toHaveCount(0)
    await expect(assignee).toBeFocused()
  })

  // R0e.1 to R0e.3 (TD-156, WCAG 1.4.13): ours is in the top layer with the dialog, where the
  // pointer can reach it, and the Esc that hides it isn't the dialog's.
  test("an icon button's name shows on focus in the narrow panel, and Esc hides only it", async ({
    page,
  }, testInfo) => {
    const { dialog, copy, tooltip } = await openNarrowPanel(page, testInfo)

    await tabToCopyLink(page, copy)
    await expect(copy).not.toHaveAttribute('title')
    await expect(tooltip).toHaveText('Copy link')
    await expect(tooltip).toBeVisible()
    expect(await onTop(tooltip)).toBe(true)

    await page.keyboard.press('Escape')
    await expect(tooltip).toBeHidden()
    // Two frames on, a panel that had taken the key would be gone.
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    )
    await expect(dialog).toBeVisible()
    await expect(copy).toBeFocused()

    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  })

  // T0e.1, Place (UI-TOK-5: 4px off, clear of the focus ring).
  test("an icon button's tooltip is under it, over it with no room below, and inside the window", async ({
    page,
  }, testInfo) => {
    const { dialog, copy, more, tooltip } = await openNarrowPanel(page, testInfo)

    await tabToCopyLink(page, copy)
    await expect(tooltip).toHaveText('Copy link')
    await expect.poll(() => offBy(4, copy, tooltip, 'under')).toBeLessThanOrEqual(1)
    await expect.poll(() => offBy(0, copy, tooltip, 'center')).toBeLessThanOrEqual(1)

    // The subtask's menu, at the panel's right edge. Its "Actions" fits there (S5-C0k), so the tooltip
    // is made as wide as a longer name's: centered, that one would leave the window.
    await more.hover()
    await expect(tooltip).toHaveText('Actions')
    await expect.poll(() => offBy(4, more, tooltip, 'under')).toBeLessThanOrEqual(1)
    await tooltip.evaluate((tip) => (tip.style.minWidth = '8rem'))
    const rightEdge = async () => {
      const tip = (await tooltip.boundingBox())!
      return tip.x + tip.width
    }
    await expect.poll(rightEdge).toBeLessThanOrEqual(1000)
    const [at, tip] = [(await more.boundingBox())!, (await tooltip.boundingBox())!]
    expect(at.x + at.width / 2 + tip.width / 2).toBeGreaterThan(1000)
    await tooltip.evaluate((tip) => (tip.style.minWidth = ''))

    // Off it first, and its tooltip gone: the next button's says "Actions" too, so the text alone
    // would pass on the one still showing.
    await dialog.getByRole('heading', { name: /^Tooltip / }).hover()
    await expect(tooltip).toBeHidden()

    // The window's foot just under the Actions button.
    const actions = dialog.getByRole('button', { name: 'Actions', exact: true })
    const box = (await actions.boundingBox())!
    await page.setViewportSize({ width: 1000, height: Math.ceil(box.y + box.height) + 10 })
    await actions.hover()
    await expect(tooltip).toHaveText('Actions')
    await expect.poll(() => offBy(4, actions, tooltip, 'over')).toBeLessThanOrEqual(1)
  })

  // R0e.1, R0e.2: on hover too, above the dialog, and the pointer can rest on it.
  test("an icon button's tooltip shows on hover in the narrow panel, and stays under the pointer", async ({
    page,
  }, testInfo) => {
    const { dialog, copy, tooltip } = await openNarrowPanel(page, testInfo)

    await copy.hover()
    await expect(tooltip).toHaveText('Copy link')
    expect(await onTop(tooltip)).toBe(true)

    const box = (await tooltip.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 })
    await pastItsHide(page)
    await expect(tooltip).toBeVisible()

    await dialog.getByRole('heading', { name: /^Tooltip / }).hover()
    await expect(tooltip).toBeHidden()
  })

  // T0e.1, Place. By focus, the pointer elsewhere: under the pointer, a scroll moves the button
  // away, which hides it anyway.
  test("an icon button's tooltip hides when the panel scrolls", async ({ page }, testInfo) => {
    const { dialog, copy, tooltip } = await openNarrowPanel(page, testInfo, 300)
    await dialog.getByRole('heading', { name: /^Tooltip / }).hover()

    await tabToCopyLink(page, copy)
    await expect(tooltip).toHaveText('Copy link')
    expect(await onTop(tooltip)).toBe(true)
    await pastItsHide(page)
    await expect(tooltip).toBeVisible()

    await page.mouse.wheel(0, 60)
    await expect.poll(() => dialog.evaluate((panel) => panel.scrollTop)).toBeGreaterThan(0)
    await expect(tooltip).toBeHidden()
    await expect(copy).toBeFocused()
  })

  // R0e.1, R0e.2: that scroll is the focus's own, so it isn't one that hides it.
  test('an icon button tabbed to out of view shows its tooltip as it scrolls in, and keeps it', async ({
    page,
  }, testInfo) => {
    const { dialog, beforeMore, more, tooltip } = await openNarrowPanel(page, testInfo, 300)
    // On the control before it, the panel scrolled back to its top.
    await beforeMore.focus()
    await dialog.evaluate((panel) => (panel.scrollTop = 0))
    await expect(more).not.toBeInViewport()

    await page.keyboard.press('Tab')

    await expect(more).toBeFocused()
    await expect(more).toBeInViewport({ ratio: 1 })
    await pastItsHide(page)
    await expect(tooltip).toHaveText('Actions')
    await expect(tooltip).toBeVisible()
    await expect.poll(() => offBy(4, more, tooltip, 'under')).toBeLessThanOrEqual(1)
  })

  // UI-TOK-5: the button keeps focus as its row moves down, since the other row's element moves.
  test('an icon button whose row moves keeps its tooltip off it', async ({ page }, testInfo) => {
    const { dialog, more, tooltip } = await openNarrowPanel(page, testInfo)
    const field = dialog.getByRole('textbox', { name: 'New subtask', exact: true })
    await field.fill('Load')
    await field.press('Enter')
    const ids = dialog.locator('[data-subtask] .font-mono')
    await expect(ids).toHaveText([/\.1$/, /\.2$/])

    await more.focus()
    await page.keyboard.press('Enter')
    const down = page.getByRole('menuitem', { name: 'Move down', exact: true })
    const id = (await down.getAttribute('id'))!
    await expect(async () => {
      await page.keyboard.press('ArrowDown')
      await expect(page.getByRole('menu')).toHaveAttribute('aria-activedescendant', id, {
        timeout: 200,
      })
    }).toPass()
    await page.keyboard.press('Enter')

    await expect(ids).toHaveText([/\.2$/, /\.1$/])
    await expect(more).toBeFocused()
    await expect(tooltip).toHaveText('Actions')
    await expect.poll(() => offBy(4, more, tooltip, 'under')).toBeLessThanOrEqual(1)
  })

  // UI-TOK-9: forced colors drop its background, so its edge is a line.
  test("an icon button's tooltip passes axe, and has an edge in forced colors", async ({
    page,
  }, testInfo) => {
    const { copy, tooltip } = await openNarrowPanel(page, testInfo)
    await tabToCopyLink(page, copy)
    await expect(tooltip).toHaveText('Copy link')
    await expectNoA11yViolations(page)
    await expect(tooltip).toBeVisible()

    await page.emulateMedia({ forcedColors: 'active' })
    await expect(tooltip).toHaveCSS('outline-style', 'solid')
    await expect(tooltip).not.toHaveCSS('outline-color', 'rgba(0, 0, 0, 0)')
  })

  // The checklist inside the modal panel (S3-C24, DL-439): its ⋯ menu works there (a fixed layer),
  // a move keeps focus on the moved row's menu (a moved node loses focus in a browser, not in
  // jsdom), Esc in a rename cancels it alone, and History tells the task's creation.
  test('subtasks in the modal panel: add, check off, rename, move, delete, and History', async ({
    page,
  }, testInfo) => {
    await signIn(page, 'liam')
    const stamp = `subtasks-${testInfo.project.name}-${Date.now()}`
    const origin = { Origin: new URL(page.url()).origin }
    const created = await page.request.post('/api/projects/ERP/tasks', {
      headers: origin,
      data: { title: `Checklist ${stamp}` },
    })
    const { number } = await created.json()
    await page.goto(`/acme/projects/ERP/tasks/backlog?open=TA-${number}`)
    const dialog = page.getByRole('dialog', { name: `Checklist ${stamp}` })
    await expect(dialog.getByText('No subtasks.')).toBeVisible()

    const field = dialog.getByRole('textbox', { name: 'New subtask', exact: true })
    const ids = dialog.locator('[data-subtask] .font-mono')
    for (const [at, title] of ['Map', 'Load', 'Check'].entries()) {
      await field.fill(title)
      await field.press('Enter')
      await expect(ids).toHaveCount(at + 1)
      await expect(field).toHaveValue('')
      await expect(field).toBeFocused()
    }
    await expect(ids).toHaveText([1, 2, 3].map((n) => `ERP-TA-${number}.${n}`))

    await dialog.getByRole('checkbox', { name: 'Map' }).check()
    await expect(dialog.getByText('1 of 3 done')).toBeVisible()
    await expectNoA11yViolations(page)

    // Move ERP-TA-n.1 to the bottom, from its menu, by the keyboard: its own row's node moves.
    const menu = dialog.getByRole('button', { name: `Actions for ERP-TA-${number}.1`, exact: true })
    await menu.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menuitem', { name: 'Move up (already first)' })).toBeVisible()
    await expectNoA11yViolations(page)
    await page.getByRole('menuitem', { name: 'Move to bottom' }).click()
    await expect(ids).toHaveText([2, 3, 1].map((n) => `ERP-TA-${number}.${n}`))
    await expect(menu).toBeFocused()

    // Rename, then Esc: the rename goes, the dialog stays.
    await menu.click()
    await page.getByRole('menuitem', { name: 'Rename' }).click()
    const rename = dialog.getByRole('textbox', { name: `Title of ERP-TA-${number}.1`, exact: true })
    await expect(rename).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(rename).toBeHidden()
    await expect(dialog).toBeVisible()
    await expect(menu).toBeFocused()

    // Delete ERP-TA-n.3, confirmed: focus to the row after it.
    await dialog
      .getByRole('button', { name: `Actions for ERP-TA-${number}.3`, exact: true })
      .click()
    await page.getByRole('menuitem', { name: 'Delete…' }).click()
    const confirm = page.getByRole('dialog', { name: `Delete ERP-TA-${number}.3?` })
    await confirm.getByRole('button', { name: 'Delete' }).click()
    await expect(ids).toHaveText([2, 1].map((n) => `ERP-TA-${number}.${n}`))
    await expect(menu).toBeFocused()
    await expect(dialog.getByText('1 of 2 done')).toBeVisible()

    await expect(dialog.getByRole('tab', { name: 'History' })).toBeVisible()
    await expect(dialog.getByText('created the task')).toBeVisible()
  })

  // A subtask's description (R17.1, TD-145): added in place, kept after a reload; a long one shows
  // a line until opened (S5-C0j, T0j.4).
  test('adds a description to a subtask, and it is there after a reload; a long one opens', async ({
    page,
  }, testInfo) => {
    await signIn(page, 'liam')
    const stamp = `subdesc-${testInfo.project.name}-${Date.now()}`
    const origin = { Origin: new URL(page.url()).origin }
    const created = await page.request.post('/api/projects/ERP/tasks', {
      headers: origin,
      data: { title: `Described ${stamp}` },
    })
    const { number } = await created.json()
    const long = `${'Check each vendor twice. '.repeat(20)}See [the list](https://example.com/list).`
    for (const data of [
      { title: 'Map', description: '' },
      { title: 'Load', description: long },
      { title: 'Tidy', description: '[Ana](https://example.com/ana) knows.\n\nAsk her.' },
      { title: 'Count', description: `| A |\n| - |\n${'| 1 |\n'.repeat(8)}\nThen load it.` },
      { title: 'Ask', description: '[Ben](https://example.com/ben)' },
    ]) {
      await page.request.post(`/api/projects/ERP/tasks/${number}/subtasks`, {
        headers: origin,
        data,
      })
    }
    await page.goto(`/acme/projects/ERP/tasks/backlog?open=TA-${number}`)
    const dialog = page.getByRole('dialog', { name: `Described ${stamp}` })
    const id = `ERP-TA-${number}.1`

    await dialog.getByRole('button', { name: `Actions for ${id}`, exact: true }).click()
    await page.getByRole('menuitem', { name: 'Add description', exact: true }).click()
    const editor = dialog.getByRole('textbox', { name: `Description of ${id}`, exact: true })
    await expect(editor).toBeFocused()
    await editor.fill('Use the vendor sheet.')
    await expectNoA11yViolations(page)
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(editor).toHaveCount(0)
    await expect(dialog.getByText('Use the vendor sheet.')).toBeVisible()

    await page.reload()
    await expect(dialog.getByText('Use the vendor sheet.')).toBeVisible()
    await expectNoA11yViolations(page)

    // One line of the long one, "Show more" a full target directly under it; the short one has none.
    const more = dialog.getByRole('button', { name: `Show more of ERP-TA-${number}.2` })
    const less = dialog.getByRole('button', { name: `Show less of ERP-TA-${number}.2` })
    await expect(more).toBeVisible()
    await expect(dialog.getByRole('button', { name: `Show more of ${id}` })).toHaveCount(0)
    const text = dialog.locator('[data-subtask] div:has(> .markdown)', { hasText: 'See the list.' })
    const lines = () =>
      text.evaluate((el) =>
        Math.round(
          el.clientHeight / parseFloat(getComputedStyle(el.querySelector('p')!).lineHeight),
        ),
      )
    expect(await lines()).toBe(1)
    const cut = (await text.boundingBox())!
    const button = (await more.boundingBox())!
    expect(button.height).toBeGreaterThanOrEqual(24)
    expect(Math.abs(button.y - (cut.y + cut.height))).toBeLessThanOrEqual(1)
    await more.click()
    expect(await lines()).toBeGreaterThan(1)
    await less.click()
    expect(await lines()).toBe(1)
    // Its link is past the cut: Tab reaching it opens the text, so focus is never out of sight.
    await expect(more).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(dialog.getByRole('link', { name: 'the list' })).toBeFocused()
    await expect(less).toBeVisible()
    await expect(dialog.getByRole('link', { name: 'the list' })).toBeInViewport({ ratio: 1 })

    // A short first line with more after it has the row's whole width, so "…" never eats its end.
    const described = (n: number) =>
      dialog.locator('[data-subtask]').nth(n).locator('div:has(> .markdown)')
    const width = (el: Element) => [el.clientWidth, el.parentElement!.clientWidth]
    const [own, room] = await described(2).evaluate(width)
    expect(own).toBe(room)
    // A table, whose rows aren't lines of text, is cut too.
    await expect(
      dialog.getByRole('button', { name: `Show more of ERP-TA-${number}.4` }),
    ).toBeVisible()
    expect((await described(3).boundingBox())!.height).toBeLessThanOrEqual(48)
    // A link in a text that isn't cut: its focus ring isn't clipped to the line.
    await expect(described(4)).toHaveCSS('overflow', 'hidden')
    await dialog.getByRole('link', { name: 'Ben' }).focus()
    await expect(described(4)).toHaveCSS('overflow', 'visible')
  })
})
