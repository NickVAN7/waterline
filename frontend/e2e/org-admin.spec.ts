import { expect, test } from '@playwright/test'

import { expectFocusNotObscured, expectNoA11yViolations } from './support/a11y'
import { signIn } from './support/demo'

// `olivia` owns the demo org `acme`; `casey` is only a project member there. Nothing here changes
// `acme`'s name or slug, which every other flow relies on.

test("org administration opens from the org menu, by keyboard, on the org's overview (UI-SHL-4, UI-SHL-10)", async ({
  page,
}) => {
  await signIn(page, 'olivia')

  // The org's name in the header is the org menu; its admin pages sit under it (DL-137).
  await page
    .getByRole('banner')
    .getByRole('button', { name: /Organization:/ })
    .focus()
  await page.keyboard.press('Enter')
  const menu = page.getByRole('dialog', { name: 'Organizations' })
  await expect(menu.getByRole('link')).toHaveText([
    'Acme Manufacturing',
    'Overview',
    'Members',
    'Settings',
  ])
  await expectNoA11yViolations(page)
  // Focus lands on the current org (frontend/CLAUDE.md, "Overlays"); Tab reaches its pages.
  await expect(menu.getByRole('link', { name: 'Acme Manufacturing' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(menu.getByRole('link', { name: 'Overview' })).toBeFocused()
  await page.keyboard.press('Enter')

  await expect(page).toHaveURL('/acme/overview')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Acme Manufacturing overview' }),
  ).toBeFocused()
  // Each project with its lead, linking to its settings (DL-153, DL-163).
  const projects = page.getByRole('table', { name: 'Projects', exact: true })
  await expect(projects.getByRole('row', { name: /ERP Rollout/ })).toContainText('Liam Lewis')
  await expect(projects.getByRole('link', { name: /^ERP Rollout/ })).toHaveAttribute(
    'href',
    '/acme/projects/ERP/settings',
  )
  await expect(projects.getByRole('row', { name: /Legacy Cleanup/ })).toHaveCount(0)
  // Archived projects in their own section below, each linking to its settings (DL-180).
  const archived = page.getByRole('table', { name: 'Archived projects' })
  await expect(archived.getByRole('link', { name: /^Legacy Cleanup/ })).toHaveAttribute(
    'href',
    '/acme/projects/LEGACY/settings',
  )
  // The sidebar holds the area's pages, not the project selector (UI-SHL-5).
  const nav = page.getByRole('navigation', { name: 'Organization administration' })
  await expect(nav.getByRole('link')).toHaveText(['Overview', 'Members', 'Settings'])
  await expect(nav.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('button', { name: /Project:/ })).toHaveCount(0)
  await expectNoA11yViolations(page)
  await expectFocusNotObscured(page)

  await nav.getByRole('link', { name: 'Members' }).click()
  await expect(page).toHaveURL('/acme/members')
  const members = page.getByRole('table', { name: 'Members' })
  await expect(members.getByRole('row', { name: /Olivia/ })).toContainText('Owner')
  await expectNoA11yViolations(page)
})

test("the org's settings show its name and slug to change", async ({ page }) => {
  await signIn(page, 'olivia')

  await page.goto('/acme/settings')

  await expect(
    page.getByRole('heading', { level: 1, name: 'Acme Manufacturing settings' }),
  ).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue(
    'Acme Manufacturing',
  )
  await expect(page.getByRole('textbox', { name: 'Slug', exact: true })).toHaveValue('acme')
  await expectNoA11yViolations(page)
  await expectFocusNotObscured(page)
})

test("someone who can't manage the org gets the 403 page (UI-FBK-14)", async ({ page }) => {
  await signIn(page, 'casey')

  await page.goto('/acme/members')

  await expect(
    page.getByRole('heading', { level: 1, name: "You can't open this page" }),
  ).toBeVisible()
  await expect(page.getByText('Error 403')).toBeVisible()
  // The org menu offers the orgs only: no admin pages to someone who can't manage it.
  await page
    .getByRole('banner')
    .getByRole('button', { name: /Organization:/ })
    .click()
  const menu = page.getByRole('dialog', { name: 'Organizations' })
  await expect(menu.getByRole('link').first()).toBeVisible()
  await expect(menu.getByRole('link', { name: 'Overview' })).toHaveCount(0)
  await expectNoA11yViolations(page)
})

test("the members table's columns are fixed, and scroll in their region on a narrow screen (S3-C0k)", async ({
  page,
}) => {
  await signIn(page, 'olivia')
  await page.goto('/acme/members')
  const table = page.getByRole('table', { name: /members/i })
  await expect(table).toBeVisible()
  // The table's own widths hold its columns, so the rows "Show deactivated" adds can't move them
  // (the e2e data has no deactivated member to add: what holds the widths is what's checked).
  await expect(table).toHaveCSS('table-layout', 'fixed')
  await expect(table.locator('colgroup > col')).toHaveCount(4)

  await page.getByRole('button', { name: 'List settings' }).click()
  await page.getByRole('menuitemcheckbox', { name: 'Show deactivated' }).click()
  await expect(page).toHaveURL(/deactivated/)
  await expectNoA11yViolations(page)

  // At 320 CSS px the table keeps its minimum width and scrolls in its region; no cell's text
  // runs over its column (UI-SHL-7, WCAG 1.4.10).
  await page.setViewportSize({ width: 320, height: 640 })
  const region = table.locator('xpath=..')
  await expect.poll(() => region.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
  const overflowing = await table
    .locator('td')
    .evaluateAll((cells) => cells.filter((td) => td.scrollWidth > td.clientWidth).length)
  expect(overflowing).toBe(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})

// The add's last step (Q12g, DL-379): a new account joins the org and a chosen project in one
// add. Each theme's run creates its own person. The demo's ERP project isn't export-controlled.
test('adding someone to the org adds them to the projects chosen on the last step (S3-C0m)', async ({
  page,
}, testInfo) => {
  const handle = `e2e-org-${testInfo.project.name}-${Date.now()}`
  await signIn(page, 'olivia')
  await page.goto('/acme/members')

  await page.getByRole('button', { name: 'Add member' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add member' })
  await dialog.getByRole('textbox', { name: 'Email', exact: true }).fill(`${handle}@harbor.example`)
  await dialog.getByRole('button', { name: 'Continue' }).click()
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('Pia Projects')
  await dialog.getByRole('textbox', { name: 'Username', exact: true }).fill(handle)

  const step = dialog.getByRole('group', { name: 'Add to projects' })
  await step.getByRole('checkbox', { name: /^ERP Rollout/ }).check()
  await expect(step.getByRole('combobox', { name: 'Role on ERP Rollout' })).toHaveValue('member')
  await expectNoA11yViolations(page)
  await dialog.getByRole('button', { name: 'Create account' }).click()
  await expect(dialog.getByText('This password is shown once.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(
    page.getByText('Pia Projects added to Acme Manufacturing and 1 project.'),
  ).toBeVisible()

  await page.goto('/acme/projects/ERP/members')
  await expect(page.getByRole('row').filter({ hasText: `${handle}@harbor.example` })).toContainText(
    'Member',
  )
})

// R0h.1: the refusal comes at the first step, not after the person's projects are chosen. `ben` is
// one of `acme`'s members; nothing is added.
test('adding someone already in the organization stops at the email', async ({ page }) => {
  await signIn(page, 'olivia')
  await page.goto('/acme/members')
  await page.getByRole('button', { name: 'Add member' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add member' })
  const email = dialog.getByRole('textbox', { name: 'Email', exact: true })
  await email.fill('ben@harbor.example')
  await dialog.getByRole('button', { name: 'Continue' }).click()

  await expect(email).toHaveAccessibleDescription(/This person is already a member\./)
  await expect(email).toBeFocused()
  await expect(dialog.getByRole('button', { name: 'Continue' })).toBeVisible()
  await expectNoA11yViolations(page)
})

// TD-137: the replacement-owner picker in a real browser. The last owner's step down is refused,
// which changes nothing, and the dialog is cancelled, so `acme` keeps `olivia` as its owner.
test('the last owner stepping down is asked for a new owner, chosen from a list, by keyboard', async ({
  page,
}) => {
  await signIn(page, 'olivia')
  await page.goto('/acme/members')
  const opener = page.getByRole('button', { name: 'Actions for Olivia Ortiz' })
  await opener.click()
  await page.getByRole('menuitem', { name: 'Change role' }).click()
  const dialog = page.getByRole('dialog', { name: 'Change the role of Olivia Ortiz' })
  await dialog.getByRole('combobox', { name: 'Role' }).selectOption({ label: 'Admin' })
  await dialog.getByRole('button', { name: 'Change role' }).click()

  const owner = dialog.getByRole('combobox', { name: 'New owner' })
  await expect(owner).toBeFocused()
  await expect(dialog).toContainText('The organization needs another owner first.')
  await page.keyboard.type('a')
  await expect(page.getByRole('listbox')).toBeVisible()
  await expect(page.getByRole('listbox').getByRole('option').first()).toBeVisible()
  await expectNoA11yViolations(page)

  // Esc closes the list, not the dialog; again, the dialog, back to the row's actions.
  await page.keyboard.press('Escape')
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await expect(owner).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(opener).toBeFocused()
})
