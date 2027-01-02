import { expect, type Locator, test } from '@playwright/test'

import { expectFocusNotObscured, expectNoA11yViolations } from './support/a11y'
import { signIn } from './support/demo'

// `wendy` is the demo workspace's admin: she sees every workspace page, the settings read-only
// (they're changed by owners and system admins, DL-45).

test('workspace administration opens from the user menu, by keyboard (UI-SHL-10)', async ({
  page,
}) => {
  await signIn(page, 'wendy')

  const menuButton = page.getByRole('button', { name: /Account menu/ })
  await menuButton.focus()
  await page.keyboard.press('Enter')
  const item = page.getByRole('menuitem', { name: 'Administration', exact: true })
  await expect(item).toBeVisible()
  await item.click()

  await expect(page).toHaveURL('/workspace/staff')
  await expect(page.getByRole('heading', { level: 1, name: 'Workspace staff' })).toBeFocused()
  const nav = page.getByRole('navigation', { name: 'Workspace administration' })
  await expect(nav.getByRole('link')).toHaveText(['Staff', 'Organizations', 'Users', 'Settings'])
  await expect(nav.getByRole('link', { name: 'Staff' })).toHaveAttribute('aria-current', 'page')
  await expectNoA11yViolations(page)
  await expectFocusNotObscured(page)
})

test('the organizations and users pages list the workspace', async ({ page }) => {
  await signIn(page, 'wendy')

  await page.goto('/workspace/orgs')
  await expect(page.getByRole('heading', { level: 1, name: 'Organizations' })).toBeVisible()
  const orgs = page.getByRole('table', { name: 'Organizations in the workspace' })
  await expect(orgs.getByRole('link')).toHaveText(['Acme Manufacturing', 'Globex Retail'])
  await expectNoA11yViolations(page)

  await page.goto('/workspace/users')
  const users = page.getByRole('table', { name: 'Users in the workspace' })
  await expect(users.getByRole('row', { name: /Admin/ }).first()).toBeVisible()
  // Its widths are the table's, so the rows Show deactivated adds can't move them (S3-C0k).
  await expect(users).toHaveCSS('table-layout', 'fixed')
  await expect(users.locator('colgroup > col')).toHaveCount(6)
  await expectNoA11yViolations(page)
  await expectFocusNotObscured(page)

  // People are added on Staff and Organizations, which its Add member leads to (R0h.4).
  const add = page.getByRole('main').getByRole('button', { name: 'Add member' })
  await add.click()
  await expect(page.getByRole('menuitem', { name: 'To an organization' })).toBeVisible()
  await expectNoA11yViolations(page)
  // By the keyboard too: Esc comes back to the button, Enter follows the link.
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menuitem', { name: 'To an organization' })).toBeHidden()
  await expect(add).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menuitem', { name: 'To an organization' })).toBeVisible()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: 'Organizations' })).toBeFocused()

  await page.goto('/workspace/users')
  await add.click()
  await page.getByRole('menuitem', { name: "To the workspace's staff" }).click()
  await expect(page).toHaveURL('/workspace/staff')
  await expect(page.getByRole('heading', { level: 1, name: 'Workspace staff' })).toBeFocused()
})

/** The empty space between two elements, one under the other, in CSS px. */
async function gap(above: Locator, below: Locator): Promise<number> {
  const [top, bottom] = [(await above.boundingBox())!, (await below.boundingBox())!]
  return bottom.y - (top.y + top.height)
}

// R0f.3. Bug: an empty live region between two parts of the page, its own gap doubling theirs.
test('the people pages keep one spacing', async ({ page }) => {
  await signIn(page, 'wendy')
  // The header's last line: the title, and the page's button where it has one.
  const header = page.getByRole('heading', { level: 1 }).locator('..')
  const bar = page.getByRole('group', { name: 'Filters' })

  await page.goto('/workspace/staff')
  const staff = page.getByRole('table', { name: 'Staff' })
  await expect(staff).toBeVisible()
  expect.soft(Math.abs((await gap(header, bar)) - 24), 'Staff, header to bar').toBeLessThan(1)
  expect.soft(Math.abs((await gap(bar, staff)) - 24), 'Staff, bar to table').toBeLessThan(1)

  await page.goto('/acme/members')
  const members = page.getByRole('table', { name: 'Members' })
  await expect(members).toBeVisible()
  expect.soft(Math.abs((await gap(header, bar)) - 24), 'org members, to bar').toBeLessThan(1)
  expect.soft(Math.abs((await gap(bar, members)) - 24), 'org members, to table').toBeLessThan(1)

  await page.goto('/workspace/users')
  const users = page.getByRole('table', { name: 'Users in the workspace' })
  await expect(users).toBeVisible()
  expect.soft(Math.abs((await gap(header, bar)) - 24), 'Users, header to bar').toBeLessThan(1)
  expect.soft(Math.abs((await gap(bar, users)) - 24), 'Users, bar to table').toBeLessThan(1)

  await page.goto('/acme/projects/PORTAL/members')
  await expect(members).toBeVisible()
  const tabs = page.getByRole('navigation', { name: 'Project settings' })
  expect.soft(Math.abs((await gap(tabs, bar)) - 24), 'project members, to bar').toBeLessThan(1)
  expect.soft(Math.abs((await gap(bar, members)) - 24), 'project members, to table').toBeLessThan(1)

  await page.goto('/workspace/orgs')
  const orgs = page.getByRole('table', { name: 'Organizations in the workspace' })
  await expect(orgs).toBeVisible()
  expect.soft(Math.abs((await gap(header, orgs)) - 24), 'Organizations').toBeLessThan(1)
})

test("a person's access review opens from their row", async ({ page }) => {
  await signIn(page, 'wendy')
  await page.goto('/workspace/users')

  // Casey Cole, early in the list by name: on PORTAL (acme) and INV (globex).
  // The row's menu, opened from the keyboard: focus moves into it (frontend/CLAUDE.md, "Overlays").
  await page.getByRole('button', { name: 'Actions for Casey Cole' }).focus()
  await page.keyboard.press('Enter')
  const menu = page.getByRole('menu', { name: 'Actions for Casey Cole' })
  await expect(menu).toBeFocused()
  await expectNoA11yViolations(page)
  await menu.getByRole('menuitem', { name: 'Access review' }).click()

  await expect(page).toHaveURL(/\/workspace\/users\/[^/]+\/access$/)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Access review: Casey Cole' }),
  ).toBeFocused()
  const projects = page.getByRole('table', { name: 'Projects' })
  await expect(projects.getByRole('row')).toHaveCount(3) // the header, PORTAL, and INV
  await expectNoA11yViolations(page)
})

test('a new staff member is created email first, the password shown once', async ({
  page,
}, testInfo) => {
  // Unique to the run, so each theme's run creates its own (DL-87).
  const handle = `e2e-${testInfo.project.name}-${Date.now()}`
  await signIn(page, 'wendy')
  await page.goto('/workspace/staff')

  await page.getByRole('button', { name: 'Add member' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add member' })
  await expect(dialog.getByRole('textbox', { name: 'Email', exact: true })).toBeFocused()
  await dialog.getByRole('textbox', { name: 'Email', exact: true }).fill(`${handle}@harbor.example`)
  await dialog.getByRole('button', { name: 'Continue' }).click()

  await expect(dialog.getByRole('button', { name: 'Create account' })).toBeVisible()
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('Ellie Two')
  await dialog.getByRole('textbox', { name: 'Username', exact: true }).fill(handle)
  await expectNoA11yViolations(page)
  await dialog.getByRole('button', { name: 'Create account' }).click()

  await expect(dialog.getByText('This password is shown once.')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Done' })).toBeFocused()
  await dialog.getByRole('button', { name: 'Done' }).click()

  await expect(dialog).toBeHidden()
  await expect(page.getByRole('button', { name: 'Add member' })).toBeFocused()
  await expect(page.getByText("Ellie Two added to the workspace's staff.")).toBeVisible()
  await expect(page.getByRole('cell', { name: `${handle}@harbor.example` })).toBeVisible()
})

test('someone not on the staff gets the 403 page, saying who to ask (UI-FBK-14)', async ({
  page,
}) => {
  await signIn(page, 'casey')

  await page.goto('/workspace/staff')

  // A direct load: the title names the page; focus stays put on a first load (UI-SHL-9).
  const heading = page.getByRole('heading', { level: 1, name: "You can't open this page" })
  await expect(heading).toBeVisible()
  await expect(page).toHaveTitle("You can't open this page · Waterline")
  await expect(page.getByText('Error 403')).toBeVisible()
  await expect(page.getByText('Ask one of them if you need it.')).toBeVisible()
  await page.getByRole('button', { name: /Account menu/ }).click()
  await expect(page.getByRole('menuitem', { name: 'Account settings' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Administration', exact: true })).toHaveCount(0)
  await expectNoA11yViolations(page)
  await expectFocusNotObscured(page)
})

test('the filter bar works by keyboard, focus never dropping (UI-TBL-10, DL-419)', async ({
  page,
}) => {
  await signIn(page, 'wendy')
  await page.goto('/workspace/staff')
  await expect(page.getByRole('table', { name: 'Staff' })).toBeVisible()

  // Add filter's menu, then Role: its popover opens with focus on its first value (traps.md,
  // DL-442).
  await page.getByRole('button', { name: 'Add filter' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menu', { name: 'Add filter' })).toBeFocused()
  // PrimeVue's menu opens with no item active: ArrowDown to Role, then Enter, which focuses the
  // Add filter button (gone a tick later: Role was the last filter to add) before it picks.
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  const popover = page.getByRole('dialog', { name: 'Role filter' })
  await expect(popover.getByRole('checkbox', { name: 'Owner' })).toBeFocused()
  await expect(popover.getByRole('radio')).toHaveCount(0)
  await expectNoA11yViolations(page)

  // A value, by keyboard: applied at once, in the address; the popover closes, focus on the chip
  // (S5-C0i). Remove: on Add filter.
  await page.keyboard.press('Space')
  await expect(page).toHaveURL(/role=owner/)
  await expect(page.getByRole('button', { name: 'Role: Owner' })).toBeFocused()
  await expect(popover).toBeHidden()
  await page.getByRole('button', { name: 'Remove Role filter' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Add filter' })).toBeFocused()
  await expect(page).not.toHaveURL(/role=/)

  // The search: in the address once typing settles, focus staying in the field.
  const search = page.getByRole('searchbox', { name: 'Search people' })
  await search.fill('wen')
  await expect(page).toHaveURL(/q=wen/)
  await expect(search).toBeFocused()
  await expectNoA11yViolations(page)
})

test('a filter picked from Add filter with the mouse closes on the choice, focus on the chip (DL-419, DL-489)', async ({
  page,
}) => {
  await signIn(page, 'wendy')
  await page.goto('/workspace/staff')
  await expect(page.getByRole('table', { name: 'Staff' })).toBeVisible()

  // The click that picks Role must not count as a click outside the popover it opens.
  await page.getByRole('button', { name: 'Add filter' }).click()
  await page.getByRole('menuitem', { name: 'Role' }).click()
  const popover = page.getByRole('dialog', { name: 'Role filter' })
  await expect(popover).toBeVisible()
  await popover.getByRole('checkbox', { name: 'Owner' }).click()

  await expect(page).toHaveURL(/role=owner/)
  await expect(popover).toBeHidden()
  await expect(page.getByRole('button', { name: 'Role: Owner' })).toBeFocused()
})
