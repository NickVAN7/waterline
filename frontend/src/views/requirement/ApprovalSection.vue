<script setup lang="ts">
// A requirement's Approval section, the requester's side (design-doc §6.2; S2-C20, DL-277): the
// revision last approved (DL-280), and the latest request (its status, revision, requester,
// note, and each approver's decision and comment, with the "Deactivated" badge), warning while
// it's pending on an older revision (`newer_revision_exists`) and while it's flagged (DL-279).
// Its actions, each only as the server allows: Request approval, or Re-open approval on an
// approved requirement (DL-195), pre-filled after a rejection; Cancel request; Re-request on a
// flagged one, which cancels and opens the dialog pre-filled (DL-281); and Approve by hand
// (DL-148), whose change it tells the host (`changed`). The section's next step (Request approval,
// Re-request, or an approver's decision) is its one primary button; Approve by hand is an outlined
// (`secondary`) action after a divider (DL-469), its confirmation in the danger tone, naming the approvers it bypasses,
// while a request is pending; a blocked Request approval comes after what can be done, its reason
// below the buttons (F14, DL-377). A 403 waits for the host's reload of what
// the user may do (`reloadPage`) and reloads the request's own; a 409 waits for the requirement's
// (`reloadRequirement`); only then does it look where focus is (UI-FRM-7). A named approver whose
// row is pending decides in the decide panel (S2-C20a, DL-284); a decision that ends the request
// reloads the requirement, whose status it may change (design-doc §6.2).
import { computed, nextTick, ref, useId, watch } from 'vue'

import { api, ApiError, client } from '@/api/client'
import type { components } from '@/api/schema'
import {
  APPROVAL_DECISION,
  APPROVAL_REQUEST_STATUS,
  APPROVED_MODIFIED,
  DEACTIVATED,
  requirementStatusBadge,
} from '@/app/labels'
import Alert from '@/components/Alert.vue'
import Badge from '@/components/Badge.vue'
import Button from '@/components/Button.vue'
import Icon from '@/components/Icon.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import ErrorState from '@/components/ErrorState.vue'
import Skeleton from '@/components/Skeleton.vue'
import { allows } from '@/composables/allowedActions'
import { useActionFailure } from '@/composables/useActionFailure'
import { useAnnouncer } from '@/composables/useAnnouncer'
import { useLoad } from '@/composables/useLoad'

import DecidePanel from './DecidePanel.vue'
import RequestApprovalDialog, { type Earlier } from './RequestApprovalDialog.vue'
import { hasAcceptanceCriteria, noCriteriaWarning } from './templates'

type Requirement = components['schemas']['RequirementRead']
type Request = components['schemas']['ApprovalRequestRead']

const props = defineProps<{
  projectKey: string
  requirement: Requirement
  reloadPage: () => Promise<void>
  // True when the requirement loaded.
  reloadRequirement: () => Promise<boolean>
}>()
// `awaiting`: whether a request is pending, each time the latest loads, for the tree's row (Q12b).
const emit = defineEmits<{ changed: [requirement: Requirement]; awaiting: [pending: boolean] }>()

// The latest request, with the actions the caller may take on it; null when there's none.
const latest = useLoad(async (): Promise<Request | null> => {
  const page = await api(
    client.GET('/api/projects/{key}/requirements/{number}/approval-requests', {
      params: {
        path: { key: props.projectKey, number: props.requirement.number },
        query: { limit: 1 },
      },
    }),
  )
  const newest = page.items[0]
  if (!newest) return null
  return api(
    client.GET('/api/approval-requests/{request_id}', {
      params: { path: { request_id: newest.id } },
    }),
  )
})
void latest.run()
// A save, an approval, or a status change can change what's offered: load again.
watch(
  () => `${props.requirement.version}|${props.requirement.approved_revision_id}`,
  () => void latest.run(),
)
const request = computed(() => latest.data.value ?? null)
const isPending = computed(() => request.value?.status === 'pending')
watch(latest.data, (loaded) => loaded !== undefined && emit('awaiting', isPending.value))

const headingId = useId()
const blockedId = useId()
const heading = ref<HTMLElement>()
const id = computed(() => `${props.projectKey}-RQ-${props.requirement.number}`)
const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const when = (at: string) => timeFormat.format(new Date(at))

// Approved, and not edited since: a new request re-opens it (DL-195).
const reopens = computed(
  () =>
    props.requirement.status === 'approved' &&
    requirementStatusBadge(props.requirement) !== APPROVED_MODIFIED,
)
const canRequest = computed(() => allows(props.requirement, 'approval_request.create'))
const canCancel = computed(() => allows(request.value, 'approval_request.cancel'))
const canApprove = computed(() => allows(props.requirement, 'requirement.approve_manually'))
const canDecide = computed(() => allows(request.value, 'approval.decide'))
// A rejected requirement takes no new approval until its status changes (design-doc §6.2): the
// server refuses it, so Request approval and Approve by hand show blocked, the reason below them.
const rejected = computed(() => props.requirement.status === 'rejected')
// Request approval as the next step, or blocked by a pending request or the rejected status.
const showRequest = computed(
  () => canRequest.value && latest.data.value !== undefined && !request.value?.flagged,
)
const requestBlocked = computed(() => showRequest.value && (isPending.value || rejected.value))
const approveBlocked = computed(() => canApprove.value && rejected.value)
const showReRequest = computed(
  () =>
    canRequest.value &&
    latest.data.value !== undefined &&
    !!request.value?.flagged &&
    canCancel.value &&
    !rejected.value,
)
// One primary per section: the decide panel's Approve, when the viewer is an approver.
const requestVariant = computed(() => (canDecide.value ? 'secondary' : 'primary'))
// The approvers a by-hand approval goes past: those still to decide on the pending request.
const undecided = computed(() =>
  (request.value?.approvals ?? [])
    .filter((row) => row.decision === 'pending')
    .map(
      (row) =>
        `${row.approver_name} (${row.approver_email}${row.approver_is_active ? '' : ', deactivated'})`,
    ),
)

// The approvers still counted on a request: a replaced row's person left it (design-doc §6.2).
const approversOf = (shown: Request): Earlier[] =>
  shown.approvals
    .filter((row) => row.decision !== 'replaced')
    .map(({ approver_id, approver_name, approver_email }) => ({
      approver_id,
      approver_name,
      approver_email,
    }))

const announcer = useAnnouncer()
const { said } = announcer
function announce(text: string) {
  quiet()
  announcer.announce(text)
}

const {
  message: failure,
  count: failures,
  alert: failureAlert,
  said: failureSaid,
  show,
  dismiss: dismissAlert,
  quiet,
  reference: failureReference,
} = useActionFailure()
// The action under way, shown on its own button (UI-FRM-8); the one that failed, for focus on
// dismissing its alert (UI-FBK-13).
type Act = '' | 'cancel' | 'rerequest' | 'approve'
const acting = ref<Act>('')
let failedAct: Act = ''
const cancelButton = ref<InstanceType<typeof Button>>()
const reRequestButton = ref<InstanceType<typeof Button>>()
const approveButton = ref<InstanceType<typeof Button>>()

// The control that held focus may be gone with what it did: the blocked Request approval takes
// it when it's there (a request just made: its reason is read with it), else the heading.
const blockedButton = ref<InstanceType<typeof Button>>()
function focusAfter() {
  if (blockedButton.value) blockedButton.value.focus()
  else heading.value?.focus()
}
async function keepFocus() {
  await nextTick()
  if (document.activeElement === document.body) focusAfter()
}

// `redo`: what to do again after a 409, in the failed action's own verb (TD-123).
async function fail(error: unknown, retryText: string, redo: string) {
  if (!(error instanceof ApiError)) throw error
  announcer.quiet()
  failedAct = acting.value
  let text = retryText
  if (error.status === 403) {
    text = "You don't have permission to do that any more."
    await refused()
  } else if (error.status === 409) {
    // A reload that fails leaves the old data showing: then it isn't the latest.
    if (await props.reloadRequirement())
      text = `Someone changed this requirement since you opened it. The page now shows the latest; ${redo} if you still need to.`
  } else if (
    // A 422 on the request's id (DL-230): decided or cancelled since it loaded.
    ((error.details.fields ?? []) as { type: string }[]).some((f) => f.type === 'not_pending')
  ) {
    text = "This request isn't pending any more. The section now shows where it stands."
    // What ended it (an approval by hand, say) may have changed the requirement too.
    await props.reloadRequirement()
    await latest.run()
  }
  await show(text, error)
}

// What the user may do changed: the page's and the request's, both loaded before focus is looked at.
async function refused() {
  await props.reloadPage()
  await latest.run()
}

// The dialog's request was refused as out of date: the requirement (gone, or no longer in reach,
// is the page's not-found) and its latest request.
async function outdated() {
  if (await props.reloadRequirement()) await latest.run()
}

async function retryLoad() {
  if (await latest.run()) heading.value?.focus()
}

const dialog = ref<InstanceType<typeof RequestApprovalDialog>>()
const confirm = ref<InstanceType<typeof ConfirmDialog>>()

function openRequest() {
  failure.value = ''
  const shown = request.value
  void dialog.value?.open(props.requirement, {
    reopen: reopens.value,
    approvers: shown?.status === 'rejected' ? approversOf(shown) : [],
  })
}

async function requested(made: Request) {
  latest.data.value = made
  announce('Approval requested.')
  await keepFocus()
}

async function decided(made: Request, decision: 'approved' | 'rejected') {
  latest.data.value = made
  const outcome =
    made.status === 'approved'
      ? ' Everyone has approved, so the requirement is approved.'
      : made.status === 'pending'
        ? ' The request waits for the other approvers.'
        : ''
  announce(`You ${decision === 'approved' ? 'approved' : 'rejected'} the request.${outcome}`)
  if (made.status !== 'pending') await props.reloadRequirement()
  await keepFocus()
}

async function cancelRequest(act: Act = 'cancel'): Promise<boolean> {
  const shown = request.value
  if (!shown) return false
  acting.value = act
  failure.value = ''
  announce('Cancelling the request…')
  try {
    latest.data.value = await api(
      client.POST('/api/approval-requests/{request_id}/cancel', {
        params: { path: { request_id: shown.id } },
      }),
    )
    announce('Request cancelled.')
    return true
  } catch (error) {
    await fail(error, "Couldn't cancel the request. Try again in a moment.", 'cancel it again')
    return false
  } finally {
    acting.value = ''
    await keepFocus()
  }
}

async function cancel() {
  const confirmed = await confirm.value?.open({
    title: `Cancel the request on ${id.value}?`,
    text: 'The approvers can no longer decide on it. Decisions already made stay on record.',
    button: 'Cancel request',
    variant: 'danger',
    dismiss: 'Keep request',
  })
  if (confirmed) await cancelRequest()
}

// DL-281: cancel, then the dialog pre-filled with the request's approvers.
async function reRequest() {
  const shown = request.value
  if (!shown || !(await cancelRequest('rerequest'))) return
  await dialog.value?.open(props.requirement, {
    reopen: reopens.value,
    approvers: approversOf(shown),
    cancelled: true,
  })
}

async function approveByHand() {
  const confirmed = await confirm.value?.open({
    title: `Approve ${id.value} by hand?`,
    text: `This records you as approving its current revision, without an approval request.${
      isPending.value
        ? ` The pending request is cancelled${
            undecided.value.length ? `, without a decision from ${undecided.value.join(', ')}` : ''
          }.`
        : ''
    }`,
    button: 'Approve',
    // Going past the named approvers is the risky path (S3-C0o's critique, 1b).
    variant: isPending.value ? 'danger' : 'primary',
    warning: hasAcceptanceCriteria(props.requirement.description_md)
      ? undefined
      : noCriteriaWarning(props.requirement.description_md),
  })
  if (!confirmed) return
  acting.value = 'approve'
  failure.value = ''
  announce('Approving…')
  try {
    const saved = await api(
      client.POST('/api/projects/{key}/requirements/{number}/approve', {
        params: { path: { key: props.projectKey, number: props.requirement.number } },
        body: { version: props.requirement.version },
      }),
    )
    emit('changed', saved)
    announce('Requirement approved.')
  } catch (error) {
    await fail(
      error,
      "Couldn't approve the requirement. Try again in a moment.",
      'approve it again',
    )
  } finally {
    acting.value = ''
    await keepFocus()
  }
}

// Back to the control whose action failed, while it's still there (UI-FBK-13).
const dismiss = () =>
  dismissAlert(() => {
    const button =
      failedAct === 'cancel'
        ? cancelButton.value
        : failedAct === 'rerequest'
          ? reRequestButton.value
          : failedAct === 'approve'
            ? approveButton.value
            : undefined
    if (button) button.focus()
    else heading.value?.focus()
  })
</script>

<template>
  <section :aria-labelledby="headingId" class="flex flex-col gap-3">
    <h2 :id="headingId" ref="heading" tabindex="-1" class="m-0 text-lg font-semibold">Approval</h2>
    <p v-if="requirement.approved_revision_number !== null" class="m-0">
      Last approved: revision {{ requirement.approved_revision_number
      }}<template v-if="requirement.approved_at">, {{ when(requirement.approved_at) }}</template
      >.
    </p>
    <Alert
      v-if="failure"
      ref="failureAlert"
      :key="failures"
      :reference="failureReference"
      live
      dismissible
      @dismiss="dismiss"
      >{{ failure }}</Alert
    >
    <div :aria-busy="latest.loading.value ? 'true' : 'false'" class="flex flex-col gap-3">
      <ErrorState
        v-if="latest.error.value && !request"
        :key="latest.failures.value"
        :live="latest.failures.value > 1"
        thing="the approval requests"
        :error="latest.error.value"
        :pending="latest.loading.value"
        @retry="retryLoad"
      />
      <Skeleton v-else-if="latest.data.value === undefined" :rows="3" />
      <p v-else-if="!request" class="m-0 text-text-muted">No approval has been requested.</p>
      <template v-else>
        <Alert v-if="request.flagged" tone="warning">
          An approver no longer has access, so this request can't complete. Cancel it, or re-request
          it from people who can still decide.
        </Alert>
        <Alert v-else-if="isPending && request.newer_revision_exists" tone="warning">
          This requirement has changed since approval was requested. Approvers decide on revision
          {{ request.revision_number }}; cancel and request again to have them review the latest.
        </Alert>
        <!-- Terms and values as the requirement's details list above (DL-325): one way to read a
             label and its value in the panel and on the page. -->
        <dl class="m-0 grid gap-x-6 gap-y-3 @sm:grid-cols-2">
          <div class="flex flex-col items-start gap-1">
            <dt class="text-sm font-medium text-text-muted">Latest request</dt>
            <dd class="m-0">
              <Badge
                :tone="APPROVAL_REQUEST_STATUS[request.status].tone"
                :icon="APPROVAL_REQUEST_STATUS[request.status].icon"
                >{{ APPROVAL_REQUEST_STATUS[request.status].label }}</Badge
              >
            </dd>
          </div>
          <div class="flex flex-col gap-1">
            <dt class="text-sm font-medium text-text-muted">Revision</dt>
            <dd class="m-0">{{ request.revision_number }}</dd>
          </div>
          <div class="flex flex-col gap-1 sm:col-span-2">
            <dt class="text-sm font-medium text-text-muted">Requested by</dt>
            <dd class="m-0 flex flex-wrap items-center gap-2">
              {{ request.requested_by_name }}
              <Badge
                v-if="!request.requested_by_is_active"
                :tone="DEACTIVATED.tone"
                :icon="DEACTIVATED.icon"
                >{{ DEACTIVATED.label }}</Badge
              >
              <span class="text-text-muted">{{ when(request.created_at) }}</span>
            </dd>
          </div>
          <div v-if="request.note" class="flex flex-col gap-1 sm:col-span-2">
            <dt class="text-sm font-medium text-text-muted">Note</dt>
            <dd class="m-0">{{ request.note }}</dd>
          </div>
        </dl>
        <h3 class="m-0 text-base font-semibold">Approvers</h3>
        <ul class="m-0 flex list-none flex-col gap-2 p-0">
          <li v-for="row in request.approvals" :key="row.id" class="flex flex-col gap-1">
            <div class="flex flex-wrap items-center gap-2">
              <span>{{ row.approver_name }}</span>
              <Badge
                v-if="!row.approver_is_active"
                :tone="DEACTIVATED.tone"
                :icon="DEACTIVATED.icon"
                >{{ DEACTIVATED.label }}</Badge
              >
              <Badge
                :tone="APPROVAL_DECISION[row.decision].tone"
                :icon="APPROVAL_DECISION[row.decision].icon"
                ><span class="sr-only">Decision: </span
                >{{ APPROVAL_DECISION[row.decision].label }}</Badge
              >
              <span v-if="row.decided_at" class="text-text-muted">{{ when(row.decided_at) }}</span>
            </div>
            <p v-if="row.comment" class="m-0 text-sm">{{ row.comment }}</p>
          </li>
        </ul>
        <DecidePanel
          v-if="canDecide"
          :key="request.id"
          :project-key="projectKey"
          :number="requirement.number"
          :request="request"
          :approved-revision-number="requirement.approved_revision_number"
          :shows-tasks="allows(requirement, 'task.view')"
          @decided="decided"
          @failed="(error) => fail(error, '', 'decide again')"
        />
      </template>
    </div>
    <div v-if="canRequest || canCancel || canApprove" class="flex flex-wrap items-center gap-3">
      <Button
        v-if="showRequest && !requestBlocked"
        :variant="requestVariant"
        @click="openRequest"
        >{{ reopens ? 'Re-open approval' : 'Request approval' }}</Button
      >
      <Button
        v-else-if="showReRequest"
        ref="reRequestButton"
        :variant="requestVariant"
        :pending="acting === 'rerequest'"
        pending-label="Cancelling…"
        @click="reRequest"
        >Re-request</Button
      >
      <Button
        v-if="canCancel"
        ref="cancelButton"
        variant="secondary"
        :pending="acting === 'cancel'"
        pending-label="Cancelling…"
        @click="cancel"
        >Cancel request</Button
      >
      <template v-if="canApprove">
        <!-- A divider, drawn as a border (it stays in forced colors), before the exceptional action. -->
        <span
          v-if="(showRequest && !requestBlocked) || showReRequest || canCancel"
          aria-hidden="true"
          class="h-(--control-height-sm) border-l border-border"
        />
        <Button
          ref="approveButton"
          variant="secondary"
          :blocked="approveBlocked"
          :aria-describedby="approveBlocked ? blockedId : undefined"
          :pending="acting === 'approve'"
          pending-label="Approving…"
          @click="approveByHand"
          >Approve by hand</Button
        >
      </template>
      <!-- Blocked: after what can be done (S3-C0o's critique, 4), its reason below. -->
      <Button
        v-if="requestBlocked"
        ref="blockedButton"
        variant="secondary"
        blocked
        :aria-describedby="blockedId"
        >{{ reopens ? 'Re-open approval' : 'Request approval' }}</Button
      >
    </div>
    <p
      v-if="requestBlocked || (rejected && approveBlocked)"
      :id="blockedId"
      class="m-0 flex items-start gap-2 text-sm text-text-muted"
    >
      <Icon name="info" />
      {{
        rejected
          ? "A rejected requirement can't be approved: change its status first."
          : 'A request is pending: cancel it to request approval again.'
      }}
    </p>
    <RequestApprovalDialog
      ref="dialog"
      :project-key="projectKey"
      :fallback-focus="focusAfter"
      @requested="requested"
      @refused="refused"
      @outdated="outdated"
    />
    <ConfirmDialog ref="confirm" />
    <p class="sr-only" aria-live="polite">{{ failureSaid || said }}</p>
  </section>
</template>
