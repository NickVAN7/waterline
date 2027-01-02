import { expect, test, type Page, type TestInfo } from '@playwright/test'

import { expectFocusNotObscured, expectNoA11yViolations } from './support/a11y'
import { signIn } from './support/demo'
import { expectPanelHeader } from './support/panel'
import { expectOnlyTokenColors } from './support/theme'

// Each theme run works in its own project, as one of its members, so neither sees the other's
// requirements (DL-87): ERP for light (`ben`), PORTAL for dark (`finn`).
function runFor(testInfo: TestInfo) {
  return testInfo.project.name === 'dark'
    ? { user: 'finn', key: 'PORTAL', name: 'Customer Portal' }
    : { user: 'ben', key: 'ERP', name: 'ERP Rollout' }
}

async function createRequirement(
  page: Page,
  key: string,
  title: string,
  parentId?: string,
  priority = 'medium',
) {
  const response = await page.request.post(`/api/projects/${key}/requirements`, {
    headers: { Origin: new URL(page.url()).origin },
    data: { title, parent_id: parentId ?? null, priority },
  })
  expect(response.status()).toBe(201)
  return (await response.json()) as { id: string; number: number }
}

const titles = (page: Page) => page.locator('[role=treegrid] tbody tr td:first-child')

// Each column's width, and the width of the most any of its cells holds, its padding and borders
// with it: the extent of its text and badges, whatever wraps them (a wrapper may fill the cell).
function columns(page: Page) {
  return page.locator('[role=treegrid]').evaluate((tree) => {
    const held = (cell: Element) => {
      const boxes: DOMRect[] = []
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.parentElement!.closest('.sr-only') || !node.textContent!.trim()) continue
        const range = document.createRange()
        range.selectNodeContents(node)
        boxes.push(...Array.from(range.getClientRects()))
      }
      const drawn = Array.from(cell.querySelectorAll('span.border, svg'))
      boxes.push(...drawn.map((part) => part.getBoundingClientRect()))
      const style = getComputedStyle(cell)
      return (
        Math.max(...boxes.map((b) => b.right)) -
        Math.min(...boxes.map((b) => b.left)) +
        ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth']
          .map((side) => parseFloat(style[side as 'paddingLeft']))
          .reduce((sum, side) => sum + side, 0)
      )
    }
    const lines = Array.from(tree.querySelectorAll('tr'))
    return Array.from(tree.querySelectorAll('thead th')).map((header, at) => ({
      name: header.textContent!.trim(),
      width: header.getBoundingClientRect().width,
      held: Math.max(...lines.map((line) => held(line.children[at]!))),
    }))
  })
}

test('the requirements page: the tree and its moves, in our colors', async ({ page }, testInfo) => {
  const { user, key, name } = runFor(testInfo)
  await signIn(page, user)
  const billing = await createRequirement(page, key, 'Billing')
  await createRequirement(page, key, 'Invoices', billing.id)
  const shipping = await createRequirement(page, key, 'Shipping')
  const returns = await createRequirement(page, key, 'Returns')

  await page.goto(`/acme/projects/${key}`)
  await page
    .getByRole('navigation', { name: 'Project' })
    .getByRole('link', { name: 'Requirements' })
    .click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${name} requirements`)
  await expect(titles(page)).toHaveText(['Billing', 'Shipping', 'Returns'])
  await expectNoA11yViolations(page)
  await expectOnlyTokenColors(page, '.p-treetable')
  await expectFocusNotObscured(page)
  // Neither action until a requirement is selected, nor a hint for them (S5-C0i, TD-158).
  const expand = page.getByRole('button', { name: 'Expand requirement' })
  await expect(expand).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Move/ })).toHaveCount(0)
  await expect(page.getByText('Select a requirement')).toHaveCount(0)

  // The count says how many of them the closed tree shows (TD-161).
  const count = page.locator('span').getByText(/^\d+ requirements?(, \d+ shown)?$/)
  await expect(count).toHaveText('4 requirements, 3 shown')
  // With the whole page, Title takes about half and the others share the rest, not pushed to the
  // far right; the table starts 12px under the filters, the count under the table.
  const [wide, ...rest] = await columns(page)
  const total = [wide!, ...rest].reduce((sum, column) => sum + column.width, 0)
  expect(wide!.width / total).toBeLessThan(0.6)
  expect(Math.min(...rest.map((column) => column.width / total))).toBeGreaterThan(0.12)
  const table = (await page.locator('.p-treetable').boundingBox())!
  const add = (await page.getByRole('button', { name: 'Add filter' }).boundingBox())!
  expect(Math.round(table.y - add.y - add.height)).toBe(12)
  expect((await count.boundingBox())!.y).toBeGreaterThan(table.y + table.height)

  // One Tab stop for the rows, then the focused row's link, then out of the tree (DL-266).
  await page.getByRole('row', { name: /Billing/ }).focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('row', { name: /Shipping/ })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: `${key}-RQ-${shipping.number}` })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.locator('.p-treetable :focus')).toHaveCount(0)

  // A row selected, then Expand requirement: its branch opens, and every requirement shows.
  await page.getByRole('row', { name: /Billing/ }).click()
  await expand.click()
  await expect(titles(page)).toHaveText(['Billing', 'Invoices', 'Shipping', 'Returns'])
  await expect(count).toHaveText('4 requirements')
  await page.getByRole('row', { name: /Billing/ }).focus()
  await page.keyboard.press('ArrowLeft')
  await expect(titles(page)).toHaveText(['Billing', 'Shipping', 'Returns'])

  // Select a row and open the move menu from the keyboard: focus goes into the menu.
  await page.getByRole('row', { name: /Shipping/ }).click()
  const move = page.getByRole('button', { name: `Move ${key}-RQ-${shipping.number}` })
  await move.focus()
  await page.keyboard.press('Enter')
  const menu = page.getByRole('menu')
  await expect(menu).toBeFocused()
  await expectNoA11yViolations(page)
  await expectOnlyTokenColors(page, '.p-treetable')
  await expectOnlyTokenColors(page, '.p-menu')
  await menu.getByRole('menuitem', { name: 'Move to bottom' }).click()
  await expect(titles(page)).toHaveText(['Billing', 'Returns', 'Shipping'])
  await expect(page.getByRole('row', { name: /Shipping/ })).toBeFocused()

  // Move to…: Returns under Billing, which opens to show it.
  await page.getByRole('row', { name: /Returns/ }).click()
  await page.getByRole('button', { name: `Move ${key}-RQ-${returns.number}` }).click()
  await page.getByRole('menuitem', { name: 'Move to…' }).click()
  const dialog = page.getByRole('dialog', { name: `Move ${key}-RQ-${returns.number} to…` })
  await expect(dialog.getByRole('combobox', { name: 'New parent' })).toBeFocused()
  await expectNoA11yViolations(page)
  await dialog
    .getByRole('combobox', { name: 'New parent' })
    .selectOption({ label: `${key}-RQ-${billing.number} Billing` })
  await dialog.getByRole('button', { name: 'Move' }).click()
  await expect(dialog).toBeHidden()
  await expect(titles(page)).toHaveText(['Billing', 'Invoices', 'Returns', 'Shipping'])
  await expect(page.getByRole('row', { name: /Returns/ })).toHaveAttribute('aria-level', '2')
  await expect(page.getByRole('row', { name: /Returns/ })).toBeFocused()
  await expectOnlyTokenColors(page, '.p-treetable')

  // At 1440 px beside the panel, Title takes the spare width (S5-C0i, TD-159): the other columns
  // are as wide as what they hold. Shipping is shown as awaiting approval, a long status.
  await page.route(`**/api/projects/${key}/requirements`, async (route) => {
    const response = await route.fetch()
    const tree = (await response.json()) as {
      items: { number: number; awaiting_approval: boolean }[]
    }
    tree.items.find((item) => item.number === shipping.number)!.awaiting_approval = true
    await route.fulfill({ response, json: tree })
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`/acme/projects/${key}/requirements?open=RQ-${returns.number}`)
  await expect(
    page
      .getByRole('complementary', { name: `Requirement ${key}-RQ-${returns.number}` })
      .getByRole('heading', { name: 'Returns' }),
  ).toBeVisible()
  const open = page.getByRole('row', { name: /Returns/ }).getByText('Open', { exact: true })
  const awaiting = page.getByRole('row', { name: /Shipping/ }).getByText('Awaiting approval')
  await expect(awaiting).toBeVisible()
  const [title, ...others] = await columns(page)
  const [id, status, tasks] = others
  expect([title, id, status, tasks].map((column) => column!.name)).toEqual([
    'Title',
    'ID',
    'Status',
    'Tasks',
  ])
  // Wider than ID and Tasks; a long status may be wider still, its badge staying whole (UI-SHL-11).
  expect(title!.width).toBeGreaterThan(Math.max(id!.width, tasks!.width))
  // All of it fits: the tree doesn't scroll sideways.
  expect(
    await page
      .getByRole('region', { name: 'Requirements', exact: true })
      .evaluate((region) => region.scrollWidth - region.clientWidth),
  ).toBeLessThanOrEqual(0)
  expect(Math.max(...others.map((column) => column.width - column.held))).toBeLessThanOrEqual(1)
  // "Open" goes under the ID, and "Awaiting approval" under the status.
  const idBox = (await page
    .getByRole('link', { name: `${key}-RQ-${returns.number}` })
    .first()
    .boundingBox())!
  expect((await open.boundingBox())!.y).toBeGreaterThanOrEqual(idBox.y + idBox.height - 1)
  const draft = (await page
    .getByRole('row', { name: /Shipping/ })
    .getByText('Draft', { exact: true })
    .boundingBox())!
  expect((await awaiting.boundingBox())!.y).toBeGreaterThanOrEqual(draft.y + draft.height - 1)
  await expectNoA11yViolations(page)
})

// Expand requirement at the ranked view's cap (DL-159, DL-271, DL-272): one top-level requirement
// with 20 children, each with 9 children of 10 children each, less the last leaf, 2,000 in all,
// served to the page as the API would. Opening it shows its 20, then 180 more, then 10 under each
// of the next 30 branches: 500 rows under it, where it stops.
// `children` under one root, each with 9 children of 10 leaves: 20 makes the 2,000 cap.
function treeAtCap(children = 20) {
  const items: object[] = []
  const id = (n: number) => `0190f0a0-0000-7000-8000-${String(n).padStart(12, '0')}`
  let number = 0
  const add = (parent: string | null) => {
    number += 1
    items.push({
      id: id(number),
      number,
      parent_id: parent,
      title: `Requirement ${number}`,
      status: 'draft',
      priority: 'medium',
      restriction_level: null,
      restriction_categories: [],
      current_revision_id: null,
      approved_revision_id: null,
    })
    return id(number)
  }
  const root = add(null)
  for (let child = 0; child < children; child++) {
    const a = add(root)
    for (let grandchild = 0; grandchild < 9; grandchild++) {
      const b = add(a)
      for (let leaf = 0; leaf < 10; leaf++) add(b)
    }
  }
  if (children === 20) items.pop()
  return { items, truncated: false }
}

test('the tree filtered: a flat list of the matches with their paths, and the CSV holds the matches only (DL-351, DL-442)', async ({
  page,
}, testInfo) => {
  const { user, key } = runFor(testInfo)
  await signIn(page, user)
  const stamp = `filter-${Date.now()}`
  const parent = await createRequirement(page, key, `Ledger ${stamp}`, undefined, 'low')
  const middle = await createRequirement(page, key, `Accounts ${stamp}`, parent.id, 'low')
  const closing = await createRequirement(page, key, `Closing ${stamp}`, middle.id, 'critical')
  await page.goto(`/acme/projects/${key}/requirements`)
  await expect(page.getByRole('row', { name: new RegExp(`Ledger ${stamp}`) })).toBeVisible()

  // Add filter → Priority → Critical, by mouse (traps.md).
  await page.getByRole('button', { name: 'Add filter' }).click()
  await page.getByRole('menuitem', { name: 'Priority' }).click()
  const popover = page.getByRole('dialog', { name: 'Priority filter' })
  await popover.getByRole('checkbox', { name: 'Critical' }).click()
  // The choice closes the popover (S5-C0i).
  await expect(page.getByRole('button', { name: 'Priority: Critical' })).toBeFocused()
  await expect(popover).toBeHidden()

  // Two levels down, the match alone, its parent path under its title; its ancestors no rows.
  await expect(
    page.getByRole('row', {
      name: new RegExp(
        `^Closing ${stamp} Under ${key}-RQ-\\d+ Ledger ${stamp} ?, then ${key}-RQ-\\d+ Accounts ${stamp} `,
      ),
    }),
  ).toBeVisible()
  await expect(page.getByRole('row', { name: new RegExp(`^Ledger ${stamp}`) })).toHaveCount(0)
  await expect(page.getByRole('row', { name: new RegExp(`^Accounts ${stamp}`) })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Move/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Expand requirement' })).toHaveCount(0)
  await expect(page.getByText('Moving is off while the tree is filtered')).toBeVisible()
  await expectNoA11yViolations(page)

  // The export holds the match, not its context ancestors.
  const href = await page.getByRole('link', { name: 'Export CSV' }).getAttribute('href')
  expect(href).toContain('priority=critical')
  const file = await page.request.get(href!)
  expect(file.status()).toBe(200)
  const text = await file.text()
  expect(text).toContain(`Closing ${stamp}`)
  expect(text).not.toContain(`Ledger ${stamp}`)

  // Its ID opens it in the panel over the filtered list: the address keeps the filter (DL-443).
  await page.getByRole('link', { name: `${key}-RQ-${closing.number}` }).click()
  const panel = page.getByRole('complementary', { name: `Requirement ${key}-RQ-${closing.number}` })
  await expect(panel).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`priority=critical.*open=RQ-${closing.number}`))
  await expect(page.getByRole('row', { name: new RegExp(`^Ledger ${stamp}`) })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Priority: Critical' })).toBeVisible()
  await panel.getByRole('button', { name: 'Close' }).click()
  await expect(panel).toHaveCount(0)

  // Selected, then Clear: the whole tree, open down to the match, which keeps its selection and
  // takes focus, and Move back (DL-443).
  await page
    .getByRole('row', { name: new RegExp(`^Closing ${stamp}`) })
    .getByText(`Closing ${stamp}`)
    .click()
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  const match = page.getByRole('row', { name: new RegExp(`^Closing ${stamp}`) })
  await expect(page.getByRole('row', { name: new RegExp(`^Ledger ${stamp}`) })).toBeVisible()
  await expect(page.getByRole('row', { name: new RegExp(`^Accounts ${stamp}`) })).toBeVisible()
  await expect(match).toHaveAttribute('aria-selected', 'true')
  await expect(match).toBeFocused()
  await expect(page.getByRole('button', { name: /^Move/ })).toBeVisible()
  await expectNoA11yViolations(page)

  // Tasks → None: the requirements with no task, as matches (DL-443); these three have none.
  await page.getByRole('button', { name: 'Add filter' }).click()
  await page.getByRole('menuitem', { name: 'Tasks' }).click()
  await page
    .getByRole('dialog', { name: 'Tasks filter' })
    .getByRole('checkbox', { name: 'None' })
    .click()
  await expect(page.getByRole('button', { name: 'Tasks: None' })).toBeFocused()
  await expect(page.getByRole('dialog', { name: 'Tasks filter' })).toBeHidden()
  await expect(page).toHaveURL(/tasks__is_null=true/)
  await expect(page.getByRole('row', { name: new RegExp(`^Ledger ${stamp}`) })).toBeVisible()
  await expect(page.getByText('Moving is off while the tree is filtered')).toBeVisible()
})

// TD-128: the stopped state in the gate, since the timing test below runs outside it (DL-403):
// 600 rows under one, so Expand requirement stops at 500, its note shown, axe on it.
test('Expand requirement stops past 500 rows and says so, in both themes', async ({
  page,
}, testInfo) => {
  const { user, key } = runFor(testInfo)
  await signIn(page, user)
  await page.route(`**/api/projects/${key}/requirements`, (route) =>
    route.fulfill({ json: treeAtCap(6) }),
  )
  await page.goto(`/acme/projects/${key}/requirements`)
  await expect(titles(page)).toHaveCount(1)
  await titles(page).first().click()

  const expand = page.getByRole('button', { name: 'Expand requirement' })
  await expand.click()
  await expect(
    page.getByText(
      `Deeper rows under ${key}-RQ-1 stay closed: open them with their arrows or the Right arrow key.`,
    ),
  ).toBeVisible()
  await expect(titles(page)).toHaveCount(501)
  await expect(expand).toBeFocused()
  await expectNoA11yViolations(page)
})

// Tagged @timing: outside `wl e2e` and the gate, in CI's own `timing` job (DL-403).
test('Expand requirement stops at 500 rows without freezing the page @timing', async ({
  page,
}, testInfo) => {
  const { user, key } = runFor(testInfo)
  await signIn(page, user)
  await page.route(`**/api/projects/${key}/requirements`, (route) =>
    route.fulfill({ json: treeAtCap() }),
  )
  await page.addInitScript(() => {
    const longest = { ms: 0 }
    ;(window as unknown as { longest: typeof longest }).longest = longest
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) longest.ms = Math.max(longest.ms, entry.duration)
    }).observe({ type: 'longtask', buffered: true })
  })
  await page.goto(`/acme/projects/${key}/requirements`)
  await expect(titles(page)).toHaveCount(1)
  await titles(page).first().click()
  await page.evaluate(() => ((window as unknown as { longest: { ms: number } }).longest.ms = 0))

  const started = Date.now()
  await page.getByRole('button', { name: 'Expand requirement' }).click()
  await expect(
    page.getByText(
      `Deeper rows under ${key}-RQ-1 stay closed: open them with their arrows or the Right arrow key.`,
    ),
  ).toBeVisible({ timeout: 30_000 })
  const elapsed = Date.now() - started
  await expect(titles(page)).toHaveCount(501)
  const longest = await page.evaluate(
    () => (window as unknown as { longest: { ms: number } }).longest.ms,
  )

  testInfo.annotations.push({
    type: 'measure',
    description: `Expand requirement at 2,000 rows: ${elapsed} ms to the note, longest task ${Math.round(longest)} ms`,
  })
  console.log(
    `[${testInfo.project.name}] Expand requirement at 2,000: ${elapsed} ms, longest task ${Math.round(longest)} ms`,
  )
  // 1 s on the workstation; CI's shared runner is about 2.5 times slower (DL-254).
  expect(longest).toBeLessThan(process.env.CI ? 3000 : 1000)
  // The stopped state, its note showing (ui-reviewer, S2-C18c).
  await expectNoA11yViolations(page)
})

// S2-C17a and TD-88: the create dialog, the first page showing the markdown editor and its
// Preview, checked in a browser in both themes; then its full page, the new requirement's page,
// and editing it (S2-C18a).
test('creating a requirement: the editor and its Preview, its full page, then editing it', async ({
  page,
}, testInfo) => {
  const { user, key } = runFor(testInfo)
  await signIn(page, user)
  await page.goto(`/acme/projects/${key}/requirements`)

  await page.getByRole('button', { name: 'New requirement' }).click()
  const dialog = page.getByRole('dialog', { name: 'Create a requirement' })
  await expect(dialog.getByRole('textbox', { name: 'Title', exact: true })).toBeFocused()
  await expectNoA11yViolations(page)
  await expectOnlyTokenColors(page, 'dialog[open] .p-tabs')

  await dialog.getByRole('textbox', { name: 'Title', exact: true }).fill('Refunds')
  await dialog
    .getByRole('textbox', { name: 'Description', exact: true })
    .fill(
      [
        '## Context',
        '',
        'See [the refund policy](https://example.com/policy), and',
        'https://example.com/a/very/long/address/that/keeps/going/without/a/single/break/anywhere',
        '',
        '## Acceptance Criteria',
        '',
        '1. A refund reverses the payment.',
        '',
        '- [ ] Drafted',
        '- [x] Reviewed',
        '',
        '| Case | Amount | Result |',
        '|---|---|---|',
        '| Full | 100 | Refunded |',
      ].join('\n'),
    )
  await dialog.getByRole('tab', { name: 'Preview' }).click()
  const preview = dialog.getByRole('tabpanel')
  await expect(preview.getByRole('link', { name: 'the refund policy' })).toBeVisible()
  await expect(preview.getByRole('img', { name: 'Done', exact: true })).toBeVisible()
  // Contrast, link-in-text-block, and the rest, on the rendered markdown.
  await expectNoA11yViolations(page)
  await expectOnlyTokenColors(page, 'dialog[open] .markdown')

  // Forced colors: the selected tab keeps its bar, in the system's Highlight color (UI-TOK-9).
  // Forced colors turn any other background into an opaque Canvas, so "not transparent" proves
  // nothing: compare with Highlight itself.
  await page.emulateMedia({ forcedColors: 'active' })
  const bar = await dialog.locator('.p-tablist-active-bar').evaluate((el) => {
    const probe = document.createElement('div')
    probe.style.background = 'Highlight'
    document.body.append(probe)
    const highlight = getComputedStyle(probe).backgroundColor
    probe.remove()
    return {
      background: getComputedStyle(el).backgroundColor,
      highlight,
      height: el.getBoundingClientRect().height,
    }
  })
  expect(bar.background).toBe(bar.highlight)
  expect(bar.height).toBeGreaterThanOrEqual(3)
  await page.emulateMedia({ forcedColors: 'none' })

  // At 320 px the long address and the table wrap: no sideways scroll (WCAG 1.4.10). A modal
  // dialog scrolls itself, never the page, so the dialog and its panel are what's measured.
  const size = page.viewportSize()!
  await page.setViewportSize({ width: 320, height: size.height })
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
  expect(await preview.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
  await page.setViewportSize(size)

  // Expanded into a full page, what was typed comes along (UI-SHL-12).
  await dialog.getByRole('button', { name: 'Open as a full page' }).click()
  await expect(page).toHaveURL(new RegExp(`/acme/projects/${key}/requirements/new$`))
  await expect(page.getByRole('heading', { level: 1, name: 'Create a requirement' })).toBeFocused()
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('Refunds')
  await expectNoA11yViolations(page)

  // Created, it lands on the new requirement's page (DL-250).
  await page.getByRole('button', { name: 'Create requirement' }).click()
  const heading = page.getByRole('heading', { level: 1, name: 'Refunds' })
  await expect(heading).toBeFocused()
  await expect(page).toHaveURL(new RegExp(`/acme/projects/${key}/requirements/\\d+$`))

  // Its trail, above the h1: the org, the project, Requirements, then itself (DL-327).
  const trail = page.getByRole('navigation', { name: 'Breadcrumb' })
  await expect(trail.getByRole('link')).toHaveText([/Acme/, /./, 'Requirements'])
  await expect(trail.locator('[aria-current=page]')).toHaveText(new RegExp(`^${key}-RQ-\\d+$`))
  await expect(trail.getByRole('button', { name: /more level/ })).toBeHidden()
  // Under 40rem the middle crumbs fold into "…"; its menu opens from the keyboard with focus in
  // it, and Esc brings focus back.
  await page.setViewportSize({ width: 320, height: size.height })
  const fold = trail.getByRole('button', { name: 'Show 2 more levels' })
  await expect(fold).toBeVisible()
  await expect(trail.getByRole('link', { name: 'Requirements' })).toBeHidden()
  await fold.focus()
  await page.keyboard.press('Enter')
  const folded = page.getByRole('menu', { name: 'Show 2 more levels' })
  await expect(folded).toBeFocused()
  await expect(folded.getByRole('menuitem')).toHaveText([/./, 'Requirements'])
  await expectNoA11yViolations(page)
  await page.keyboard.press('Escape')
  await expect(folded).toBeHidden()
  await expect(fold).toBeFocused()
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0)
  await page.setViewportSize(size)

  // Edited in place, with a change note (DL-263).
  await page.getByRole('button', { name: 'Actions', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
  const title = page.getByRole('textbox', { name: 'Title', exact: true })
  await expect(title).toBeFocused()
  await expectNoA11yViolations(page)
  await title.fill('Refunds and returns')
  await page.getByRole('textbox', { name: 'Change note' }).fill('Returns too')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Refunds and returns' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Actions', exact: true })).toBeFocused()

  // Revisions: the edit is revision 2, compared with revision 1 by default once opened, the title its own
  // field, word by word (DL-145, DL-267).
  await page.getByRole('tab', { name: 'Revisions' }).click()
  const revisions = page.getByRole('tabpanel', { name: 'Revisions' })
  await expect(revisions.getByRole('listitem').first()).toContainText('Revision 2 by')
  await expect(revisions.getByRole('listitem').first()).toContainText('Returns too')
  await expect(revisions.getByRole('listitem').last()).toContainText('No change note.')
  await revisions.getByRole('button', { name: 'Compare revisions' }).click()
  await expect(revisions.getByRole('combobox', { name: 'From' })).toHaveValue('1')
  await expect(revisions.getByRole('combobox', { name: 'To' })).toHaveValue('2')
  await expect(revisions.locator('ins').first()).toHaveText('Added: and returns')
  await expect(revisions.getByText("The description didn't change.")).toBeVisible()
  await expectOnlyTokenColors(page, '[role=tabpanel]')
  await expectNoA11yViolations(page)
  // At 320 px the compare reflows: no sideways scroll (WCAG 1.4.10, UI-MD-3); the tabs wrap inside
  // the page (their list clips, so the page's width doesn't tell).
  await page.setViewportSize({ width: 320, height: size.height })
  expect(
    await page
      .getByRole('tablist', { name: 'About this requirement' })
      .getByRole('tab')
      .evaluateAll((tabs) => tabs.map((t) => t.getBoundingClientRect().right <= innerWidth)),
  ).toEqual([true, true, true])
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0)
  await page.setViewportSize(size)
})

// S2-C18: a stored XSS payload that doesn't run (DL-245, UI-MD-1): markdown-it with raw HTML off,
// then DOMPurify, then the CSP. A requirement titled `title` whose description holds it.
async function createWithPayload(page: Page, key: string, title: string) {
  const payload = [
    '## Acceptance Criteria',
    '',
    '<script>window.__xss = "script"</script>',
    '<img src=x onerror="window.__xss = \'img\'">',
    '<svg onload="window.__xss = \'svg\'"></svg>',
    "[click](javascript:window.__xss='link')",
    "![x](javascript:window.__xss='image')",
    '1. Works',
  ].join('\n')
  const created = await createRequirement(page, key, title)
  const patched = await page.request.patch(`/api/projects/${key}/requirements/${created.number}`, {
    headers: { Origin: new URL(page.url()).origin },
    data: { version: 1, description_md: payload },
  })
  expect(patched.status()).toBe(200)
  return created
}

test("a requirement's side panel: a stored payload doesn't run, and its status changes", async ({
  page,
}, testInfo) => {
  const { user, key } = runFor(testInfo)
  await signIn(page, user)
  const created = await createWithPayload(page, key, 'Stored payload')
  const other = await createRequirement(page, key, 'Another requirement')

  await page.goto(`/acme/projects/${key}/requirements`)
  const listUrl = page.url()
  const idLink = page.getByRole('link', { name: `${key}-RQ-${created.number}` })
  const otherLink = page.getByRole('link', { name: `${key}-RQ-${other.number}` })

  // At 1280px the ID opens the split pane beside the list (UI-SHL-11, DL-321): its own URL, a
  // named region, focus on its title, the list still usable.
  await idLink.focus()
  await page.keyboard.press('Enter')
  const panel = page.getByRole('complementary', { name: `Requirement ${key}-RQ-${created.number}` })
  await expect(panel).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page).toHaveURL(`${listUrl}?open=RQ-${created.number}`)
  await expect(panel.getByRole('heading', { name: 'Stored payload' })).toBeFocused()
  await expect(panel.locator('.markdown')).toContainText('Works')
  // On a wide screen, the split pane is the layout's right column: from under the header to the
  // window's foot, at its right edge; the page, its header and New requirement included, narrows
  // beside it (UI-SHL-7, DL-356).
  await page.setViewportSize({ width: 1920, height: 720 })
  const placed = await panel.evaluate((el) => {
    const box = el.getBoundingClientRect()
    const main = document.getElementById('main')!.getBoundingClientRect()
    const header = document.querySelector('header')!.getBoundingClientRect()
    return {
      top: box.top - header.bottom,
      bottom: document.documentElement.clientHeight - box.bottom,
      right: document.documentElement.clientWidth - box.right,
      mainEnd: box.left - main.right,
    }
  })
  expect(placed).toEqual({ top: 0, bottom: 0, right: 0, mainEnd: 0 })
  // The pane scrolls its own content: nothing in it, a visually hidden note included, makes the
  // page taller than the window and scroll into blank space below the layout (S3-C0n trial).
  const fits = await page.evaluate(() => ({
    height: document.documentElement.scrollHeight,
    window: window.innerHeight,
  }))
  expect(fits.height).toBe(fits.window)
  const create = (await page.getByRole('button', { name: 'New requirement' }).boundingBox())!
  const panelBox = (await panel.boundingBox())!
  expect(create.x + create.width).toBeLessThan(panelBox.x)
  // Forced colors: the panel's edge, the separator's line, stays drawn, as a border in the
  // system's CanvasText: a background line would turn into Canvas and vanish (UI-TOK-6).
  await page.emulateMedia({ forcedColors: 'active' })
  const edge = await page
    .getByRole('separator', { name: 'Resize the panel' })
    .locator('span')
    .evaluate((el) => {
      const probe = document.createElement('div')
      probe.style.color = 'CanvasText'
      document.body.append(probe)
      const canvasText = getComputedStyle(probe).color
      probe.remove()
      const style = getComputedStyle(el)
      return {
        color: style.borderLeftColor,
        canvasText,
        width: parseFloat(style.borderLeftWidth),
        height: el.getBoundingClientRect().height,
      }
    })
  expect(edge.color).toBe(edge.canvasText)
  expect(edge.width).toBeGreaterThanOrEqual(1)
  expect(edge.height).toBeGreaterThan(panelBox.height / 2)
  await page.emulateMedia({ forcedColors: 'none' })
  // At 80rem, the narrowest window the pane is beside the page in (DL-383), the page has the least
  // room: the trail wraps, nothing cut off inside its nav (UI-SHL-14). The nav is measured, not
  // the document: PrimeVue scrolls it on its own. The list keeps 30rem beside the pane's default
  // width (DL-385).
  await page.setViewportSize({ width: 1280, height: 720 })
  const listTrail = page.getByRole('navigation', { name: 'Breadcrumb' })
  await expect(listTrail.locator('[aria-current=page]')).toBeInViewport()
  expect(await listTrail.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
  expect(
    await page.evaluate(() => {
      const main = document.getElementById('main')!
      const style = getComputedStyle(main)
      return main.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
    }),
  ).toBeGreaterThanOrEqual(480)
  expect(await page.evaluate(() => (window as unknown as { __xss?: string }).__xss)).toBeUndefined()
  // Its row is marked by more than color (DL-324).
  const openRow = page.getByRole('row', { name: /Stored payload/ })
  await expect(openRow).toContainText('Open')
  // Beside the pane a badge stays whole, never broken over lines, and a tree wider than its room
  // scrolls in a named region the keyboard reaches (S3-C0n trial).
  expect(
    await openRow
      .getByText('Draft', { exact: true })
      .evaluate((el) => getComputedStyle(el).whiteSpace),
  ).toBe('nowrap')
  // Only the tree's: any other badge wraps, or a long one ("No restriction level · Export-controlled")
  // would push a 320px page sideways.
  expect(
    await panel
      .getByText('Status: Draft', { exact: true })
      .evaluate((el) => getComputedStyle(el).whiteSpace),
  ).toBe('normal')
  await expect(page.getByRole('region', { name: 'Requirements' })).toHaveAttribute('tabindex', '0')
  // The panel's tabs and the tree sit on the pane and the page, not raised above them: no fill
  // of their own (S3-C0n trial). PrimeVue paints a tab list's fill and a tab panel's on the
  // element around each.
  const fills = await Promise.all(
    [
      panel.getByRole('tablist').locator('..'),
      panel.getByRole('tabpanel').locator('..'),
      page.getByRole('columnheader', { name: 'Title' }),
    ].map((part) => part.evaluate((el) => getComputedStyle(el).backgroundColor)),
  )
  expect(fills).toEqual(['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)'])
  await expectNoA11yViolations(page)
  await expectOnlyTokenColors(page, 'aside')

  // A change in the panel, from the keyboard; the row beside it follows.
  const change = panel.getByRole('button', {
    name: `Change status of ${key}-RQ-${created.number}`,
    exact: true,
  })
  await change.focus()
  await page.keyboard.press('Enter')
  await expect(panel.getByRole('menu')).toBeFocused()
  // Under its button, not where PrimeVue's document coordinates would put it.
  const button = (await change.boundingBox())!
  const opened = (await panel.getByRole('menu').boundingBox())!
  expect(Math.abs(opened.y - (button.y + button.height))).toBeLessThan(12)
  expect(Math.abs(opened.x - button.x)).toBeLessThan(12)
  await expectNoA11yViolations(page)
  // The current status is listed, unavailable but in the text color, and so is the note under
  // the list: both in tokens (DL-395).
  const currentItem = panel.getByRole('menuitem', { name: /\(current\)$/ })
  await expect(currentItem).toHaveAttribute('aria-disabled', 'true')
  await expect(panel.getByText('Approved is set by an approval.')).toBeVisible()
  await expectOnlyTokenColors(page, '.p-menu')
  // In the text color, not the disabled tokens (a token too, so the check above can't tell),
  // read where a blocked item's color goes: PrimeVue's item content, over the item's own.
  const content = '.p-menu-item-content'
  const otherItem = panel.getByRole('menuitem', { name: 'Deferred' }).locator(content)
  const textColor = await otherItem.evaluate((el) => getComputedStyle(el).color)
  await expect(currentItem.locator(content)).toHaveCSS('color', textColor)
  // Esc closes the menu alone, not the panel around it.
  await page.keyboard.press('Escape')
  await expect(panel.getByRole('menu')).toBeHidden()
  await expect(panel).toBeVisible()
  await expect(change).toBeFocused()
  await page.keyboard.press('Enter')
  await panel.getByRole('menu').getByRole('menuitem', { name: 'Deferred' }).click()
  await expect(panel.getByRole('menu')).toHaveCount(0)
  // The badge, not the live region announcing the same words for a moment.
  await expect(panel.locator('span', { hasText: 'Status: Deferred' })).toBeVisible()
  await expect(change).toBeFocused()
  await expect(openRow).toContainText('Deferred')
  // History, open below the description, shows the change, read back from the server (DL-147).
  await expect(
    panel.getByRole('tabpanel', { name: 'History' }).getByRole('listitem').first(),
  ).toContainText('changed the status from Draft to Deferred')
  // Checked once History has rendered, not on its skeleton (ui-reviewer, S2-C19).
  await expectNoA11yViolations(page)
  await expectOnlyTokenColors(page, 'aside')

  // Actions from the keyboard (DL-325): its menu under its button, in our colors.
  const more = panel.getByRole('button', { name: 'Actions', exact: true })
  await more.focus()
  await page.keyboard.press('Enter')
  const moreMenu = page.getByRole('menu', { name: 'Actions' })
  await expect(moreMenu).toBeFocused()
  const moreBox = (await more.boundingBox())!
  const moreOpened = (await moreMenu.boundingBox())!
  expect(Math.abs(moreOpened.y - (moreBox.y + moreBox.height))).toBeLessThan(12)
  await expectNoA11yViolations(page)
  await expectOnlyTokenColors(page, '[role=menu]')
  // The statuses have their own button (DL-489).
  await expect(moreMenu.getByRole('menuitem', { name: /\(current\)$/ })).toHaveCount(0)
  // Esc in a dialog opened from the panel closes that dialog alone (UI-SHL-11), focus back on Actions.
  await moreMenu.getByRole('menuitem', { name: 'Change restriction…' }).click()
  const restriction = page.getByRole('dialog', {
    name: `Restriction of ${key}-RQ-${created.number}`,
  })
  await expect(restriction).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(restriction).toBeHidden()
  await expect(panel).toBeVisible()
  await expect(page).toHaveURL(`${listUrl}?open=RQ-${created.number}`)
  await expect(more).toBeFocused()

  // Esc in the edit form keeps the panel and what was typed.
  await panel.getByRole('button', { name: 'Actions', exact: true }).click()
  await panel.getByRole('menuitem', { name: 'Edit' }).click()
  const title = panel.getByRole('textbox', { name: 'Title', exact: true })
  await title.fill('Stored payload, edited')
  await page.keyboard.press('Escape')
  await expect(panel).toBeVisible()
  await expect(title).toHaveValue('Stored payload, edited')
  // Another ID with unsaved edits asks first (DL-323), on Keep editing, which keeps them.
  await otherLink.click()
  const discard = page.getByRole('dialog', { name: 'Discard your changes?' })
  await expect(discard).toContainText(
    `Your edits to ${key}-RQ-${created.number} aren't saved. Opening ${key}-RQ-${other.number} discards them.`,
  )
  await expect(discard.getByRole('button', { name: 'Keep editing' })).toBeFocused()
  await expectNoA11yViolations(page)
  await page.keyboard.press('Enter')
  await expect(discard).toBeHidden()
  await expect(title).toHaveValue('Stored payload, edited')
  await expect(page).toHaveURL(`${listUrl}?open=RQ-${created.number}`)
  // Discard changes swaps to the other, focus on its title.
  await otherLink.click()
  await discard.getByRole('button', { name: 'Discard changes' }).click()
  const swapped = page.getByRole('complementary', { name: `Requirement ${key}-RQ-${other.number}` })
  await expect(swapped.getByRole('heading', { name: 'Another requirement' })).toBeFocused()
  await expect(page).toHaveURL(`${listUrl}?open=RQ-${other.number}`)
  await expect(page.getByRole('row', { name: /Another requirement/ })).toContainText('Open')
  await expect(openRow).not.toContainText('Open')

  // The separator resizes it from the keyboard (DL-322), and the width is kept. At 1280 it opened
  // at 512, not 560, so the list keeps 30rem (DL-385).
  const separator = page.getByRole('separator', { name: 'Resize the panel' })
  await separator.focus()
  await page.keyboard.press('ArrowLeft')
  await expect(separator).toHaveAttribute('aria-valuenow', '528')
  await expectFocusNotObscured(page)

  // Esc closes it as Back would: focus back on the ID that opened it, no history entry left.
  await swapped.getByRole('heading', { name: 'Another requirement' }).focus()
  await page.keyboard.press('Escape')
  await expect(swapped).toBeHidden()
  await expect(page).toHaveURL(listUrl)
  await expect(otherLink).toBeFocused()
  // The split pane is a sticky layer (UI-SHL-3): a row's focus beside it isn't covered.
  await expectFocusNotObscured(page)

  // Narrowing the window with an edit open keeps the edit and the focus in it (UI-SHL-11).
  await idLink.click()
  await panel.getByRole('button', { name: 'Actions', exact: true }).click()
  await panel.getByRole('menuitem', { name: 'Edit' }).click()
  await title.fill('Typed before narrowing')
  await title.focus()
  await page.setViewportSize({ width: 900, height: 900 })
  // Below 80rem it's a modal overlay: a dialog over an inert page, with no separator. While
  // editing, its title (and so its name) reads "Editing <ID>" (F17).
  const editingOverlay = page.getByRole('dialog', { name: `Editing ${key}-RQ-${created.number}` })
  await expect(editingOverlay).toBeVisible()
  const overlayTitle = editingOverlay.getByRole('textbox', { name: 'Title', exact: true })
  await expect(overlayTitle).toBeFocused()
  await expect(overlayTitle).toHaveValue('Typed before narrowing')
  await editingOverlay.getByRole('button', { name: 'Cancel' }).click()
  const overlay = page.getByRole('dialog', { name: 'Stored payload' })
  await overlay.getByRole('heading', { name: 'Stored payload' }).focus()
  await expect(page.getByRole('separator')).toBeHidden()
  await expectNoA11yViolations(page)
  await expectOnlyTokenColors(page, 'dialog[open]')
  await page.keyboard.press('Escape')
  await expect(overlay).toBeHidden()
  await expect(idLink).toBeFocused()
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goBack()
  await expect(page).not.toHaveURL(listUrl)
  await page.goForward()

  // Browser Back closes it too.
  await idLink.click()
  await expect(panel).toBeVisible()
  await page.goBack()
  await expect(panel).toBeHidden()
  await expect(page).toHaveURL(listUrl)
})

test("a requirement's page: a stored payload doesn't run, and its status changes", async ({
  page,
}, testInfo) => {
  const { user, key } = runFor(testInfo)
  await signIn(page, user)
  const created = await createWithPayload(page, key, 'Payload on its page')
  await page.goto(`/acme/projects/${key}/requirements`)
  await page.getByRole('link', { name: `${key}-RQ-${created.number}` }).click()
  const panel = page.getByRole('complementary', { name: `Requirement ${key}-RQ-${created.number}` })
  // Shift+Tab from the focused title reaches Close, the icon buttons being above it (DL-469);
  // Open full page goes to the requirement's page.
  await expect(panel.getByRole('heading', { name: 'Payload on its page' })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(panel.getByRole('button', { name: 'Close' })).toBeFocused()
  await panel.getByRole('link', { name: 'Open full page' }).click()

  await expect(page).toHaveURL(new RegExp(`/requirements/${created.number}$`))
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Payload on its page')
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  const description = page.locator('.markdown')
  await expect(description).toContainText('Works')
  // The payloads show as text, or not at all; none runs.
  await expect(description.locator('script, img, svg')).toHaveCount(0)
  await expect(description.getByRole('link', { name: 'click' })).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { __xss?: string }).__xss)).toBeUndefined()
  await expectNoA11yViolations(page)
  await expectFocusNotObscured(page)

  // Forced colors draw a transparent border, so a bar on every bottom tab would show: only the
  // current one has it (UI-TOK-9, TD-112).
  await page.emulateMedia({ forcedColors: 'active' })
  const tabBars = await page
    .getByRole('tablist', { name: 'About this requirement' })
    .getByRole('tab')
    .evaluateAll((tabs) =>
      tabs.map((t) => [t.textContent?.trim(), getComputedStyle(t).borderBottomWidth]),
    )
  expect(tabBars).toEqual([
    ['History', '3px'],
    ['Revisions', '0px'],
    ['Tasks', '0px'],
  ])
  await page.emulateMedia({ forcedColors: 'none' })

  // The status menu from the keyboard: focus goes into the menu, then back to its button.
  const changeOnPage = page.getByRole('button', {
    name: `Change status of ${key}-RQ-${created.number}`,
    exact: true,
  })
  await changeOnPage.focus()
  await page.keyboard.press('Enter')
  const menu = page.getByRole('menu')
  await expect(menu).toBeFocused()
  await expectNoA11yViolations(page)
  await menu.getByRole('menuitem', { name: 'In progress' }).click()
  await expect(menu).toHaveCount(0)
  // The badge, not the live region announcing the same words for a moment.
  await expect(page.locator('span', { hasText: 'Status: In progress' })).toBeVisible()
  await expect(changeOnPage).toBeFocused()
  await expectNoA11yViolations(page)

  // The page's History, newest first, in our colors (DL-268, DL-269).
  await expect(page.getByRole('tab', { name: 'History' })).toHaveAttribute('aria-selected', 'true')
  const history = page.getByRole('tabpanel', { name: 'History' }).getByRole('listitem')
  await expect(history.first()).toContainText('changed the status from Draft to In progress')
  await expect(history.last()).toContainText('created the requirement')
  await expectOnlyTokenColors(page, '[role=tablist]')
  await expectOnlyTokenColors(page, '[role=tabpanel]')
  await expectNoA11yViolations(page)
})

// DL-489, R0j.1, R0j.2, in Globex's INV, whose requirements no tree test counts (DL-87): the
// three actions at the panel's default width, then in the overlay.
test("the panel's title shares its line with Change status, Actions and Add task, across 80rem", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, 'ivan')
  const title = `Stock ${testInfo.project.name} ${Date.now()}`
  const { number } = await createRequirement(page, 'INV', title)
  const id = `INV-RQ-${number}`
  await page.goto(`/globex/projects/INV/requirements?open=RQ-${number}`)
  const header = { id, title, actions: [`Change status of ${id}`, 'Actions', 'Add task'] }

  const pane = page.getByRole('complementary', { name: `Requirement ${id}` })
  await expect(page.getByRole('separator', { name: 'Resize the panel' })).toHaveAttribute(
    'aria-valuenow',
    '560',
  )
  await expectPanelHeader(pane, header)
  await expectNoA11yViolations(page)

  // Crossing the width keeps the actions, and they work.
  await page.setViewportSize({ width: 1000, height: 800 })
  const overlay = page.getByRole('dialog', { name: title })
  await expectPanelHeader(overlay, header)
  await expectNoA11yViolations(page)
  const change = overlay.getByRole('button', { name: `Change status of ${id}`, exact: true })
  await change.click()
  await page.getByRole('menuitem', { name: 'In progress' }).click()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(change).toBeFocused()

  await page.setViewportSize({ width: 1440, height: 900 })
  await expectPanelHeader(pane, header)
})

test("a fast drag of the panel's edge beside a link resizes it", async ({ page }, testInfo) => {
  const { user, key } = runFor(testInfo)
  await signIn(page, user)
  const parent = await createRequirement(page, key, 'Flick parent')
  const child = await createRequirement(page, key, 'Flick child', parent.id)
  await page.goto(`/acme/projects/${key}/requirements?open=RQ-${child.number}`)
  const panel = page.getByRole('complementary', { name: `Requirement ${key}-RQ-${child.number}` })
  await expect(panel.getByRole('heading', { name: 'Flick child' })).toBeFocused()
  // The Parent fact is in More details (R16.2's pick (b), S4-C16a).
  await panel.getByText('More details').click()

  // Pressed level with the Parent link just right of it, then moved in two quick steps: the press's
  // default (a text selection) made Chromium drag that link and cancel the pointer, the width
  // left as it was (S3-C0n trial). The real pointer, since jsdom has no default to prevent.
  const separator = page.getByRole('separator', { name: 'Resize the panel' })
  const edge = (await separator.boundingBox())!
  const link = (await panel
    .getByRole('link', { name: `${key}-RQ-${parent.number}` })
    .boundingBox())!
  const x = edge.x + edge.width / 2
  const y = link.y + link.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 50, y)
  await page.mouse.move(x - 100, y)
  await page.mouse.up()

  // From the default at 1280: 560, or narrower so the list keeps 30rem, 512 here (DL-385); then
  // 100 wider.
  await expect(separator).toHaveAttribute('aria-valuenow', '612')
  await expect(separator).toBeFocused()
  expect(await page.evaluate(() => getSelection()!.toString())).toBe('')
})

// At 320 CSS px the tree reflows (WCAG 1.4.10, UI-SHL-7): the IDs don't wrap and a row can hold
// two badges ("Awaiting approval", S3-C0l), yet nothing scrolls the page sideways. The demo's
// PORTAL has a requirement awaiting approval; a nested branch adds the indent.
test('the requirement tree reflows at 320 px', async ({ page }, testInfo) => {
  const { user, key } = runFor(testInfo)
  await signIn(page, user)
  const top = await createRequirement(page, key, 'Reflow parent with a long title to wrap')
  const middle = await createRequirement(page, key, 'Reflow child', top.id)
  await createRequirement(page, key, 'Reflow grandchild with a long title', middle.id)

  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(`/acme/projects/${key}/requirements`)
  // The title selects the row; at this width a click on the row's middle lands on its ID link.
  await page.getByText('Reflow parent with a long title to wrap', { exact: true }).click()
  await page.getByRole('button', { name: 'Expand requirement' }).click()
  await expect(page.getByRole('row', { name: /Reflow grandchild/ })).toBeVisible()

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  // A branch's toggle keeps its 24px beside a long title in the narrow cell (UI-TOK-6, S3-C0n
  // trial).
  const toggle = await page
    .getByRole('row', { name: /Reflow parent/ })
    .locator('[data-pc-section="nodetogglebutton"]')
    .boundingBox()
  expect({ width: toggle!.width, height: toggle!.height }).toEqual({ width: 24, height: 24 })
})
