import { expect, test } from '@playwright/test'

import { expectFocusNotObscured, expectNoA11yViolations } from './support/a11y'
import { signIn } from './support/demo'

// `olivia` owns the demo org `acme`, so she may create projects there. Each theme's run creates
// its own project, its key unique to the run (DL-87).

test('a project is created from the project selector, and opens', async ({ page }, testInfo) => {
  const key = `${testInfo.project.name === 'dark' ? 'D' : 'L'}${Date.now().toString(36).slice(-4).toUpperCase()}`
  await signIn(page, 'olivia')
  await page.goto('/acme/projects')

  // The header reads "Waterline", then the org's name beside it, not at the far end (UI-SHL-4,
  // DL-137): a spacer between them would keep their order but push the name away.
  const banner = page.getByRole('banner')
  const appName = (await banner.getByRole('link', { name: 'Waterline' }).boundingBox())!
  const orgName = (await banner.getByText('Acme Manufacturing').boundingBox())!
  expect(orgName.x - (appName.x + appName.width)).toBeLessThan(40)

  // The selector opens by keyboard; New project is in its footer.
  await page.getByRole('button', { name: /Project:/ }).focus()
  await page.keyboard.press('Enter')
  const selector = page.getByRole('dialog', { name: 'Projects' })
  await expect(selector).toHaveAccessibleDescription('Acme Manufacturing')
  // All projects is a menu row set apart below the projects, not underlined like a link in text
  // (owner, S2 feedback); New project lines up with it (DL-137).
  const allProjects = selector.getByRole('link', { name: 'All projects' })
  await expect(allProjects).not.toHaveCSS('text-decoration-line', 'underline')
  const newProject = selector.getByRole('button', { name: 'New project' })
  // Measured once the popover's opening animation has finished: it scales in.
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== 'running'),
  )
  // Its text starts where the rows' does: the same left edge and the same inset.
  const rowLink = selector.getByRole('link', { name: /^ERP Rollout/ })
  expect((await newProject.boundingBox())!.x).toBe((await rowLink.boundingBox())!.x)
  const inset = await rowLink.evaluate((element) => getComputedStyle(element).paddingLeft)
  await expect(newProject).toHaveCSS('padding-left', inset)
  await newProject.click()

  const dialog = page.getByRole('dialog', { name: 'Create a project' })
  await expect(dialog.getByRole('textbox', { name: 'Name', exact: true })).toBeFocused()
  // Centered in the viewport (UI-FRM-14, DL-137): the base styles' reset once left it top-left.
  const box = (await dialog.boundingBox())!
  const viewport = page.viewportSize()!
  expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(1)
  expect(Math.abs(box.y + box.height / 2 - viewport.height / 2)).toBeLessThanOrEqual(1)
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(`Pilot ${key}`)
  await dialog.getByRole('textbox', { name: 'Key', exact: true }).fill(key.toLowerCase())
  await expect(dialog.getByText('Key is available')).toBeVisible()
  await dialog.getByRole('combobox', { name: 'Type' }).selectOption('erp')
  // The first admin starts on Me; Someone else searches an org member and a workspace admin
  // outside the org (DL-152, DL-422). Back to Me, the creator stays first admin and lead.
  await expect(dialog.getByRole('radio', { name: /^Me / })).toBeChecked()
  await dialog.getByRole('radio', { name: 'Someone else' }).check()
  const person = dialog.getByRole('combobox', { name: 'Person' })
  const found = dialog.getByRole('listbox').getByRole('option')
  await person.click()
  await person.pressSequentially('liam')
  await expect(found).toHaveText([/^Liam Lewis/])
  await person.fill('')
  await person.pressSequentially('wendy')
  await expect(found).toHaveText([/^Wendy Walsh/])
  // Esc closes the picker's list, not the dialog.
  await page.keyboard.press('Escape')
  await expect(dialog.getByRole('listbox')).toBeHidden()
  await expect(dialog).toBeVisible()
  await dialog.getByRole('radio', { name: /^Me / }).check()
  await dialog.getByRole('radio', { name: /^Confidential/ }).check()
  // The restriction is its level alone (R0k.1, DL-485).
  await expect(dialog.getByRole('group', { name: 'Restriction', exact: true })).toBeVisible()
  await expect(dialog.getByRole('group', { name: 'Categories' })).toHaveCount(0)
  await expectNoA11yViolations(page)
  await dialog.getByRole('button', { name: 'Create project' }).click()

  await expect(page).toHaveURL(`/acme/projects/${key}`)
  await expect(page.getByRole('heading', { level: 1, name: `Pilot ${key}` })).toBeFocused()
  await expect(page.getByText('Lead: Olivia Ortiz')).toBeVisible()
  await expect(
    page.locator('main header').getByText('Restriction: Confidential', { exact: true }),
  ).toBeVisible()
  await expectNoA11yViolations(page)
  await expectFocusNotObscured(page)

  // Its home (DL-201, DL-449): Get started for its admin, nothing begun yet; no current phase.
  const getStarted = page.getByRole('region', { name: 'Get started' })
  await expect(getStarted.getByRole('listitem')).toHaveText([
    /^Invite your team, not done/,
    /^Compile your plan, not done/,
    /^Start your project, not done/,
  ])
  await expect(page.getByText('No phase in progress')).toBeVisible()
  await expect(page.getByRole('link', { name: '0 blocked tasks' })).toBeVisible()

  // The status menu in the header (Q12f): the badge follows.
  await page.getByRole('button', { name: `Change status of Pilot ${key}` }).click()
  await page.getByRole('menuitem', { name: 'On hold' }).click()
  // The menu first: fading out, its item has the badge's text too.
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(page.locator('main header').getByText('On hold')).toBeVisible()

  // Hidden on the home, shown again from Settings.
  await getStarted.getByRole('button', { name: 'Hide checklist' }).click()
  await expect(getStarted).toBeHidden()
  await page.goto(`/acme/projects/${key}/settings`)
  await expect(page.getByRole('group', { name: 'Restriction', exact: true })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Categories' })).toHaveCount(0)

  // The lead is searched for (S5-C0b): cleared and saved, then its one member picked by keyboard.
  const header = page.locator('main header')
  const lead = page.getByRole('combobox', { name: 'Lead', exact: true })
  const save = page.getByRole('button', { name: 'Save settings' })
  await expect(lead).toHaveValue('Olivia Ortiz')
  await lead.fill('')
  await save.click()
  await expect(page.getByText('Settings saved.')).toBeVisible()
  await expect(header.getByText('No lead')).toBeVisible()
  await lead.pressSequentially('olivia')
  await expect(page.getByRole('option', { name: /^Olivia Ortiz/ })).toBeVisible()
  await expectNoA11yViolations(page)
  await lead.press('ArrowDown')
  await lead.press('Enter')
  await expect(lead).toHaveValue(/^Olivia Ortiz \(.+\)$/)
  await save.click()
  await expect(page.getByText('Settings saved.')).toBeVisible()
  await expect(header.getByText('Lead: Olivia Ortiz')).toBeVisible()

  await page.getByRole('button', { name: 'Show Get started' }).click()
  await expect(page.getByText("Get started is shown on the project's home again.")).toBeVisible()
  await expectNoA11yViolations(page)
  await page.goto(`/acme/projects/${key}`)
  await expect(getStarted).toBeVisible()
})

test("the org's projects filter by status and type in the URL", async ({ page }) => {
  await signIn(page, 'olivia')
  await page.goto('/acme/projects')

  const type = page.getByRole('combobox', { name: 'Type' })
  await type.focus()
  await type.selectOption('software')

  await expect(page).toHaveURL('/acme/projects?type=software')
  // A filter change is a query-only navigation: focus stays on the filter (UI-TBL-3).
  await expect(type).toBeFocused()
  await expect(page.getByRole('link', { name: 'Customer Portal' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'ERP Rollout' })).toHaveCount(0)
  await expectNoA11yViolations(page)

  await page.goto('/acme/projects?status=cancelled')
  await expect(
    page.getByRole('heading', { name: 'No projects match Status: Cancelled' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page).toHaveURL('/acme/projects')
  await expect(page.getByRole('combobox', { name: 'Status' })).toBeFocused()
})

test('a completed and an archived project are reachable from All N projects', async ({
  page,
}, testInfo) => {
  const key = `${testInfo.project.name === 'dark' ? 'D' : 'L'}${Date.now().toString(36).slice(-4).toUpperCase()}`
  await signIn(page, 'olivia')
  const headers = { Origin: new URL(page.url()).origin }
  const { orgs } = await (await page.request.get('/api/auth/me')).json()
  const acme = orgs.find((org: { slug: string }) => org.slug === 'acme')
  const created = await page.request.post(`/api/orgs/${acme.id}/projects`, {
    headers,
    data: { name: `Pilot ${key}`, key, type: 'software' },
  })
  expect(created.status()).toBe(201)
  const completed = await page.request.patch(`/api/projects/${key}`, {
    headers,
    data: { status: 'completed' },
  })
  expect(completed.status()).toBe(200)

  // My work lists open projects only; the org's list is one link away, completed ones in it.
  await page.goto('/')
  await page.getByRole('link', { name: /^All \d+ projects?$/ }).click()
  await expect(page).toHaveURL('/acme/projects')
  await expect(page.getByRole('link', { name: `Pilot ${key}` })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Legacy Cleanup' })).toHaveCount(0)

  // The org's list stars a project in place (S4-C15, TD-154): pressed, said, focus kept on it.
  const star = page.getByRole('button', { name: `Favorite Pilot ${key}` })
  await expect(star).toHaveAttribute('aria-pressed', 'false')
  await star.click()
  await expect(page.getByText(`Added Pilot ${key} to your favorites.`)).toBeVisible()
  await expect(star).toHaveAttribute('aria-pressed', 'true')
  await expect(star).toBeFocused()

  // Show archived, by keyboard, in List settings (S4-C15): focus back on the button, the URL holds
  // it, the item is checked, and the archived project shows it.
  const settings = page.getByRole('button', { name: 'List settings' })
  await settings.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menu', { name: 'List settings' })).toBeFocused()
  const toggle = page.getByRole('menuitemcheckbox', { name: 'Show archived' })
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL('/acme/projects?include_archived=true')
  await expect(settings).toBeFocused()
  await settings.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('Escape')
  const legacy = page.getByRole('listitem').filter({ hasText: 'Legacy Cleanup' })
  await expect(legacy.getByText('Archived')).toBeVisible()
  await expect(page.getByRole('link', { name: `Pilot ${key}` })).toBeVisible()
  await expectNoA11yViolations(page)
})
