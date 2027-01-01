import { expect, test } from '@playwright/test'

import { expectFocusNotObscured, expectNoA11yViolations } from './support/a11y'
import { signIn } from './support/demo'

// `olivia` owns the demo org `acme`, so she administers its projects (inherited). Each theme's run
// creates its own person (DL-87): added to `PORTAL` by email, given a new role, removed, then
// added back with the picker, since the account stays in the org. Nothing else on `PORTAL` changes.

test("a project's members are added by email and from the picker, changed, removed, and reviewed", async ({
  page,
}, testInfo) => {
  const run = `${testInfo.project.name}${Date.now().toString(36).slice(-5)}`
  const name = `Pat ${run}`
  await signIn(page, 'olivia')
  await page.goto('/acme/projects/PORTAL')
  await page
    .getByRole('navigation', { name: 'Project' })
    .getByRole('link', { name: 'Settings' })
    .click()
  await page
    .getByRole('navigation', { name: 'Project settings' })
    .getByRole('link', { name: 'Members' })
    .click()

  await expect(page).toHaveURL('/acme/projects/PORTAL/members')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Customer Portal members' }),
  ).toBeFocused()
  const members = page.getByRole('table', { name: 'Members' })
  await expect(members.getByRole('row', { name: /Ella Evans/ })).toContainText('Admin')
  await expectNoA11yViolations(page)
  await expectFocusNotObscured(page)

  // By email: no account yet, so one is created, its temporary password shown once.
  const addMember = page.getByRole('main').getByRole('button', { name: 'Add member' })
  await addMember.click()
  const adder = page.getByRole('dialog', { name: 'Add member' })
  await adder.getByRole('textbox', { name: 'Email', exact: true }).fill(`${run}@pat.example`)
  await adder.getByRole('button', { name: 'Continue' }).click()
  await adder.getByRole('textbox', { name: 'Name', exact: true }).fill(name)
  await expect(adder.getByRole('textbox', { name: 'Username', exact: true })).not.toHaveValue('')
  await expectNoA11yViolations(page)
  await adder.getByRole('button', { name: 'Create account' }).click()
  await expect(adder.getByText('This password is shown once.')).toBeVisible()
  await adder.getByRole('button', { name: 'Done' }).click()
  // Focus goes back to the opener once the dialog's close event comes (UI-FRM-14).
  await expect(adder).toBeHidden()
  await expect(addMember).toBeFocused()
  const row = members.getByRole('row', { name: new RegExp(name) })
  // Added as a Member, the form's default (S3-C0l).
  await expect(row).toContainText('Member')

  // A new role, from the row's menu, by keyboard.
  await row.getByRole('button', { name: `Actions for ${name}` }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'Change role' }).click()
  const changer = page.getByRole('dialog', { name: `Change the role of ${name}` })
  await changer.getByRole('combobox', { name: 'Role' }).selectOption('viewer')
  await changer.getByRole('button', { name: 'Change role' }).click()
  await expect(row).toContainText('Viewer')

  // Removed: no option about other projects, since it's one project.
  await row.getByRole('button', { name: `Actions for ${name}` }).click()
  await page.getByRole('menuitem', { name: 'Remove from project' }).click()
  const remover = page.getByRole('dialog', { name: `Remove ${name} from the project?` })
  await expect(remover.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await expect(remover.getByRole('checkbox')).toHaveCount(0)
  await remover.getByRole('button', { name: 'Remove person' }).click()
  await expect(row).toHaveCount(0)

  // Back from the picker: they're still one of the org's members. An email and a role given first
  // are kept (S5-C0i, UI-FRM-13).
  await addMember.click()
  await adder.getByRole('textbox', { name: 'Email', exact: true }).fill(`${run}@kept.example`)
  await adder.getByRole('combobox', { name: 'Role' }).selectOption('viewer')
  await page.getByRole('dialog').getByRole('button', { name: 'Add current acme member' }).click()
  const picker = page.getByRole('dialog', { name: 'Add member' })
  const person = picker.getByRole('combobox', { name: 'Person' })
  // It starts on its title, the picker's list closed until the user moves to it (S3-C0l).
  await expect(picker.getByRole('heading', { name: 'Add member' })).toBeFocused()
  // Back goes to the email step, and from there the picker opens again.
  await picker.getByRole('button', { name: 'Back' }).click()
  const email = adder.getByRole('textbox', { name: 'Email', exact: true })
  await expect(email).toBeFocused()
  await expect(email).toHaveValue(`${run}@kept.example`)
  await expect(adder.getByRole('combobox', { name: 'Role' })).toHaveValue('viewer')
  await expectNoA11yViolations(page)
  await adder.getByRole('button', { name: 'Add current acme member' }).click()
  await expect(picker.getByRole('heading', { name: 'Add member' })).toBeFocused()
  await expect(person).toBeVisible()
  // Cancel returns to the page's Add member, which opened the email dialog first.
  await picker.getByRole('button', { name: 'Cancel' }).click()
  await expect(picker).toBeHidden()
  await expect(addMember).toBeFocused()
  // And the page's Add member opens it empty.
  await addMember.click()
  await expect(email).toHaveValue('')
  await expect(adder.getByRole('combobox', { name: 'Role' })).toHaveValue('member')
  await page.getByRole('dialog').getByRole('button', { name: 'Add current acme member' }).click()
  await expect(picker.getByRole('listbox')).toHaveCount(0)
  await page.keyboard.press('Tab')
  await expect(person).toBeFocused()
  await person.pressSequentially(run)
  await expect(picker.getByRole('option', { name: new RegExp(name) })).toBeVisible()
  await expectNoA11yViolations(page)
  await picker.getByRole('option', { name: new RegExp(name) }).click()
  await picker.getByRole('button', { name: 'Add member' }).click()
  await expect(picker).toBeHidden()
  await expect(row).toContainText('Member')

  // The access review: them by their role, and olivia through the org.
  await page.getByRole('button', { name: 'More actions for Customer Portal' }).click()
  await page.getByRole('menuitem', { name: 'Access review' }).click()
  await expect(
    page.getByRole('heading', { level: 1, name: 'Customer Portal project access review' }),
  ).toBeFocused()
  const review = page.getByRole('table', { name: 'Who reaches the project' })
  await expect(review.getByRole('row', { name: new RegExp(name) })).toContainText('Project member')
  await expect(review.getByRole('row', { name: /Olivia Ortiz/ })).toContainText('Org owner')
  await expectNoA11yViolations(page)
  await expectFocusNotObscured(page)
})

test("a project member who isn't its admin reads the list, with nothing to change", async ({
  page,
}) => {
  await signIn(page, 'casey')

  await page.goto('/acme/projects/PORTAL/members')

  await expect(
    page.getByRole('table', { name: 'Members' }).getByRole('row', { name: /Casey Cole/ }),
  ).toBeVisible()
  await expect(page.getByRole('main').getByRole('button', { name: 'Add member' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'More actions for Customer Portal' })).toHaveCount(
    0,
  )
  await expectNoA11yViolations(page)
  await page.goto('/acme/projects/PORTAL/access')
  await expect(
    page.getByRole('heading', { level: 1, name: "You can't open this page" }),
  ).toBeVisible()
  await expectNoA11yViolations(page)
})

// Slice 1's "Done when" (build plan): a viewer sees the project but can't change its settings; a
// workspace admin sees it and has project admin on it. `hana` is a viewer on `PORTAL`, `wendy` the
// workspace admin, on no project.
test('a project viewer sees the project but not its general settings', async ({ page }) => {
  await signIn(page, 'hana')

  await page.goto('/acme/projects/PORTAL')
  await expect(page.getByRole('heading', { level: 1, name: 'Customer Portal' })).toBeVisible()
  // Settings is there for every member and opens on Members: General is for admins (DL-470).
  await page
    .getByRole('navigation', { name: 'Project' })
    .getByRole('link', { name: 'Settings' })
    .click()
  await expect(page).toHaveURL('/acme/projects/PORTAL/members')
  const tabs = page.getByRole('navigation', { name: 'Project settings' })
  await expect(tabs.getByRole('link', { name: 'Members' })).toBeVisible()
  await expect(tabs.getByRole('link', { name: 'General' })).toHaveCount(0)
  await page.goto('/acme/projects/PORTAL/settings')
  await expect(
    page.getByRole('heading', { level: 1, name: "You can't open this page" }),
  ).toBeVisible()
  await expectNoA11yViolations(page)
})

test('a workspace admin has project admin on a project they are not on', async ({ page }) => {
  await signIn(page, 'wendy')

  await page.goto('/acme/projects/PORTAL/members')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Customer Portal members' }),
  ).toBeVisible()
  await expect(page.getByRole('main').getByRole('button', { name: 'Add member' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'More actions for Customer Portal' })).toBeVisible()
  await expect(
    page.getByRole('navigation', { name: 'Project' }).getByRole('link', { name: 'Settings' }),
  ).toBeVisible()
  await expectNoA11yViolations(page)
})

// DL-423: a long search, mocked (the demo org has a handful of people), so the list holds a full
// page and its last row. jsdom has no layout: here the rows keep their height and the list scrolls
// (S3-C18a's squeeze), the row's choice keeps the active person in sight, and axe sees it all.
test('a long people search pages on, the next page added from its last row', async ({ page }) => {
  const people = Array.from({ length: 45 }, (_, i) => ({
    user_id: `0190f0a0-0000-7000-8000-${String(i).padStart(12, '0')}`,
    name: `Person ${String(i).padStart(2, '0')}`,
    email: `person${i}@acme.example`,
    username: `person${i}`,
  }))
  await page.route('**/api/projects/PORTAL/member-candidates?*', (route) => {
    const offset = Number(new URL(route.request().url()).searchParams.get('offset'))
    const items = people.slice(offset, offset + 20)
    return route.fulfill({ json: { items, total: people.length, limit: 20, offset } })
  })
  await signIn(page, 'olivia')
  await page.goto('/acme/projects/PORTAL/members')
  await page.getByRole('main').getByRole('button', { name: 'Add member' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Add current acme member' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add member' })
  await page.keyboard.press('Tab')
  // The people's list: the Role select has options too.
  const options = dialog.getByRole('listbox').getByRole('option')
  await expect(options).toHaveCount(21)
  await expect(options.last()).toHaveText('25 more matches, click to expand')
  // Each row keeps its height (24px at least, UI-TOK-6): the list scrolls instead of squeezing.
  expect((await options.first().boundingBox())!.height).toBeGreaterThanOrEqual(24)
  await expectNoA11yViolations(page)

  // Up from the field goes to the last option, the row (End moves the text cursor).
  await page.keyboard.press('ArrowUp')
  await expect(options.last()).toHaveAttribute('data-p-focused', 'true')
  await page.keyboard.press('Enter')

  await expect(options).toHaveCount(41)
  const person = dialog.getByRole('combobox', { name: 'Person' })
  await expect(person).toBeFocused()
  // Nothing was typed: the field stays empty, not the row's words.
  await expect(person).toHaveValue('')
  const active = page.locator(`[id="${await person.getAttribute('aria-activedescendant')}"]`)
  await expect(active).toHaveText('Person 20 (person20@acme.example)')
  // In sight inside the list, once it has scrolled to it (a moment after it's drawn).
  await expect
    .poll(async () => {
      const list = (await dialog.getByRole('listbox').boundingBox())!
      const row = (await active.boundingBox())!
      return row.y >= list.y && row.y + row.height <= list.y + list.height + 1
    })
    .toBe(true)
  await expectNoA11yViolations(page)
})
