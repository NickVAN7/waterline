import { expect, test } from '@playwright/test'

import { expectFocusNotObscured, expectNoA11yViolations } from './support/a11y'
import { signIn } from './support/demo'
import { expectOnlyTokenColors } from './support/theme'

// Deleting and restoring a tree (build plan Slice 2, "End-to-end tests"; S2-C21, design-doc §9,
// DL-287 to DL-291). In Globex's INV, which the tree tests don't count (DL-87); each theme run
// deletes its own pair, named by the run, so the two never meet in the trash.
const KEY = 'INV'

test('an admin deletes a requirement with its child, and restores both from Trash', async ({
  page,
}, testInfo) => {
  await signIn(page, 'ivan')
  const origin = { Origin: new URL(page.url()).origin }
  const stamp = `${testInfo.project.name} ${Date.now()}`
  const create = async (title: string, parent_id?: string) => {
    const response = await page.request.post(`/api/projects/${KEY}/requirements`, {
      headers: origin,
      data: { title, description_md: '', ...(parent_id ? { parent_id } : {}) },
    })
    expect(response.status()).toBe(201)
    return (await response.json()) as { id: string; number: number }
  }
  const parent = await create(`Card refunds ${stamp}`)
  const child = await create(`Partial refunds ${stamp}`, parent.id)
  const parentId = `${KEY}-RQ-${parent.number}`

  // Delete, from the keyboard through the Actions menu (DL-326): the dialog starts on Cancel, and
  // asks about the child.
  await page.goto(`/globex/projects/${KEY}/requirements/${parent.number}`)
  await page.getByRole('button', { name: 'Actions', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menu')).toBeFocused()
  // Delete… is the menu's last item, after a separator.
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: `Delete ${parentId}?` })
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await dialog.getByRole('radio', { name: 'Delete them too' }).check()
  await expect(dialog).toContainText(
    'Any pending approval request on it and on its children is cancelled.',
  )
  await expectNoA11yViolations(page)
  await expectOnlyTokenColors(page, 'dialog[open]')
  await dialog.getByRole('button', { name: 'Delete requirement' }).click()

  // The tree, saying where it went, focus on its h1.
  await expect(page).toHaveURL(`/globex/projects/${KEY}/requirements`)
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  await expect(page.getByText(`${parentId} moved to Trash.`)).toBeVisible()
  // Said once: the entry no longer carries it, so a reload of the tree doesn't say it again.
  expect(await page.evaluate(() => (history.state as { deleted?: string }).deleted)).toBeUndefined()
  const gone = await page.request.get(`/api/projects/${KEY}/requirements/${child.number}`)
  expect(gone.status()).toBe(404)

  // Trash, linked from the Requirements header (not the navigation, DL-350), filtered to
  // requirements, lists both; Restore brings both back.
  await expect(
    page.getByRole('navigation', { name: 'Project' }).getByRole('link', { name: 'Trash' }),
  ).toHaveCount(0)
  await page.getByRole('main').getByRole('link', { name: 'Trash', exact: true }).click()
  await expect(page).toHaveURL(`/globex/projects/${KEY}/trash?type=requirement`)
  await expect(page.getByRole('combobox', { name: 'Type' })).toHaveValue('requirement')
  const rows = page.getByRole('row').filter({ hasText: stamp })
  await expect(rows).toHaveCount(2)
  await expectNoA11yViolations(page)
  await expectOnlyTokenColors(page, 'main')
  await page.getByRole('button', { name: `Restore ${parentId}` }).click()
  await expect(page.getByText(`Restored ${parentId}.`)).toBeVisible()
  await expect(rows).toHaveCount(0)
  await expectFocusNotObscured(page)

  await page.getByRole('link', { name: `Open ${parentId}` }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Card refunds ${stamp}`)
  const back = await page.request.get(`/api/projects/${KEY}/requirements/${child.number}`)
  expect(((await back.json()) as { parent_id: string }).parent_id).toBe(parent.id)
})

// Deleting a requirement with tasks (build plan S3-C25, DL-440, design-doc §9): its Tasks tab lists
// them; the delete dialog asks about them, with their count; deleted with it, they're in Trash,
// and a task restored alone opens on its page, its requirement still named, "Deleted".
test('an admin deletes a requirement with its tasks, and restores one task', async ({
  page,
}, testInfo) => {
  await signIn(page, 'ivan')
  const origin = { Origin: new URL(page.url()).origin }
  const stamp = `${testInfo.project.name} ${Date.now()}`
  const made = await page.request.post(`/api/projects/${KEY}/requirements`, {
    headers: origin,
    data: { title: `Vendor sync ${stamp}`, description_md: '' },
  })
  expect(made.status()).toBe(201)
  const requirement = (await made.json()) as { id: string; number: number }
  const task = async (title: string) => {
    const response = await page.request.post(`/api/projects/${KEY}/tasks`, {
      headers: origin,
      data: { title, requirement_id: requirement.id },
    })
    expect(response.status()).toBe(201)
    return ((await response.json()) as { number: number }).number
  }
  const first = await task(`Map vendor fields ${stamp}`)
  await task(`Load vendors ${stamp}`)
  const requirementId = `${KEY}-RQ-${requirement.number}`
  const taskId = `${KEY}-TA-${first}`

  // Its Tasks tab (DL-440): both, none done.
  await page.goto(`/globex/projects/${KEY}/requirements/${requirement.number}`)
  await page.getByRole('tab', { name: 'Tasks' }).click()
  const tab = page.getByRole('tabpanel')
  await expect(tab.getByRole('link', { name: taskId })).toBeVisible()
  await expect(tab.getByText('0 of 2 done')).toBeVisible()
  await expectNoA11yViolations(page)

  // Delete…, its tasks deleted too.
  await page.getByRole('button', { name: 'Actions', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Delete…' }).click()
  const dialog = page.getByRole('dialog', { name: `Delete ${requirementId}?` })
  const tasks = dialog.getByRole('group', { name: 'Its tasks (2)' })
  await expect(tasks.getByRole('radio', { name: 'Keep them, without a requirement' })).toBeChecked()
  await tasks.getByRole('radio', { name: 'Delete them too' }).check()
  await expectNoA11yViolations(page)
  await dialog.getByRole('button', { name: 'Delete requirement' }).click()
  await expect(page.getByText(`${requirementId} moved to Trash.`)).toBeVisible()

  // Trash lists all three; the task restored alone opens on its page.
  await page.goto(`/globex/projects/${KEY}/trash`)
  await expect(page.getByRole('row').filter({ hasText: stamp })).toHaveCount(3)
  await page.getByRole('button', { name: `Restore ${taskId}` }).click()
  await expect(page.getByText(`Restored ${taskId}.`)).toBeVisible()
  await page.getByRole('link', { name: `Open ${taskId}` }).click()
  await expect(page).toHaveURL(`/globex/projects/${KEY}/tasks/${first}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Map vendor fields ${stamp}`)
  // Still its requirement, in the trash (DL-413, DL-438), in More details (R16.2's pick (b)).
  await page.getByRole('main').getByText('More details').click()
  await expect(page.getByRole('main').getByText('Deleted', { exact: true })).toBeVisible()
})

// Deleting a task from the backlog's side panel (R17.2, DL-287): Actions → Delete…, the list says
// where it went with a link to Trash filtered to tasks, and Restore brings it back.
test('an admin deletes a task, finds it in Trash, and restores it', async ({ page }, testInfo) => {
  await signIn(page, 'ivan')
  const origin = { Origin: new URL(page.url()).origin }
  const title = `Reconcile vendors ${testInfo.project.name} ${Date.now()}`
  const made = await page.request.post(`/api/projects/${KEY}/tasks`, {
    headers: origin,
    data: { title },
  })
  expect(made.status()).toBe(201)
  const number = ((await made.json()) as { number: number }).number
  const taskId = `${KEY}-TA-${number}`

  await page.goto(`/globex/projects/${KEY}/tasks/backlog?open=TA-${number}`)
  await page.getByRole('button', { name: 'Actions', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Delete…' }).click()
  const dialog = page.getByRole('dialog', { name: `Delete ${taskId}?` })
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await expectNoA11yViolations(page)
  await dialog.getByRole('button', { name: 'Delete task' }).click()

  await expect(page.getByText(`${taskId} moved to Trash.`)).toBeVisible()
  await expect(page.getByRole('dialog', { name: title })).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()

  await page.getByRole('main').getByRole('link', { name: 'Open Trash' }).click()
  await expect(page).toHaveURL(`/globex/projects/${KEY}/trash?type=task`)
  await page.getByRole('button', { name: `Restore ${taskId}` }).click()
  await expect(page.getByText(`Restored ${taskId}.`)).toBeVisible()
  await expectFocusNotObscured(page)
})
