import { expect, test, type Page } from '@playwright/test'

import { expectFocusNotObscured, expectNoA11yViolations } from './support/a11y'
import { signIn } from './support/demo'

const KEY = 'ERP'
// As long as the server's own.
const ID = '0198f3c2-7b1e-7d4a-9c55-3f0a1b2c3d4e'

// A server error's request ID on screen, to find it in the logs (UI-FBK-17). Only the list's own
// request fails: not its export's, nor the filters' options.
test("a list's server error shows its reference, whole at 320px", async ({ page }) => {
  await signIn(page, 'liam')
  await page.route(
    (url) => url.pathname === `/api/projects/${KEY}/tasks`,
    (route) =>
      route.fulfill({
        status: 500,
        json: {
          code: 'internal_error',
          message: 'Something went wrong.',
          details: {},
          request_id: ID,
        },
      }),
  )

  await page.goto(`/acme/projects/${KEY}/tasks/backlog`)

  await expect(page.getByText("Couldn't load the tasks")).toBeVisible()
  await expect(page.getByText(`Reference: ${ID}`)).toBeVisible()
  await expectNoA11yViolations(page)

  await page.setViewportSize({ width: 320, height: 720 })
  await expect(page.getByText(`Reference: ${ID}`)).toBeVisible()
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBe(0)
})

/** A promise nobody catches, as a bug in a handler makes. */
const failUnhandled = (page: Page) =>
  page.evaluate(() => void setTimeout(() => void Promise.reject(new Error('e2e: unhandled'))))
const unhandled = (page: Page) =>
  page.getByRole('alert').filter({ hasText: 'Something went wrong. Reload the page' })

test('an unhandled error stays in view on a scrolled page, covering nothing that has focus', async ({
  page,
}) => {
  await signIn(page, 'liam')
  await page.setViewportSize({ width: 1024, height: 480 })
  await page.goto('/account')
  await expect(page.getByRole('heading', { name: 'Sessions' })).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100)

  await failUnhandled(page)

  await expect(unhandled(page)).toBeInViewport({ ratio: 1 })
  await expectNoA11yViolations(page)
  await expectFocusNotObscured(page)
  await unhandled(page).getByRole('button', { name: 'Dismiss alert' }).click()
  await expect(unhandled(page)).toHaveCount(0)
})

test('an unhandled error shows in the open dialog, usable there, and stays once it closes', async ({
  page,
}) => {
  await signIn(page, 'liam')
  await page.setViewportSize({ width: 1024, height: 480 })
  await page.goto(`/acme/projects/${KEY}/tasks/backlog`)
  await page.getByRole('button', { name: 'New task' }).click()
  const dialog = page.getByRole('dialog')
  const title = dialog.getByRole('textbox', { name: 'Title', exact: true })
  await expect(title).toBeFocused()

  await failUnhandled(page)

  const alert = unhandled(dialog.page())
  await expect(dialog.getByRole('alert')).toBeInViewport({ ratio: 1 })
  await expect(title).toBeFocused()
  await expectNoA11yViolations(page)
  await expectFocusNotObscured(page)
  // A real click: it would hit the backdrop if the alert were behind the dialog.
  await alert.getByRole('button', { name: 'Dismiss alert' }).click()
  await expect(alert).toHaveCount(0)

  await failUnhandled(page)
  await expect(dialog.getByRole('alert')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(alert).toBeInViewport({ ratio: 1 })
  // What had focus went with the dialog, so Dismiss goes to the page's heading.
  await alert.getByRole('button', { name: 'Dismiss alert' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
})

test("an unhandled error doesn't cover the control that has focus as it comes", async ({
  page,
}) => {
  await signIn(page, 'liam')
  await page.setViewportSize({ width: 1024, height: 480 })
  await page.goto(`/acme/projects/${KEY}/tasks/backlog`)
  await page.getByRole('button', { name: 'New task' }).click()
  const dialog = page.getByRole('dialog')
  const create = dialog.getByRole('button', { name: 'Create task' })
  // The dialog is taller than the window, and its last button is at the bottom edge.
  await create.focus()

  await failUnhandled(page)

  await expect(dialog.getByRole('alert')).toBeInViewport({ ratio: 1 })
  await expect(create).toBeFocused()
  // Nothing is drawn over it.
  await expect
    .poll(() =>
      create.evaluate((button) => {
        const { left, top, width, height } = button.getBoundingClientRect()
        const hit = document.elementFromPoint(left + width / 2, top + height / 2)
        return button.contains(hit)
      }),
    )
    .toBe(true)
})
