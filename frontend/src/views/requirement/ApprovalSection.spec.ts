import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { client } from '@/api/client'
import type { components } from '@/api/schema'
import { VARIANTS } from '@/components/Button.vue'
import { ANNOUNCE_DELAY_MS } from '@/composables/useAnnouncer'
import { expectNoA11yViolations } from '@/test/a11y'
import { failed, ok, validationFailed } from '@/test/api'
import { stubDialog } from '@/test/overlay'
import { choosePerson, typeInPicker } from '@/test/picker'
import { requirementRead } from '@/test/requirements'

import ApprovalSection from './ApprovalSection.vue'

type Requirement = components['schemas']['RequirementRead']
type Request = components['schemas']['ApprovalRequestRead']
type Row = components['schemas']['ApprovalRead']
type Member = components['schemas']['MemberCandidate']
type Action = components['schemas']['Action']

const LIST = '/api/projects/{key}/requirements/{number}/approval-requests'
const READ = '/api/approval-requests/{request_id}'
const CANDIDATES = '/api/projects/{key}/approver-candidates'

const ADMIN: Action[] = [
  'approval_request.create',
  'requirement.approve_manually',
  'requirement.update',
]

function requirement(overrides: Partial<Requirement> = {}): Requirement {
  return { ...requirementRead(7, 'Refunds'), allowed_actions: ADMIN, ...overrides }
}

function row(id: string, name: string, overrides: Partial<Row> = {}): Row {
  return {
    id: `row-${id}`,
    approver_id: id,
    approver_name: name,
    approver_email: `${id.slice(2)}@example.test`,
    approver_is_active: true,
    decision: 'pending',
    comment: null,
    decided_at: null,
    ...overrides,
  }
}

function request(overrides: Partial<Request> = {}): Request {
  return {
    id: 'req-1',
    status: 'pending',
    requirement_revision_id: 'rev-2',
    revision_number: 2,
    note: 'Before the October release',
    requested_by_id: 'u-ada',
    requested_by_name: 'Ada Admin',
    requested_by_is_active: true,
    created_at: '2026-11-03T14:30:00Z',
    completed_at: null,
    newer_revision_exists: false,
    flagged: false,
    approvals: [row('u-vera', 'Vera Viewer')],
    allowed_actions: ['approval_request.cancel'],
    ...overrides,
  }
}

function member(id: string, name: string): Member {
  return {
    user_id: id,
    email: `${name.split(' ')[0]!.toLowerCase()}@harbor.example`,
    username: id,
    name,
  }
}

const MEMBERS_LIST = [member('u-vera', 'Vera Viewer'), member('u-max', 'Max Member')]

type Options = { params?: { query?: { user_id?: string[] } } }
// The approver candidates the server answers: a `user_id` filter keeps only those it names (DL-422).
const candidates = (people: Member[], options?: Options) => {
  const ids = options?.params?.query?.user_id
  const items = ids ? people.filter((p) => ids.includes(p.user_id)) : people
  return ok({ items, total: items.length, limit: 20, offset: 0 })
}
const ADD = 'request-approval-add'
// The approvers the dialog lists, by name.
const listed = () =>
  [...document.querySelectorAll('#request-approval-approver_ids > ul > li')].map((li) =>
    li
      .textContent!.replace(/\s+/g, ' ')
      .replace(/\s*Remove$/, '')
      .trim(),
  )

function mountSection(
  shown: Requirement,
  latest: Request | null,
  { members = MEMBERS_LIST, listFails = false, requirementReloads = true } = {},
) {
  const get = vi
    .spyOn(client, 'GET')
    .mockImplementation(((path: string, options?: Options) =>
      Promise.resolve(
        path === LIST
          ? listFails
            ? failed(500, { code: 'internal_error', message: 'Boom', details: {} })
            : ok({ items: latest ? [latest] : [], total: latest ? 1 : 0, limit: 1, offset: 0 })
          : path === READ
            ? ok(latest)
            : path === CANDIDATES
              ? candidates(members, options)
              : failed(404, { code: 'not_found', message: 'Not found', details: {} }),
      )) as never)
  const post = vi.spyOn(client, 'POST')
  const reloadPage = vi.fn(() => Promise.resolve())
  const reloadRequirement = vi.fn(() => Promise.resolve(requirementReloads))
  const wrapper = mount(ApprovalSection, {
    props: { projectKey: 'ERP', requirement: shown, reloadPage, reloadRequirement },
    global: { plugins: [PrimeVue] },
    attachTo: document.body,
  })
  return { wrapper, get, post, reloadPage, reloadRequirement }
}

// The section's own buttons, not those of its dialogs (closed, still in the page).
const buttons = () => [...document.querySelectorAll('button')].filter((b) => !b.closest('dialog'))
// Each detail as "Term: value".
const details = () =>
  [...document.querySelectorAll('dl > div')].map(
    (d) =>
      `${d.querySelector('dt')!.textContent!.trim()} ${d.querySelector('dd')!.textContent!.replace(/\s+/g, ' ').trim()}`,
  )
const button = (name: string) =>
  buttons().find((b) => (b.getAttribute('aria-label') ?? b.textContent!.trim()) === name)
// A real click focuses the button first, so a dialog it opens has it to return focus to.
function press(name: string) {
  const found = button(name)!
  found.focus()
  found.click()
}
const dialogOpen = () => document.querySelector('dialog[open]')
const text = () => document.body.textContent!.replace(/\s+/g, ' ')
const heading = () => document.querySelector('h2')!
// The hint under the buttons (R0j.4): a line led by an icon, outside the closed dialogs.
const hints = () =>
  [...document.querySelectorAll('section p:has(> svg)')].filter((p) => !p.closest('dialog'))
const alertText = () => document.querySelector('[role=alert]')!.textContent!
const answering = (latest: Request | null) =>
  ((path: string, options?: Options) =>
    Promise.resolve(
      path === LIST
        ? ok({ items: latest ? [latest] : [], total: latest ? 1 : 0, limit: 1, offset: 0 })
        : path === READ
          ? ok(latest)
          : candidates(MEMBERS_LIST, options),
    )) as never

const confirmButton = (name: string) =>
  [...dialogOpen()!.querySelectorAll('button')].find((b) => b.textContent!.trim() === name)!
async function confirmIt(name: string) {
  const dialog = dialogOpen()!
  ;[...dialog.querySelectorAll('button')].find((b) => b.textContent!.trim() === name)!.click()
  await flushPromises()
}

beforeEach(() => stubDialog())
afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  vi.useRealTimers()
})
enableAutoUnmount(afterEach)

describe('ApprovalSection', () => {
  it.each([
    ['a pending request', request(), true],
    ['a decided request', request({ status: 'approved', allowed_actions: [] }), false],
    ['no request', null, false],
  ] as const)(
    'tells the tree whether it awaits approval, with %s (Q12b)',
    async (_, latest, pending) => {
      const { wrapper } = mountSection(requirement(), latest)
      await flushPromises()

      expect(wrapper.emitted('awaiting')).toEqual([[pending]])
    },
  )

  it('says no approval was requested, and offers Request approval to an admin', async () => {
    mountSection(requirement(), null)
    await flushPromises()

    expect(text()).toContain('No approval has been requested.')
    expect(button('Request approval')).toBeDefined()
    expect(button('Approve by hand')).toBeDefined()
    await expectNoA11yViolations(document.body)
  })

  it('offers no action the server leaves out (a viewer)', async () => {
    mountSection(requirement({ allowed_actions: [] }), request({ allowed_actions: [] }))
    await flushPromises()

    expect(['Request approval', 'Cancel request', 'Approve by hand'].map(button)).toEqual([
      undefined,
      undefined,
      undefined,
    ])
  })

  it('shows the latest request: status, revision, requester, note, and each decision', async () => {
    const latest = request({
      status: 'rejected',
      approvals: [
        row('u-vera', 'Vera Viewer', {
          decision: 'rejected',
          comment: 'Totals are wrong',
          decided_at: '2026-11-04T09:00:00Z',
        }),
        row('u-max', 'Max Member', { approver_is_active: false, decision: 'approved' }),
      ],
    })
    mountSection(requirement(), latest)
    await flushPromises()

    expect(details()).toContain('Latest request Rejected')
    expect(details()).toContain('Revision 2')
    expect(details().find((d) => d.startsWith('Requested by '))).toMatch(
      /^Requested by Ada Admin .+/,
    )
    expect(details()).toContain('Note Before the October release')
    const approvers = [...document.querySelectorAll('li')].map((li) =>
      li.textContent!.replace(/\s+/g, ' ').trim(),
    )
    // textContent runs the name, badges, and date together.
    expect(approvers[0]).toMatch(/^Vera ViewerDecision: Rejected.+2026.*Totals are wrong$/)
    expect(approvers[1]).toBe('Max MemberDeactivatedDecision: Approved')
    await expectNoA11yViolations(document.body)
  })

  it('names the revision last approved (DL-280)', async () => {
    mountSection(
      requirement({ approved_revision_number: 3, approved_at: '2026-11-02T10:00:00Z' }),
      null,
    )
    await flushPromises()

    expect(text()).toMatch(/Last approved: revision 3, .+\./)
  })

  it('warns while a pending request is on an older revision, and not once decided', async () => {
    mountSection(requirement(), request({ newer_revision_exists: true }))
    await flushPromises()
    expect(text()).toContain('Approvers decide on revision 2')

    document.body.innerHTML = ''
    vi.restoreAllMocks()
    mountSection(requirement(), request({ status: 'approved', newer_revision_exists: true }))
    await flushPromises()
    expect(text()).not.toContain('Approvers decide on revision 2')
  })

  it('blocks Request approval while one is pending, with its reason tied to it', async () => {
    mountSection(requirement(), request())
    await flushPromises()

    const requestButton = button('Request approval')!
    expect(requestButton.getAttribute('aria-disabled')).toBe('true')
    const reason = document.getElementById(requestButton.getAttribute('aria-describedby')!)!
    expect(reason.textContent).toContain('A request is pending')
    requestButton.click()
    await flushPromises()
    expect(dialogOpen()).toBeNull()
  })

  // Bug: a rejected requirement's approval actions hidden with no reason, or still taken (R16.7,
  // owner Dec 18: shown blocked with the reason, UI-TOK-10; the server refuses them anyway).
  it.each(['Request approval', 'Approve by hand'])(
    'blocks %s on a rejected requirement, saying why',
    async (name) => {
      mountSection(requirement({ status: 'rejected' }), null)
      await flushPromises()

      const blocked = button(name)!
      expect(blocked.getAttribute('aria-disabled')).toBe('true')
      expect(
        document.getElementById(blocked.getAttribute('aria-describedby')!)!.textContent,
      ).toContain("A rejected requirement can't be approved: change its status first.")
      blocked.click()
      await flushPromises()
      expect(dialogOpen()).toBeNull()
      expect(document.querySelector('[role=alertdialog]')).toBeNull()
    },
  )

  // R0j.4. Bug: the reason as plain text beside the button, read as one more control.
  it('the hint shows while a request is pending', async () => {
    mountSection(requirement(), request())
    await flushPromises()

    expect(hints().map((p) => p.textContent!.trim())).toEqual([
      'A request is pending: cancel it to request approval again.',
    ])
    const [hint] = hints()
    expect([...hint!.classList]).toEqual(expect.arrayContaining(['text-sm', 'text-text-muted']))
    expect(hint!.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true')
    expect(button('Request approval')!.getAttribute('aria-describedby')).toBe(hint!.id)
    await expectNoA11yViolations(document.body)
  })

  // Bug: the hint left behind once its cause is gone.
  it("none once it's decided", async () => {
    const r = requirement()
    const { wrapper, get } = mountSection(r, request())
    await flushPromises()
    expect(hints()).toHaveLength(1)
    get.mockImplementation(
      answering(
        request({
          status: 'approved',
          completed_at: '2026-11-04T09:00:00Z',
          approvals: [row('u-vera', 'Vera Viewer', { decision: 'approved' })],
          allowed_actions: [],
        }),
      ),
    )

    await wrapper.setProps({ requirement: { ...r, version: r.version + 1 } })
    await flushPromises()

    expect(hints()).toEqual([])
    expect(text()).not.toContain('A request is pending')
    expect(button('Request approval')!.hasAttribute('aria-describedby')).toBe(false)
  })

  // Bug: a sentence per blocked button, or the pending one shown beside it.
  it('a rejected requirement says why, once', async () => {
    mountSection(requirement({ status: 'rejected' }), request())
    await flushPromises()

    expect(hints().map((p) => p.textContent!.trim())).toEqual([
      "A rejected requirement can't be approved: change its status first.",
    ])
    expect(
      ['Request approval', 'Approve by hand'].map((name) =>
        button(name)!.getAttribute('aria-describedby'),
      ),
    ).toEqual([hints()[0]!.id, hints()[0]!.id])
  })

  it('keeps Cancel request on a rejected requirement with a request pending, the rest blocked', async () => {
    mountSection(requirement({ status: 'rejected' }), request({ flagged: true }))
    await flushPromises()

    expect(order()).toEqual(['Cancel request', 'Approve by hand'])
    expect(button('Cancel request')!.hasAttribute('aria-disabled')).toBe(false)
    expect(button('Approve by hand')!.getAttribute('aria-disabled')).toBe('true')
    expect(text()).toContain("A rejected requirement can't be approved: change its status first.")
  })

  it.each([
    [
      'approved, not edited since',
      { status: 'approved', approved_revision_id: 'r1', current_revision_id: 'r1' },
      'Re-open approval',
    ],
    [
      '"Approved · modified"',
      { status: 'approved', approved_revision_id: 'r1', current_revision_id: 'r2' },
      'Request approval',
    ],
    ['draft', { status: 'draft' }, 'Request approval'],
  ] as const)('offers %s as %s (DL-195)', async (_case, state, label) => {
    mountSection(requirement(state as Partial<Requirement>), null)
    await flushPromises()

    expect(button(label)).toBeDefined()
  })

  it('requests approval from the people added, with the note, and shows the new request', async () => {
    const { post, get } = mountSection(requirement(), null)
    await flushPromises()
    button('Request approval')!.click()
    await flushPromises()
    expect(listed()).toEqual([])
    expect(dialogOpen()!.textContent).toContain('No approvers yet.')

    await choosePerson(ADD, 'max', 'Max Member')

    expect(get).toHaveBeenCalledWith(CANDIDATES, {
      params: { path: { key: 'ERP' }, query: { limit: 20, offset: 0, q: 'max' } },
    })
    expect(listed()).toEqual(['Max Member (max@harbor.example)'])
    // The picker is empty again, for the next one.
    expect((document.getElementById(ADD) as HTMLInputElement).value).toBe('')
    await expectNoA11yViolations(document.body)
    const note = document.getElementById('request-approval-note') as HTMLInputElement
    note.value = 'Please check totals'
    note.dispatchEvent(new Event('input'))
    post.mockResolvedValue(ok(request({ approvals: [row('u-max', 'Max Member')] }), 201))
    dialogOpen()!.querySelector('form')!.requestSubmit()
    await flushPromises()

    expect(post).toHaveBeenCalledWith(LIST, {
      params: { path: { key: 'ERP', number: 7 } },
      body: { approver_ids: ['u-max'], note: 'Please check totals' },
    })
    expect(dialogOpen()).toBeNull()
    expect(details()).toContain('Latest request Awaiting approval')
  })

  it('offers only those not listed yet, and Remove takes one off, focus on the next Remove', async () => {
    mountSection(requirement(), null)
    await flushPromises()
    button('Request approval')!.click()
    await flushPromises()
    await choosePerson(ADD, 'v', 'Vera Viewer')
    await choosePerson(ADD, 'm', 'Max Member')
    expect(listed()).toEqual([
      'Vera Viewer (vera@harbor.example)',
      'Max Member (max@harbor.example)',
    ])

    await typeInPicker(ADD, 'a')
    // Bug: someone listed offered again, and named twice in the request.
    expect(dialogOpen()!.querySelectorAll('[role="option"]')).toHaveLength(1)
    expect(dialogOpen()!.querySelector('[role="option"]')!.textContent).toBe('No one found.')

    const remove = dialogOpen()!.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove Vera Viewer (vera@harbor.example)"]',
    )!
    expect(remove.textContent!.trim()).toBe('Remove')
    remove.click()
    await flushPromises()

    expect(listed()).toEqual(['Max Member (max@harbor.example)'])
    // Not the picker, whose list would open (DL-137).
    expect(document.activeElement?.getAttribute('aria-label')).toBe(
      'Remove Max Member (max@harbor.example)',
    )
    expect(text()).toContain('Vera Viewer removed.')
    ;(document.activeElement as HTMLButtonElement).click()
    await flushPromises()

    expect(listed()).toEqual([])
    // The group, not the picker, whose list would open on focus.
    expect(document.activeElement).toBe(document.getElementById('request-approval-approver_ids'))
  })

  // The button that opened the dialog goes as the request is made: focus lands on the blocked
  // Request approval, whose reason is read with it. Bug: focus left on the heading, or on <body>.
  it('moves focus to the blocked Request approval once a request is made', async () => {
    const { post } = mountSection(requirement(), null)
    await flushPromises()
    press('Request approval')
    await flushPromises()
    await choosePerson(ADD, 'vera', 'Vera Viewer')
    post.mockResolvedValue(ok(request(), 201))
    dialogOpen()!.querySelector('form')!.requestSubmit()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve))
    await flushPromises()

    const blocked = button('Request approval')!
    expect(blocked.getAttribute('aria-disabled')).toBe('true')
    expect(document.activeElement).toBe(blocked)
  })

  it('asks for an approver before sending, at the list', async () => {
    const { post } = mountSection(requirement(), null)
    await flushPromises()
    button('Request approval')!.click()
    await flushPromises()

    dialogOpen()!.querySelector('form')!.requestSubmit()
    await flushPromises()

    expect(post).not.toHaveBeenCalled()
    const group = document.getElementById('request-approval-approver_ids')!
    expect(document.activeElement).toBe(group)
    expect(group.getAttribute('aria-invalid')).toBe('true')
    // The error is one of what the group says (the no-criteria warning may be another, DL-384).
    const said = group
      .getAttribute('aria-describedby')!
      .split(' ')
      .map((id) => document.getElementById(id)!.textContent)
    // The error first, before any note (UI-FRM-6). Bug: "You can still go ahead" read first.
    expect(said[0]).toContain('Choose at least one approver.')
  })

  it('shows a refused approver under the list (422 on approver_ids)', async () => {
    const { post } = mountSection(requirement(), null)
    await flushPromises()
    button('Request approval')!.click()
    await flushPromises()
    await choosePerson(ADD, 'vera', 'Vera Viewer')
    post.mockResolvedValue(
      validationFailed([
        {
          loc: ['body', 'approver_ids'],
          message: 'This account is deactivated.',
          type: 'account_inactive',
        },
      ]),
    )
    dialogOpen()!.querySelector('form')!.requestSubmit()
    await flushPromises()

    const group = document.getElementById('request-approval-approver_ids')!
    expect(document.activeElement).toBe(group)
    expect(group.textContent).toContain('This account is deactivated.')
  })

  it("says why at the list when the earlier approvers can't be checked, and Try again checks them", async () => {
    const rejected = request({
      status: 'rejected',
      allowed_actions: [],
      approvals: [row('u-vera', 'Vera Viewer', { decision: 'rejected' })],
    })
    const { get } = mountSection(requirement(), rejected)
    await flushPromises()
    get.mockImplementation(((path: string) =>
      Promise.resolve(
        path === CANDIDATES
          ? failed(500, { code: 'internal_error', message: 'Boom', details: {} })
          : ok({ items: [rejected], total: 1, limit: 1, offset: 0 }),
      )) as never)
    button('Request approval')!.click()
    await flushPromises()
    expect(dialogOpen()!.textContent).toContain("Couldn't check the earlier approvers.")
    // Bug: someone added unseen, or the earlier approvers lost, while the check has failed.
    expect(document.getElementById(ADD)).toBeNull()
    const retry = [...dialogOpen()!.querySelectorAll('button')].find(
      (b) => b.textContent!.trim() === 'Try again',
    )!
    expect(document.activeElement).toBe(retry)

    get.mockImplementation(answering(rejected))
    retry.click()
    await flushPromises()

    expect(listed()).toEqual(['Vera Viewer (vera@harbor.example)'])
    expect(document.activeElement).toBe(document.getElementById('request-approval-approver_ids'))
  })

  it('pre-fills after a rejection with the same approvers, naming anyone left out (DL-282)', async () => {
    mountSection(
      requirement(),
      request({
        status: 'rejected',
        allowed_actions: [],
        approvals: [
          row('u-vera', 'Vera Viewer', { decision: 'rejected' }),
          row('u-gone', 'Gus Gone', { decision: 'approved' }),
          row('u-old', 'Olga Old', { decision: 'replaced' }),
        ],
      }),
    )
    await flushPromises()
    button('Request approval')!.click()
    await flushPromises()

    expect(listed()).toEqual(['Vera Viewer (vera@harbor.example)'])
    const leftOut = document.getElementById('request-approval-dropped')!
    expect(leftOut.textContent).toContain(
      'Left out, as they can no longer be named: Gus Gone (gone@example.test).',
    )
    // Read as focus lands on the group (DL-118).
    const group = document.getElementById('request-approval-approver_ids')!
    expect(document.activeElement).toBe(group)
    expect(group.getAttribute('aria-describedby')!.split(' ')).toContain('request-approval-dropped')
  })

  it('cancels a request once confirmed, and shows it cancelled', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { post } = mountSection(requirement(), request())
    await flushPromises()
    post.mockResolvedValue(ok(request({ status: 'cancelled', allowed_actions: [] })))

    press('Cancel request')
    await flushPromises()
    await expectNoA11yViolations(document.body)
    await confirmIt('Cancel request')
    await vi.advanceTimersByTimeAsync(ANNOUNCE_DELAY_MS)

    expect(post).toHaveBeenCalledWith('/api/approval-requests/{request_id}/cancel', {
      params: { path: { request_id: 'req-1' } },
    })
    expect(details()).toContain('Latest request Cancelled')
    expect(text()).toContain('Request cancelled.')
    expect(button('Cancel request')).toBeUndefined()
    // Cancel request went with its own action: the section's heading takes focus.
    expect(document.activeElement).toBe(heading())
  })

  it("says a request no longer pending can't be cancelled, and shows where it stands", async () => {
    const { post, get } = mountSection(requirement(), request())
    await flushPromises()
    post.mockResolvedValue(
      validationFailed([
        {
          loc: ['path', 'id'],
          message: "This approval request isn't pending.",
          type: 'not_pending',
        },
      ]),
    )
    get.mockImplementation(((path: string) =>
      Promise.resolve(
        path === LIST
          ? ok({ items: [request()], total: 1, limit: 1, offset: 0 })
          : ok(request({ status: 'approved', allowed_actions: [] })),
      )) as never)

    press('Cancel request')
    await flushPromises()
    await confirmIt('Cancel request')

    expect(document.querySelector('[role=alert]')!.textContent).toContain(
      "This request isn't pending any more.",
    )
    expect(details()).toContain('Latest request Approved')
  })

  it('shows a flagged request with Re-request, which cancels and opens the dialog pre-filled (DL-281)', async () => {
    const flagged = request({
      flagged: true,
      approvals: [row('u-vera', 'Vera Viewer'), row('u-gone', 'Gus Gone')],
    })
    const { post } = mountSection(requirement(), flagged)
    await flushPromises()

    expect(text()).toContain('An approver no longer has access')
    expect(button('Request approval')).toBeUndefined()
    post.mockResolvedValue(
      ok({ ...flagged, status: 'cancelled', flagged: false, allowed_actions: [] }),
    )
    button('Re-request')!.click()
    await flushPromises()

    expect(post).toHaveBeenCalledWith('/api/approval-requests/{request_id}/cancel', {
      params: { path: { request_id: 'req-1' } },
    })
    expect(listed()).toEqual(['Vera Viewer (vera@harbor.example)'])
    expect(dialogOpen()!.textContent).toContain(
      'Left out, as they can no longer be named: Gus Gone (gone@example.test).',
    )
    expect(dialogOpen()!.textContent).toContain('The earlier request is cancelled.')
    // Read as focus enters the list (DL-118).
    const note = [...dialogOpen()!.querySelectorAll('p')].find((el) =>
      el.textContent!.includes('The earlier request is cancelled.'),
    )!
    expect(
      document.getElementById('request-approval-approver_ids')!.getAttribute('aria-describedby'),
    ).toContain(note.id)
  })

  // F14 (DL-377): the next step is the one primary; Approve by hand a quiet action after a
  // divider; a blocked Request approval after what can be done. Bug: two primaries, Approve by
  // hand as loud as the normal flow, or the blocked button leading the row.
  const variantOf = (name: string) =>
    (Object.keys(VARIANTS) as (keyof typeof VARIANTS)[]).find((v) =>
      button(name)!.className.includes(VARIANTS[v]),
    )
  const order = () =>
    buttons()
      .map((b) => b.textContent!.trim())
      .filter((t) =>
        ['Request approval', 'Re-request', 'Cancel request', 'Approve by hand'].includes(t),
      )
  const divider = () => document.querySelector('span[aria-hidden="true"].border-l')

  it('makes Request approval the primary, with Approve by hand outlined after a divider', async () => {
    mountSection(requirement(), null)
    await flushPromises()

    expect(order()).toEqual(['Request approval', 'Approve by hand'])
    expect(variantOf('Request approval')).toBe('primary')
    expect(variantOf('Approve by hand')).toBe('secondary')
    expect(divider()).not.toBeNull()
  })

  it('puts the blocked Request approval last while a request is pending, its reason on the line below', async () => {
    mountSection(requirement(), request())
    await flushPromises()

    expect(order()).toEqual(['Cancel request', 'Approve by hand', 'Request approval'])
    expect(variantOf('Cancel request')).toBe('secondary')
    expect(hints()).toHaveLength(1)
    const row = button('Request approval')!.parentElement!
    expect(row.contains(hints()[0]!)).toBe(false)
    expect(row.nextElementSibling).toBe(hints()[0])
  })

  it('makes Re-request the primary on a flagged request', async () => {
    mountSection(requirement(), request({ flagged: true }))
    await flushPromises()

    expect(order()).toEqual(['Re-request', 'Cancel request', 'Approve by hand'])
    expect(variantOf('Re-request')).toBe('primary')
  })

  it("leaves the primary to the approver's decision, Re-request secondary", async () => {
    mountSection(
      requirement(),
      request({ flagged: true, allowed_actions: ['approval_request.cancel', 'approval.decide'] }),
    )
    await flushPromises()

    expect(variantOf('Re-request')).toBe('secondary')
    expect(button('Approve')!.className).toContain(VARIANTS.primary)
  })

  // Names aren't unique, so each comes with their email, and a deactivated approver is marked
  // (traps: a confirmation that names people; TD-124). Bug: a name alone, or a deactivated
  // approver named as if active.
  it('names those Approve by hand goes past with their email, a deactivated one marked', async () => {
    mountSection(
      requirement(),
      request({
        approvals: [
          row('u-vera', 'Vera Viewer'),
          row('u-dee', 'Dee Gone', { approver_is_active: false }),
          row('u-max', 'Max Member', { decision: 'approved' }),
        ],
      }),
    )
    await flushPromises()

    press('Approve by hand')
    await flushPromises()

    expect(dialogOpen()!.textContent).toContain(
      'without a decision from Vera Viewer (vera@example.test), Dee Gone (dee@example.test, deactivated).',
    )
  })

  it('confirms Approve by hand in the primary tone when no request is pending', async () => {
    mountSection(requirement(), null)
    await flushPromises()

    press('Approve by hand')
    await flushPromises()
    expect(dialogOpen()!.textContent).not.toContain('The pending request is cancelled')
    expect(confirmButton('Approve').className).toContain(VARIANTS.primary)
  })

  it('approves by hand once confirmed, with the version, saying a pending request is cancelled', async () => {
    const { wrapper, post } = mountSection(requirement({ version: 4 }), request())
    await flushPromises()
    const saved = requirement({ status: 'approved', version: 5 })
    post.mockResolvedValue(ok(saved))

    press('Approve by hand')
    await flushPromises()
    // Bug: the approvers it goes past unnamed, or the risky path in the everyday tone (1b).
    expect(dialogOpen()!.textContent).toContain(
      'The pending request is cancelled, without a decision from Vera Viewer (vera@example.test).',
    )
    expect(confirmButton('Approve').className).toContain(VARIANTS.danger)
    await confirmIt('Approve')

    expect(post).toHaveBeenCalledWith('/api/projects/{key}/requirements/{number}/approve', {
      params: { path: { key: 'ERP', number: 7 } },
      body: { version: 4 },
    })
    expect(wrapper.emitted('changed')).toEqual([[saved]])
  })

  // DL-384: a warning, never a block. Bug: no word of the missing criteria, or a block.
  // Worded for an empty description as the page's note is (F11).
  const EMPTY = 'This requirement has no description, so it has no acceptance criteria.'
  const NO_HEADING = 'This requirement has no acceptance criteria: its description has no'
  const CRITERIA = '## Acceptance Criteria\n\n1. Refunds by card'
  // The warning in the open dialog: the only Alert there.
  const warningIn = (dialog: Element) => dialog.querySelectorAll('div[tabindex="-1"].border')
  const describedBy = (element: Element) =>
    (element.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .filter(Boolean)
      .map((id) => document.getElementById(id)!.textContent!.trim())

  async function openApproveByHand(md: string) {
    const { post } = mountSection(requirement({ description_md: md }), null)
    await flushPromises()
    post.mockResolvedValue(ok(requirement({ status: 'approved' })))
    press('Approve by hand')
    await flushPromises()
    return { post, shown: dialogOpen()! }
  }

  it.each([
    ['', EMPTY],
    ['## Context\n\nRefunds by card.', NO_HEADING],
  ])('Approve by hand on %j warns %j, after what it does, and still approves', async (md, said) => {
    const { post, shown } = await openApproveByHand(md)

    const [warning] = warningIn(shown)
    expect(warningIn(shown)).toHaveLength(1)
    expect(warning!.textContent).toContain(said)
    // Read as focus lands on Cancel: what the action does, then the warning. Bug: only the
    // warning read, never the consequence.
    const read = describedBy(document.activeElement!)
    expect(read).toHaveLength(2)
    expect(read[0]).toContain('This records you')
    expect(read[1]).toBe(warning!.textContent!.trim())
    // On the screen too, the consequence comes first.
    expect(warning!.previousElementSibling!.textContent).toContain('This records you')
    await expectNoA11yViolations(document.body)
    await confirmIt('Approve')

    expect(post).toHaveBeenCalledOnce()
  })

  it('Approve by hand with acceptance criteria shows no warning, and Cancel reads only what it does', async () => {
    const { post, shown } = await openApproveByHand(CRITERIA)

    expect(warningIn(shown)).toHaveLength(0)
    const read = describedBy(document.activeElement!)
    expect(read).toHaveLength(1)
    expect(read[0]).toContain('This records you')
    await confirmIt('Approve')

    expect(post).toHaveBeenCalledOnce()
  })

  async function openRequest(md: string) {
    mountSection(requirement({ description_md: md }), null)
    await flushPromises()
    button('Request approval')!.click()
    await flushPromises()
    return dialogOpen()!
  }
  const approverList = () => document.getElementById('request-approval-approver_ids')!
  const sendButton = (dialog: Element) =>
    [...dialog.querySelectorAll('button')].find(
      (b) => b.textContent!.trim() === 'Request approval',
    )!

  it.each([
    ['', EMPTY],
    ['## Context\n\nRefunds by card.', NO_HEADING],
  ])(
    'Request approval on %j warns %j, read as focus enters the list, never blocking',
    async (md, said) => {
      const shown = await openRequest(md)

      const [warning] = warningIn(shown)
      expect(warningIn(shown)).toHaveLength(1)
      expect(warning!.textContent).toContain(said)
      expect(describedBy(approverList())).toEqual([warning!.textContent!.trim()])
      expect(sendButton(shown).getAttribute('aria-disabled')).not.toBe('true')
    },
  )

  it('Request approval with acceptance criteria shows no warning', async () => {
    const shown = await openRequest(CRITERIA)

    expect(warningIn(shown)).toHaveLength(0)
    expect(approverList().getAttribute('aria-describedby')).toBeNull()
    expect(sendButton(shown).getAttribute('aria-disabled')).not.toBe('true')
  })

  it('a 409 on Approve by hand waits for the requirement to reload, then says so', async () => {
    const { post, reloadRequirement } = mountSection(requirement(), null)
    await flushPromises()
    post.mockResolvedValue(failed(409, { code: 'conflict', message: 'No', details: {} }))

    press('Approve by hand')
    await flushPromises()
    await confirmIt('Approve')

    expect(reloadRequirement).toHaveBeenCalledOnce()
    expect(alertText()).toContain('The page now shows the latest; approve it again')
  })

  // TD-123: the 409's advice is in the failed action's own verb. Bug: "approve it again" after a
  // failed Cancel request.
  it('a 409 on Cancel request says to cancel it again, not to approve it', async () => {
    const { post } = mountSection(requirement(), request())
    await flushPromises()
    post.mockResolvedValue(failed(409, { code: 'conflict', message: 'No', details: {} }))

    press('Cancel request')
    await flushPromises()
    await confirmIt('Cancel request')

    expect(alertText()).toContain('The page now shows the latest; cancel it again')
    expect(alertText()).not.toContain('approve')
  })

  // Bug: claiming the page shows the latest when its reload failed (UI-FBK-3).
  it("a 409 whose reload fails doesn't claim the page shows the latest", async () => {
    const { post } = mountSection(requirement(), null, { requirementReloads: false })
    await flushPromises()
    post.mockResolvedValue(failed(409, { code: 'conflict', message: 'No', details: {} }))

    press('Approve by hand')
    await flushPromises()
    await confirmIt('Approve')

    expect(alertText()).toContain("Couldn't approve the requirement.")
    expect(alertText()).not.toContain('The page now shows the latest')
  })

  // UI-FRM-7: the reload of what the user may do is awaited, the request's own included, before
  // focus is looked at. Bug: focus checked before the reload removed the button that held it.
  it('a 403 on Cancel request reloads the page and the request, then focuses the alert', async () => {
    const { post, get, reloadPage } = mountSection(requirement(), request())
    await flushPromises()
    post.mockResolvedValue(failed(403, { code: 'forbidden', message: 'No', details: {} }))
    get.mockImplementation(answering(request({ allowed_actions: [] })))

    press('Cancel request')
    await flushPromises()
    await confirmIt('Cancel request')

    expect(reloadPage).toHaveBeenCalledOnce()
    expect(button('Cancel request')).toBeUndefined()
    expect(alertText()).toContain("You don't have permission")
    expect(document.activeElement).toBe(document.querySelector('[role=alert]'))
  })

  it('dismissing a failure returns focus to the action that failed (UI-FBK-13)', async () => {
    const { post } = mountSection(requirement(), null)
    await flushPromises()
    post.mockResolvedValue(failed(500, { code: 'internal_error', message: 'Boom', details: {} }))
    press('Approve by hand')
    await flushPromises()
    await confirmIt('Approve')

    press('Dismiss alert')
    await flushPromises()

    expect(document.activeElement).toBe(button('Approve by hand'))
    // UI-FBK-13 (TD-129): the dismissal is said in the section's polite region.
    await vi.waitFor(() =>
      expect(
        [...document.querySelectorAll('[aria-live=polite]')].map((region) => region.textContent),
      ).toContain('Alert dismissed'),
    )
  })

  // DL-277 with S2-C20's review: an approval by hand cancels the pending request on the server, so
  // a new requirement read loads the request again. Bug: the section keeps a stale Cancel request.
  it('loads the request again when the requirement changes', async () => {
    const r = requirement()
    const { wrapper, get } = mountSection(r, request())
    await flushPromises()
    get.mockImplementation(answering(request({ status: 'cancelled', allowed_actions: [] })))

    await wrapper.setProps({ requirement: { ...r, version: r.version + 1 } })
    await flushPromises()

    expect(details()).toContain('Latest request Cancelled')
    expect(button('Cancel request')).toBeUndefined()
  })

  it('opens Re-request on the approver list while it checks, and keeps it there once checked (UI-FRM-14)', async () => {
    const rejected = request({
      status: 'rejected',
      allowed_actions: [],
      approvals: [row('u-vera', 'Vera Viewer', { decision: 'rejected' })],
    })
    const { get } = mountSection(requirement(), rejected)
    await flushPromises()
    let answer: (value: unknown) => void = () => undefined
    get.mockImplementation((() => new Promise((resolve) => (answer = resolve))) as never)
    button('Request approval')!.click()
    await flushPromises()

    // Bug: focus passing through Note while the list is checked, or the picker's list popping up.
    const group = document.getElementById('request-approval-approver_ids')!
    expect(document.activeElement).toBe(group)
    expect(group.getAttribute('aria-busy')).toBe('true')
    answer(candidates(MEMBERS_LIST, { params: { query: { user_id: ['u-vera'] } } }))
    await flushPromises()

    expect(document.activeElement).toBe(group)
    expect(group.getAttribute('aria-busy')).toBe('false')
    expect(document.querySelector('[role="listbox"]')).toBeNull()
  })

  // A 404 is also a requirement gone meanwhile. Bug: blaming the approvers when no one dropped out.
  it('a 404 with no one left out is not blamed on the approvers, and reloads the page', async () => {
    const { post, reloadRequirement } = mountSection(requirement(), null)
    await flushPromises()
    button('Request approval')!.click()
    await flushPromises()
    await choosePerson(ADD, 'vera', 'Vera Viewer')
    post.mockResolvedValue(failed(404, { code: 'not_found', message: 'Not found', details: {} }))
    dialogOpen()!.querySelector('form')!.requestSubmit()
    await flushPromises()

    expect(dialogOpen()!.textContent).not.toContain('Someone you picked')
    expect(dialogOpen()!.querySelector('[role=alert]')).not.toBeNull()
    expect(reloadRequirement).toHaveBeenCalledOnce()
  })

  it('dismissing a failed Re-request returns focus to Re-request, not Cancel request', async () => {
    const { post } = mountSection(requirement(), request({ flagged: true }))
    await flushPromises()
    post.mockResolvedValue(failed(500, { code: 'internal_error', message: 'Boom', details: {} }))
    press('Re-request')
    await flushPromises()

    press('Dismiss alert')
    await flushPromises()

    expect(document.activeElement).toBe(button('Re-request'))
  })

  it('reloads the section when a request was made meanwhile (pending_exists)', async () => {
    const { post, get } = mountSection(requirement(), null)
    await flushPromises()
    button('Request approval')!.click()
    await flushPromises()
    await choosePerson(ADD, 'vera', 'Vera Viewer')
    post.mockResolvedValue(
      validationFailed([
        {
          loc: ['body'],
          message: 'This item already has a pending approval request.',
          type: 'pending_exists',
        },
      ]),
    )
    get.mockImplementation(answering(request()))
    dialogOpen()!.querySelector('form')!.requestSubmit()
    await flushPromises()

    expect(dialogOpen()!.textContent).toContain('This item already has a pending approval request.')
    expect(details()).toContain('Latest request Awaiting approval')
  })

  it('checks the list again when someone listed can no longer be named (a 404), saying so', async () => {
    const { post, get } = mountSection(requirement(), null)
    await flushPromises()
    button('Request approval')!.click()
    await flushPromises()
    await choosePerson(ADD, 'vera', 'Vera Viewer')
    await choosePerson(ADD, 'max', 'Max Member')
    post.mockResolvedValue(failed(404, { code: 'not_found', message: 'Not found', details: {} }))
    get.mockImplementation(((_path: string, options?: Options) =>
      Promise.resolve(candidates([member('u-max', 'Max Member')], options))) as never)
    dialogOpen()!.querySelector('form')!.requestSubmit()
    await flushPromises()

    expect(get).toHaveBeenLastCalledWith(CANDIDATES, {
      params: { path: { key: 'ERP' }, query: { user_id: ['u-vera', 'u-max'], limit: 200 } },
    })
    expect(listed()).toEqual(['Max Member (max@harbor.example)'])
    expect(dialogOpen()!.textContent).toContain(
      'Left out, as they can no longer be named: Vera Viewer (vera@harbor.example).',
    )
    const group = document.getElementById('request-approval-approver_ids')!
    expect(group.textContent).toContain('Someone you picked can no longer be named')
    expect(document.activeElement).toBe(group)
  })

  it('names Keep request as the way out of Cancel request', async () => {
    mountSection(requirement(), request())
    await flushPromises()
    press('Cancel request')
    await flushPromises()

    const names = [...dialogOpen()!.querySelectorAll('button')].map((b) => b.textContent!.trim())
    expect(names).toContain('Keep request')
    expect(names.filter((name) => name === 'Cancel')).toEqual([])
  })

  it('shows an error state when the requests fail to load, and Try again loads them', async () => {
    const { get } = mountSection(requirement(), null, { listFails: true })
    await flushPromises()

    expect(text()).toContain('the approval requests')
    get.mockImplementation(answering(null))
    button('Try again')!.click()
    await flushPromises()

    expect(text()).toContain('No approval has been requested.')
    // UI-FBK-15: Try again went with the error state.
    expect(document.activeElement).toBe(heading())
  })
})
