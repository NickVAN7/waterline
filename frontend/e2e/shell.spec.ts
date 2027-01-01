import { expect, type Locator, type Page, test } from '@playwright/test'

import { expectFocusNotObscured, expectNoA11yViolations } from './support/a11y'
import { signIn } from './support/demo'

/** The background a tone's token resolves to, here (a callout's, DL-364). */
function toneBackground(page: Page, tone: string): Promise<string> {
  return page.evaluate((t) => {
    const probe = document.createElement('div')
    probe.style.background = `var(--color-tone-${t}-bg)`
    document.body.append(probe)
    const color = getComputedStyle(probe).backgroundColor
    probe.remove()
    return color
  }, tone)
}

// `casey` is in both demo orgs, on PORTAL (acme) and INV (globex): the org menu's user.

test('My work lists the projects the user can open, in the shell', async ({ page }) => {
  await signIn(page, 'casey')

  // In two orgs, each its own section, its rows the projects there (DL-329).
  const rows = (org: string) =>
    page.getByRole('region', { name: org }).getByRole('listitem').getByRole('link')
  await expect(rows('Acme Manufacturing')).toHaveText(['Customer Portal'])
  await expect(rows('Globex Retail')).toHaveText(['Inventory System'])
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Project' })).toHaveCount(0)
  await expectNoA11yViolations(page)
  await expectFocusNotObscured(page)

  // The whole row opens the project (R0f.6): clicked over its status, where only the row is.
  const acme = page.getByRole('region', { name: 'Acme Manufacturing' })
  const row = acme.getByRole('listitem')
  const [box, status] = [
    (await row.boundingBox())!,
    (await row.getByText('Planning', { exact: true }).boundingBox())!,
  ]
  await row.click({
    position: {
      x: status.x + status.width / 2 - box.x,
      y: status.y + status.height / 2 - box.y,
    },
  })
  await expect(page).toHaveURL('/acme/projects/PORTAL')
  await page.goBack()
  await expect(page).toHaveURL('/')

  // The star is above the link: the page stays. Pressed twice, casey's favorites end as they were.
  const star = acme.getByRole('button', { name: 'Favorite Customer Portal' })
  await expect(star).toHaveAttribute('aria-pressed', 'false')
  await star.click()
  await expect(star).toHaveAttribute('aria-pressed', 'true')
  await star.click()
  await expect(star).toHaveAttribute('aria-pressed', 'false')
  await expect(page).toHaveURL('/')
})

// S3-C0f: My work's sections in order; an archived project is left out, its org's list one link
// away (DL-330, DL-349, DL-359, Q24). ben is in one org, so its section is just Projects.
test("My work leaves an archived project out, its org's list one link away", async ({ page }) => {
  await signIn(page, 'ben')

  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Summary',
    'Favorite projects',
    'Projects',
    'Approvals waiting for you',
    'Assigned to you',
    'Waiting for your review',
  ])
  const projects = page.getByRole('region', { name: 'Projects' })
  const all = projects.getByRole('link', { name: /^All \d+ projects?$/ })
  await expect(all).toBeVisible()
  await expect(all).toHaveAttribute('href', '/acme/projects')
  await expect(projects.getByRole('link', { name: 'Legacy Cleanup' })).toHaveCount(0)
  await expect(projects.getByRole('button', { name: /hidden/ })).toHaveCount(0)
  await expectNoA11yViolations(page)
  await expectFocusNotObscured(page)
})

test('the org menu opens an org, and the project selector one of its projects', async ({
  page,
}) => {
  await signIn(page, 'casey')

  await page.getByRole('button', { name: /Organization:/ }).click()
  const orgs = page.getByRole('dialog', { name: 'Organizations' })
  await expect(orgs.getByRole('link')).toHaveText(['Acme Manufacturing', 'Globex Retail'])
  await expectNoA11yViolations(page)
  await orgs.getByRole('link', { name: 'Globex Retail' }).click()

  await expect(page).toHaveURL('/globex/projects')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Globex Retail projects' }),
  ).toBeFocused()
  await expect(page.getByRole('button', { name: /Organization:/ })).toHaveText(/Globex Retail/)
  await expectNoA11yViolations(page)
  await expectFocusNotObscured(page)

  await page.getByRole('button', { name: /Project:/ }).click()
  const selector = page.getByRole('dialog', { name: 'Projects' })
  await expect(selector.getByRole('link', { name: 'All projects' })).toBeVisible()
  await expectNoA11yViolations(page)
  await selector.getByRole('link', { name: /Inventory System/ }).click()

  await expect(page).toHaveURL('/globex/projects/INV')
  await expect(page.getByRole('heading', { level: 1, name: 'Inventory System' })).toBeFocused()
  // The tab shows what tells it apart first: the project's key (UI-SHL-9).
  await expect(page).toHaveTitle('INV · Waterline')
  const projectNav = page.getByRole('navigation', { name: 'Project' })
  await expect(projectNav.getByRole('link', { name: 'Home' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expect(page.getByRole('button', { name: /Project:/ })).toHaveText(/Inventory System/)
  await expectNoA11yViolations(page)
  await expectFocusNotObscured(page)

  // My work belongs to no project: its pages leave the sidebar, the org stays (R13.1).
  await page.getByRole('link', { name: 'My work' }).click()
  await expect(page.getByRole('button', { name: /Project:/ })).toHaveText(/Choose a project/)
  await expect(projectNav).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Organization:/ })).toHaveText(/Globex Retail/)
})

test('the org menu and project selector work from the keyboard', async ({ page }) => {
  await signIn(page, 'casey')

  const switcher = page.getByRole('button', { name: /Organization:/ })
  await switcher.focus()
  await page.keyboard.press('Enter')
  const orgs = page.getByRole('dialog', { name: 'Organizations' })
  const org = orgs.getByRole('link', { name: 'Acme Manufacturing' })
  await expect(org).toBeFocused()
  await expectRingWhole(org)
  await page.keyboard.press('Escape')
  await expect(orgs).toHaveCount(0)
  await expect(switcher).toBeFocused()

  const selector = page.getByRole('button', { name: /Project:/ })
  await selector.focus()
  await page.keyboard.press('Enter')
  const projects = page.getByRole('dialog', { name: 'Projects' })
  // Focus lands on the first project once the list has loaded, not on All projects.
  const project = projects.getByRole('link', { name: /Customer Portal/ })
  await expect(project).toBeFocused()
  await expectRingWhole(project)
  await page.keyboard.press('Escape')
  await expect(selector).toBeFocused()
})

/** A focused popover row's ring, drawn outside its box, lies inside the box that scrolls the rows,
 * which would clip it (R0g.1). */
async function expectRingWhole(row: Locator): Promise<void> {
  // Measured once the popover's opening animation has finished: it scales in.
  await row
    .page()
    .waitForFunction(() =>
      document.getAnimations().every((animation) => animation.playState !== 'running'),
    )
  await expect(row).toHaveCSS('outline-style', 'solid')
  const scroller = row.locator('xpath=ancestor::*[@aria-busy][1]')
  await expect(scroller).toHaveCSS('overflow-y', 'auto')
  const ring = await row.evaluate((element) => {
    const { outlineWidth, outlineOffset } = getComputedStyle(element)
    return parseFloat(outlineWidth) + parseFloat(outlineOffset)
  })
  expect(ring).toBeGreaterThan(0)
  const [inner, outer] = [(await row.boundingBox())!, (await scroller.boundingBox())!]
  const room = {
    left: inner.x - outer.x,
    top: inner.y - outer.y,
    right: outer.x + outer.width - (inner.x + inner.width),
    bottom: outer.y + outer.height - (inner.y + inner.height),
  }
  // Half a pixel for the browser's rounding.
  expect(Math.min(...Object.values(room)), JSON.stringify(room)).toBeGreaterThan(ring - 0.5)
}

// TD-137: past eight projects the selector's Filter searches on the server ("Showing 50 of 312"),
// from the keyboard, in a real browser. The demo has no org that big, so its answer is grown from
// one real project: 312 of them, `q` matching their names, Project 7 the one starred (R13.2).
test('the project selector past eight projects: Filter searches the server, by keyboard', async ({
  page,
}) => {
  await page.route('**/api/orgs/*/projects?*', async (route) => {
    const url = new URL(route.request().url())
    const q = (url.searchParams.get('q') ?? '').toLowerCase()
    const favorite = url.searchParams.get('favorite') === 'true'
    // The real answer without `q` or `favorite`, for a project to copy (neither would find one).
    url.searchParams.delete('q')
    url.searchParams.delete('favorite')
    const answer = await (await route.fetch({ url: url.toString() })).json()
    const all = Array.from({ length: 312 }, (_, i) => ({
      ...answer.items[0],
      id: `0190f0a0-0000-7000-8000-${String(i).padStart(12, '0')}`,
      key: `P${i}`,
      name: `Project ${i}`,
    })).filter((p) => p.name.toLowerCase().includes(q) && (!favorite || p.key === 'P7'))
    await route.fulfill({ json: { ...answer, items: all.slice(0, 50), total: all.length } })
  })
  await signIn(page, 'casey')

  const selector = page.getByRole('button', { name: /Project:/ })
  await selector.focus()
  await page.keyboard.press('Enter')
  const projects = page.getByRole('dialog', { name: 'Projects' })
  // The favorite leads, under its heading, and isn't repeated among the rest.
  const favorites = projects.getByRole('group', { name: 'Favorites' })
  await expect(favorites.getByRole('link')).toHaveText([/^Project 7\b/])
  await expect(favorites.getByRole('link')).toBeFocused()
  const rest = projects.getByRole('group', { name: 'All projects in Acme Manufacturing' })
  await expect(rest.getByRole('link')).toHaveCount(49)
  await expect(projects).toContainText('Showing 50 of 312. Filter to find the rest.')
  await expectNoA11yViolations(page)
  // Past the fold, each row Tab scrolls to shows its whole ring too (S5-C0g's UI review).
  for (let row = 0; row < 10; row++) {
    await page.keyboard.press('Tab')
    await expect(rest.getByRole('link').nth(row)).toBeFocused()
    await expectRingWhole(rest.getByRole('link').nth(row))
  }

  await projects.getByRole('button', { name: 'Filter projects' }).focus()
  await page.keyboard.press('Enter')
  const filter = projects.getByRole('searchbox', { name: 'Filter projects' })
  await expect(filter).toBeFocused()
  await page.keyboard.type('Project 31')
  // 31, and 310 and 311: all of them, so no "Showing" line.
  await expect(projects.getByRole('link', { name: /^Project 31/ })).toHaveCount(3)
  await expect(projects.getByRole('group')).toHaveCount(0)
  await expect(projects).not.toContainText('Showing')
  await expect(filter).toBeFocused()
  await expectNoA11yViolations(page)

  // Esc closes it, back to the selector; opened again, the filter is cleared.
  await page.keyboard.press('Escape')
  await expect(projects).toHaveCount(0)
  await expect(selector).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(projects).toContainText('Showing 50 of 312.')
  await expect(projects.getByRole('searchbox', { name: 'Filter projects' })).toHaveCount(0)
})

// TD-114: past eight orgs the org menu's Filter finds one, by keyboard. No demo user is in that
// many, so the user's answer gets seven made-up orgs beside the real ones: nine.
test('the org menu past eight organizations: Filter finds one, by keyboard', async ({ page }) => {
  await page.route('**/api/auth/me', async (route) => {
    const response = await route.fetch()
    if (!response.ok()) return route.fulfill({ response }) // signed out: the real 401
    const me = await response.json()
    const extra = Array.from({ length: 7 }, (_, i) => ({
      ...me.orgs[0],
      id: `0190f0a0-0000-7000-8000-${String(i).padStart(12, '0')}`,
      name: `Extra org ${i + 1}`,
      slug: `extra-${i + 1}`,
    }))
    await route.fulfill({ response, json: { ...me, orgs: [...me.orgs, ...extra] } })
  })
  await signIn(page, 'casey')
  // Signing in answers with the user itself; a reload asks `GET /api/auth/me`, answered above.
  await page.reload()

  const switcher = page.getByRole('button', { name: /Organization:/ })
  await switcher.focus()
  await page.keyboard.press('Enter')
  const orgs = page.getByRole('dialog', { name: 'Organizations' })
  await expect(orgs.getByRole('link')).toHaveCount(9)
  await orgs.getByRole('button', { name: 'Filter organizations' }).focus()
  await page.keyboard.press('Enter')
  const filter = orgs.getByRole('searchbox', { name: 'Filter organizations' })
  await expect(filter).toBeFocused()
  await page.keyboard.type('org 7')
  await expect(orgs.getByRole('link')).toHaveText(['Extra org 7'])
  await expectNoA11yViolations(page)
  await page.keyboard.press('Tab')
  await expect(orgs.getByRole('link', { name: 'Extra org 7' })).toBeFocused()
  await page.keyboard.press('Enter')

  await expect(page).toHaveURL('/extra-7/projects')
  await expect(page.getByRole('button', { name: /Organization:/ })).toHaveText(/Extra org 7/)
})

test('the user menu works from the keyboard, with a visible focus ring', async ({ page }) => {
  await signIn(page, 'casey')

  const button = page.getByRole('button', { name: /Account menu/ })
  await button.focus()
  await page.keyboard.press('Enter')
  const menu = page.getByRole('menu', { name: 'Account menu' })
  await expect(menu).toBeVisible()
  await page.keyboard.press('ArrowDown')

  // PrimeVue marks the active item with `.p-focus`; it carries our ring, not just a tint.
  const focused = page.locator('.p-menu-item.p-focus > .p-menu-item-content')
  await expect(focused).toHaveCount(1)
  await expect(focused).not.toHaveCSS('outline-style', 'none')
  await expectNoA11yViolations(page)

  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(button).toBeFocused()
})

test('the user menu opens Documentation, whose pages and sections open from the sidebar and On this page (DL-338 to DL-340)', async ({
  page,
}) => {
  await signIn(page, 'casey')

  await page.getByRole('button', { name: /Account menu/ }).click()
  await page.getByRole('menuitem', { name: 'Documentation' }).click()

  // The guide's pages reached the page through the Compose mount and Vite's allow list (DL-308).
  await expect(page).toHaveURL('/docs')
  await expect(page.getByRole('heading', { level: 1, name: 'Documentation' })).toBeFocused()
  await expect(page).toHaveTitle('Documentation · Waterline')
  await expect(page.getByRole('link', { name: /^Set up a project/ })).toBeVisible()
  const sidebar = page.getByRole('navigation', { name: 'Documentation' })
  await expect(sidebar.getByRole('link', { name: 'Documentation' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expectNoA11yViolations(page)

  // Every group starts open (R0g.5, DL-489): its pages are one click away.
  await expect(sidebar.getByRole('link', { name: 'Requirements' })).toBeVisible()
  await sidebar.getByRole('link', { name: 'Requirements' }).click()
  await expect(page).toHaveURL('/docs/requirements')
  await expect(page.getByRole('heading', { level: 1, name: 'Requirements' })).toBeFocused()
  await expect(sidebar.getByRole('link', { name: 'Requirements' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  // Docs mode's callout and keys rendered in the real browser, under the CSP.
  await expect(page.locator('.callout-danger strong')).toHaveText('Warning')
  // Each callout draws its own tone (DL-364): a class without its style would pass a spec.
  await expect(page.locator('.callout-success').first()).toHaveCSS(
    'background-color',
    await toneBackground(page, 'success'),
  )
  await expect(page.locator('.callout-danger').first()).toHaveCSS(
    'background-color',
    await toneBackground(page, 'danger'),
  )
  await expectNoA11yViolations(page)
  // On this page sticks under the header here: nothing Tab reaches sits under either (UI-SHL-3).
  await expectFocusNotObscured(page)

  const contents = page.getByRole('navigation', { name: 'On this page' })
  await contents.getByRole('link', { name: 'Open and edit a requirement' }).click()
  await expect(page).toHaveURL('/docs/requirements#open-and-edit-a-requirement')
  await expect(
    page.getByRole('heading', { level: 2, name: 'Open and edit a requirement' }),
  ).toBeFocused()
  await expectFocusedHeadingClear(page)

  await page.goBack()
  await expect(page.getByRole('heading', { level: 1, name: 'Requirements' })).toBeFocused()

  // A link in the text opens the other page in the app.
  await page.getByRole('main').getByRole('link', { name: 'Trash', exact: true }).click()
  await expect(page).toHaveURL('/docs/trash')
  await expect(page.getByRole('heading', { level: 1, name: 'Trash' })).toBeFocused()
  // Trash's NOTE, in the info tone.
  await expect(page.locator('.callout-info').first()).toHaveCSS(
    'background-color',
    await toneBackground(page, 'info'),
  )

  await page.goto('/docs/keyboard-and-accessibility#the-requirements-tree')
  await expect(page.getByRole('heading', { level: 2, name: 'The requirements tree' })).toBeFocused()
  await expectFocusedHeadingClear(page)
  await expect(page.locator('main kbd').first()).toHaveText('Tab')
})

test("a project's lowercase key is replaced with its own", async ({ page }) => {
  await signIn(page, 'casey')

  await page.goto('/acme/projects/portal')

  await expect(page).toHaveURL('/acme/projects/PORTAL')
  await expect(page.getByRole('heading', { level: 1, name: 'Customer Portal' })).toBeVisible()
})

test("a project the user isn't on is not found, the same as one that doesn't exist", async ({
  page,
}) => {
  await signIn(page, 'casey')

  // Everything the page shows is the same for both, so it can't tell anyone ERP exists.
  const notFound = page.getByRole('heading', { level: 1, name: 'Page not found' })
  await page.goto('/acme/projects/ERP')
  await expect(notFound).toBeVisible()
  const hidden = { title: await page.title(), main: await page.locator('main').innerText() }
  await page.goto('/acme/projects/NOPE')
  await expect(notFound).toBeVisible()
  const missing = { title: await page.title(), main: await page.locator('main').innerText() }
  expect(hidden).toEqual(missing)
  await expectNoA11yViolations(page)
})

test('the theme chosen in account settings applies and stays after a reload (DL-164)', async ({
  page,
}) => {
  await signIn(page, 'casey')
  await page.goto('/account')

  await page.getByRole('radio', { name: 'Dark' }).check()

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(15, 20, 26)')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked()
  await expectNoA11yViolations(page)
  // The user menu no longer holds it.
  await page.getByRole('button', { name: /Account menu/ }).click()
  await expect(page.getByRole('menuitemradio')).toHaveCount(0)
})

// The divider comes from the classes alone (UI-SHL-15), so it's checked as drawn.
test("a settings page's sections are divided, the first one not", async ({ page }) => {
  await signIn(page, 'olivia')
  const dividers = (headings: (string | RegExp)[]) =>
    Promise.all(
      headings.map((name) =>
        page.getByRole('region', { name, exact: typeof name === 'string' }).evaluate((section) => {
          const { borderTopWidth, paddingTop } = getComputedStyle(section)
          return `${borderTopWidth} ${paddingTop}`
        }),
      ),
    )

  await page.goto('/account')
  await expect(page.getByRole('heading', { name: 'Saved filters', level: 2 })).toBeVisible()
  expect(
    await dividers(['Profile', 'Appearance', 'Password', 'Saved filters', /^Sessions \(\d+\)$/]),
  ).toEqual(['0px 0px', '1px 24px', '1px 24px', '1px 24px', '1px 24px'])

  await page.goto('/acme/projects/ERP/settings')
  await expect(page.getByRole('heading', { name: 'Restriction', level: 2 })).toBeVisible()
  expect(await dividers(['Details', 'Restriction'])).toEqual(['0px 0px', '1px 24px'])
})

test('account settings save the profile, and change password is its own page', async ({ page }) => {
  await signIn(page, 'casey')
  await page.goto('/acme/projects/PORTAL')
  const selector = page.getByRole('button', { name: /Project:/ })
  const projectNav = page.getByRole('navigation', { name: 'Project' })
  await expect(selector).toHaveText(/Customer Portal/)
  await expect(projectNav).toBeVisible()
  await page.getByRole('button', { name: /Account menu/ }).click()
  await page.getByRole('menuitem', { name: 'Account settings' }).click()

  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(page).toHaveURL('/account')
  await expect(page.getByRole('heading', { level: 1, name: 'Account settings' })).toBeFocused()
  // Account belongs to no project: its pages leave the sidebar (R0g.4, UI-SHL-6).
  await expect(selector).toHaveText(/Choose a project/)
  await expect(projectNav).toHaveCount(0)
  // The email, to read and copy, not to change (R0f.5): focus reaches it.
  const email = page.getByRole('textbox', { name: 'Email', exact: true })
  await expect(email).toHaveValue('casey@harbor.example')
  await expect(email).not.toBeEditable()
  await email.click()
  await expect(email).toBeFocused()

  // Save's reason: not on the page at rest, always its description, and in the tooltip on keyboard
  // focus and on hover (R0f.2, DL-486).
  const save = page.getByRole('button', { name: 'Save profile', exact: true })
  const reason = page.getByRole('tooltip')
  await expect(save).toHaveAttribute('aria-disabled', 'true')
  await expect(save).toHaveAccessibleDescription('No changes to save')
  await expect(page.getByText('No changes to save')).toBeHidden()
  await page.getByRole('textbox', { name: 'Username', exact: true }).focus()
  await page.keyboard.press('Tab')
  await expect(save).toBeFocused()
  await expect(reason).toHaveText('No changes to save')
  await expectNoA11yViolations(page)
  await page.keyboard.press('Shift+Tab')
  await expect(reason).toBeHidden()
  await save.hover()
  await expect(reason).toHaveText('No changes to save')
  // A space at the end of the name, which the server trims, so the shared demo account stays as
  // other tests expect it.
  const name = page.getByRole('textbox', { name: 'Name', exact: true })
  await name.fill((await name.inputValue()) + ' ')
  await expect(save).toHaveAccessibleDescription('')
  await expect(reason).toBeHidden()
  await save.click()
  await expect(page.getByText('Profile saved.')).toBeVisible()
  await expectNoA11yViolations(page)

  await page.getByRole('link', { name: 'Change password' }).click()
  await expect(page).toHaveURL('/account/password')
  await expect(page.getByRole('heading', { level: 1, name: 'Change password' })).toBeFocused()
  const requirements = page.locator('#new_password-requirements li')
  await expect(requirements.first()).toHaveText(/Not met:\s*At least 8 characters/)
  await page.getByRole('textbox', { name: 'New password', exact: true }).fill('a long passphrase')
  await expect(requirements.first()).toHaveText(/Met:\s*At least 8 characters/)
  await expectNoA11yViolations(page)
  await expectFocusNotObscured(page)
})

test('a user with no memberships left sees the no-access page', async ({ page }) => {
  await signIn(page, 'nora', '/account/no-access')

  await expect(page.getByRole('heading', { level: 1, name: 'No access' })).toBeVisible()
  await expectNoA11yViolations(page)
})

test('below 48rem the sidebar is behind the Menu button', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 })
  await signIn(page, 'casey')

  const menu = page.getByRole('button', { name: 'Menu', exact: true })
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden()
  await menu.click()

  await expect(menu).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
  await expectNoA11yViolations(page)
  await expectFocusNotObscured(page)
})

test('the shell reflows to 320 CSS px with no horizontal scroll', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await signIn(page, 'casey')
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

  expect(await overflow()).toBe(0)
  await page.goto('/account')
  await expect(page.getByRole('heading', { level: 1, name: 'Account settings' })).toBeVisible()
  expect(await overflow()).toBe(0)

  // A guide table's cells keep their words whole ("members", not "memb / ers"), and still fit.
  await page.goto('/docs/tasks')
  await expect(page.getByRole('table')).toBeVisible()
  const brokenWords = await page.evaluate(() => {
    const cells = document.querySelector('.markdown')!
    const walker = document.createTreeWalker(cells, NodeFilter.SHOW_TEXT)
    const broken: string[] = []
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.parentElement!.closest('th, td')) continue
      for (const word of node.textContent!.matchAll(/[\w']+/g)) {
        const range = document.createRange()
        range.setStart(node, word.index)
        range.setEnd(node, word.index + word[0].length)
        if (range.getClientRects().length > 1) broken.push(word[0])
      }
    }
    return broken
  })
  expect(brokenWords).toEqual([])
  expect(await overflow()).toBe(0)

  // But a URL or code in a cell is one long word: it breaks, so the table still fits.
  await page.locator('.markdown').evaluate((markdown) => {
    const url = 'https://example.com/a/very/long/path/that/never/stops/for/a/space/anywhere'
    markdown.insertAdjacentHTML(
      'beforeend',
      `<table><tr><td><a href="${url}">${url}</a></td><td><code>${url}</code></td></tr></table>`,
    )
  })
  expect(await overflow()).toBe(0)
})

// R13.4: an admin's four tabs, the most there are, with WCAG 1.4.12's letter and word spacing.
test("Project settings' tabs stay inside the page at 320 CSS px, text spaced out", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await signIn(page, 'olivia')
  await page.goto('/acme/projects/PORTAL/settings')
  const tabs = page.getByRole('navigation', { name: 'Project settings' })
  await expect(tabs.getByRole('link')).toHaveText(['General', 'Members', 'Activity', 'Trash'])
  await page.addStyleTag({ content: '* { letter-spacing: 0.12em; word-spacing: 0.16em }' })
  const size = await tabs.evaluate((nav) => [nav.scrollWidth, nav.clientWidth])
  expect(size[0]).toBeLessThanOrEqual(size[1]!)
  await tabs.getByRole('link', { name: 'Trash' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Customer Portal trash' })).toBeFocused()
})

test('focus is never under the sticky header on a page that scrolls', async ({ page }) => {
  // Above 40rem (sticky header) and short, so account settings scrolls under it.
  await page.setViewportSize({ width: 900, height: 400 })
  await signIn(page, 'casey')
  await page.goto('/account')
  await expect(page.getByRole('heading', { level: 1, name: 'Account settings' })).toBeVisible()

  await expectFocusNotObscured(page)
})

/** The focused element (a heading a hash scrolled to) is drawn clear of the sticky header. */
async function expectFocusedHeadingClear(page: Page): Promise<void> {
  const clear = await page.evaluate(() => {
    const element = document.activeElement!
    const box = element.getBoundingClientRect()
    const hit = document.elementFromPoint(box.left + 1, box.top + 1)
    return hit === element || element.contains(hit)
  })
  expect(clear, 'the focused heading is under the sticky header').toBe(true)
}

test('on a wide screen, a list spans the width beside the sidebar; a form and guide text keep their caps (DL-360)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 2400, height: 900 })
  await signIn(page, 'wendy')
  const right = async (selector: string) => {
    const box = (await page.locator(selector).first().boundingBox())!
    return box.x + box.width
  }

  // The users table ends at main's padding, at the window's right edge.
  await page.goto('/workspace/users')
  const main = (await page.locator('main').boundingBox())!
  expect(main.x + main.width).toBe(2400)
  expect(await right('main table')).toBeGreaterThan(2400 - 40)
  expect(await right('main h1 >> xpath=..')).toBeGreaterThan(2400 - 40)

  // Forms stay at --content-narrow (48rem): Account settings' own, and New requirement's, whose
  // cap is on the form itself.
  await page.goto('/account')
  const field = (await page.getByRole('textbox', { name: 'Name', exact: true }).boundingBox())!
  expect(field.width).toBeLessThanOrEqual(768)
  await page.goto('/acme/projects/PORTAL/requirements/new')
  const title = (await page.getByRole('textbox', { name: 'Title', exact: true }).boundingBox())!
  expect(title.width).toBeLessThanOrEqual(768)

  // A guide article's text stays at --content-prose, and the article with On this page is
  // centered in main (DL-367).
  await page.goto('/docs/requirements')
  const text = (await page.locator('article .markdown').boundingBox())!
  expect(text.width).toBeLessThan(1100)
  const body = (await page.locator('main').boundingBox())!
  const group = (await page.locator('article').locator('xpath=..').boundingBox())!
  const left = group.x - body.x
  const rightGap = body.x + body.width - (group.x + group.width)
  expect(Math.abs(left - rightGap)).toBeLessThan(4)
  expect(left).toBeGreaterThan(100)
})

test('the sidebar stays put while the page scrolls, and under forced colors only the current link has its bar (TD-112)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 500 })
  await signIn(page, 'wendy')
  await page.goto('/workspace/users')
  const myWork = page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'My work' })
  await expect(page.getByRole('table')).toBeVisible()
  const before = (await myWork.boundingBox())!.y

  await page.mouse.wheel(0, 2000)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  expect(Math.abs((await myWork.boundingBox())!.y - before)).toBeLessThanOrEqual(1)

  // Forced colors draw a transparent border, so a bar on every link would show (UI-TOK-9).
  await page.emulateMedia({ forcedColors: 'active' })
  const bars = await page
    .getByRole('navigation', { name: 'Workspace administration' })
    .getByRole('link')
    .evaluateAll((links) =>
      links.map((a) => [a.textContent?.trim(), getComputedStyle(a).borderLeftWidth]),
    )
  expect(bars).toEqual([
    ['Staff', '0px'],
    ['Organizations', '0px'],
    ['Users', '3px'],
    ['Settings', '0px'],
  ])
})
