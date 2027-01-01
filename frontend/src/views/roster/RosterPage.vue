<script setup lang="ts" generic="R extends string">
// A roster page (workspace staff; an org's members, DL-103): the list, with each person's role and
// whether they're active (DL-102); add (email first) or create a person; change a role, stepping
// down from your own row (the last owner names a replacement, DL-59); remove (D2, with the
// project-membership option); and the account actions the rank rule allows. Every action comes
// from the row's `allowed_actions`; the page gives its endpoints through `roster` and `list`. A
// project's page (S1-C16b) puts its own header in the `header` slot and its own dialogs in
// `dialogs`. A 403 in a dialog reloads the list and `/me`, and tells the page (`refused`), since
// what the user may do has changed (UI-FRM-7). The list shows active people only; its admins get
// "Show deactivated", kept in the URL (DL-293, DL-295), last in its filter bar with the search and
// the role filter (DL-419). The Actions column shows only when a row has an action (TD-102).
import { computed, nextTick, ref, watch } from 'vue'

import { focusHeading, replacedPage, settlePage } from '@/app/routeFocus'
import type { Crumb } from '@/components/Breadcrumbs.vue'
import Button from '@/components/Button.vue'
import PersonName from '@/components/PersonName.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorState from '@/components/ErrorState.vue'
import FilterBar, { type EnumFilter, type FilterChanges } from '@/components/FilterBar.vue'
import type { SavedFilterTarget } from '@/components/SavedFiltersMenu.vue'
import PageHeader from '@/components/PageHeader.vue'
import Pagination from '@/components/Pagination.vue'
import MoreActionsMenu, { type MoreAction } from '@/components/MoreActionsMenu.vue'
import Skeleton from '@/components/Skeleton.vue'
import SuccessStatus from '@/components/SuccessStatus.vue'
import { allows, type Action } from '@/composables/allowedActions'
import { useListQuery } from '@/composables/useListQuery'
import { useRefocusWhenGone, useShowDeactivated } from '@/composables/usePeopleList'
import { useRouter } from 'vue-router'
import { useLoad } from '@/composables/useLoad'
import { useCurrentUserStore } from '@/stores/currentUser'
import ForbiddenView from '@/views/errors/ForbiddenView.vue'
import NotFoundView from '@/views/errors/NotFoundView.vue'
import AccountActions from '@/views/user/AccountActions.vue'

import AddPersonDialog from './AddPersonDialog.vue'
import ChangeRoleDialog from './ChangeRoleDialog.vue'
import RemoveDialog from './RemoveDialog.vue'
import type { Roster, RosterListQuery, RosterPerson } from './roster'

export type RosterRow = RosterPerson & {
  username: string
  role: string
  allowed_actions: Action[]
}

const props = defineProps<{
  /** The page's `h1`, and its list's name ("Staff"). */
  title: string
  listName: string
  /** The list, for the loading and error words ("the staff"). */
  thing: string
  roster: Roster
  list: (params: RosterListQuery<R>) => Promise<{ items: RosterRow[]; total: number }>
  /** The row action for changing a role and removing (`workspace_staff.manage`). */
  manage: Action
  removeLabel: string
  roleLabels: Record<R, string>
  /** May the user add people (the page-level `manage` action)? */
  canAdd?: boolean
  /** The page's breadcrumb trail (DL-327). */
  crumbs?: Crumb[]
  /** A project's roster: its saved filters (DL-450); none on the org's and workspace's. */
  saved?: SavedFilterTarget
  /** May the user list deactivated people too (the list's admins, DL-294)? */
  canShowDeactivated?: boolean
  /** May the user open the page at all? Otherwise, the 403 page naming `whoToAsk` (UI-FBK-14). */
  allowed: boolean
  whoToAsk: string
  /**
   * Whether the roster's org or workspace may be hidden from the user (an org, UI-FBK-14): the
   * API's 404 is then the not-found page. Otherwise (the workspace, whose existence is public) its
   * 404 is the 403 page, as a 403 always is.
   */
  hidden?: boolean
  /** A project's second way to add: the add dialog's button for it, and `switch` when pressed. */
  switchLabel?: string
}>()
const emit = defineEmits<{ refused: []; switch: [] }>()

const store = useCurrentUserStore()
const router = useRouter()
const query = useListQuery({
  limit: 25,
  filters: ['include_deactivated', 'q'] as const,
  multi: ['role'] as const,
})
const done = ref('')
const table = ref<HTMLTableElement>()
const showDeactivated = useShowDeactivated(query, () => !!props.canShowDeactivated)
const refocus = useRefocusWhenGone(table)

const roleFilter = computed<EnumFilter>(() => ({
  name: 'role',
  label: 'Role',
  options: Object.entries<string>(props.roleLabels).map(([value, label]) => ({ value, label })),
}))
// An old link's unknown role is dropped, not sent (it would be the list's 422).
const roles = (values: string[]) =>
  values.filter((v): v is R => Object.prototype.hasOwnProperty.call(props.roleLabels, v))
const roleQuery = computed((): { role?: R[] } => {
  const role = roles(query.values.value.role)
  return role.length ? { role } : {}
})
// The search or a filter narrows the list (the toggle only widens it).
const narrowed = computed(() => !!query.filter.value.q || Object.keys(roleQuery.value).length > 0)
const noMatch = computed(() =>
  query.filter.value.q
    ? `No people match “${query.filter.value.q}”`
    : 'No people match these filters',
)
const bar = ref<InstanceType<typeof FilterBar>>()
function onFilter(changes: FilterChanges) {
  void router.replace(query.filtered(changes))
}

const page = useLoad(() =>
  props.list({
    limit: query.limit,
    offset: query.offset.value,
    ...(query.filter.value.q ? { q: query.filter.value.q } : {}),
    ...roleQuery.value,
    ...(showDeactivated.value ? { include_deactivated: true } : {}),
  }),
)
// The Actions column, for the list's admins always (so filtering or paging never moves the
// columns, S3-C0k), for anyone else only when a row on the page has an action (TD-102).
const withActions = computed(
  () =>
    !!props.canShowDeactivated ||
    (page.data.value?.items.some((row) => actionsFor(row).length > 0) ?? false),
)
// `showDeactivated` too: losing the list's admin rights drops `include_deactivated` (DL-294).
watch(
  [() => props.allowed, query.params, showDeactivated],
  () => {
    if (props.allowed) void page.run()
  },
  { immediate: true },
)
query.returnWhenEmpty(page.data)
const status = computed(() => page.error.value?.status)
const notFound = computed(() => props.hidden && status.value === 404)
const refused = computed(() => !props.allowed || status.value === 404 || status.value === 403)
// The not-found or 403 page replaces this one after it loaded: its title and `h1` focus. Any other
// failure is the list's error state, which leaves focus where it is (UI-FBK-15).
watch(
  () => status.value !== undefined && (notFound.value || refused.value),
  (replaced) => {
    if (replaced) void settlePage()
  },
)

const adder = ref<InstanceType<typeof AddPersonDialog>>()
const roleChanger = ref<InstanceType<typeof ChangeRoleDialog>>()
const remover = ref<InstanceType<typeof RemoveDialog>>()
const account = ref<InstanceType<typeof AccountActions>>()

// Whose role Change role was last opened for.
let changing = ''

function actionsFor(row: RosterRow): MoreAction[] {
  // No Change role where the current role is all the user could choose.
  const changeable = props.roster.rolesFor?.(row).some((o) => o.value !== row.role) ?? true
  const changeRole: MoreAction = {
    label: 'Change role',
    run: () => {
      changing = row.user_id
      void roleChanger.value?.open(row)
    },
  }
  const roster: MoreAction[] = allows(row, props.manage)
    ? [
        ...(changeable ? [changeRole] : []),
        {
          label: props.removeLabel,
          run: () => {
            mark(row)
            void remover.value?.open(row)
          },
        },
      ]
    : []
  const person = { id: row.user_id, ...row }
  // A deactivation takes the row away too, unless deactivated people are shown (DL-293).
  const accountActions = (account.value?.actionsFor(person) ?? []).map((action) =>
    'run' in action
      ? {
          ...action,
          run: () => {
            mark(row)
            action.run()
          },
        }
      : action,
  )
  return [...roster, ...accountActions]
}

// The row a removal or an account action may take away (UI-FRM-14).
function mark(row: RosterRow) {
  refocus.mark(page.data.value?.items.indexOf(row) ?? -1, row.user_id)
}

async function removed(message: string) {
  done.value = message
  await page.run()
  await refocus.settle(page.data.value?.items.map((r) => r.user_id) ?? [])
}

function finished(message: string) {
  done.value = message
  void page.run()
}

// What the user may do has changed (a 403 in a dialog, or their own role): the page reloads what it
// loaded itself. The reload may bring the not-found or 403 page, which takes focus on a visit's
// first page too, since an action replaced it (UI-SHL-9).
async function forbidden() {
  emit('refused')
  await Promise.all([page.run(), store.load().catch(() => {})])
  if (notFound.value || refused.value) await replacedPage()
}

// A change to one's own role changes what one may give, or ends the right to manage: the row's
// menu, which had focus, then goes (UI-FRM-14).
async function roleChanged(message: string) {
  if (changing !== store.me?.user.id) return finished(message)
  done.value = message
  await forbidden()
  await nextTick()
  if (document.activeElement === document.body) await focusHeading()
}

const announcement = computed(() => {
  if (page.loading.value) return `Loading ${props.thing}…`
  const total = page.data.value?.total
  if (total === undefined) return ''
  return total === 1 ? '1 person' : `${total} people`
})
</script>

<template>
  <!-- A page anyone may know exists, for the roster's admins only (UI-FBK-14). -->
  <NotFoundView v-if="notFound" />
  <ForbiddenView v-else-if="refused" :who-to-ask="whoToAsk" />
  <div v-else class="flex flex-col gap-6">
    <slot name="header" :add="() => adder?.open()">
      <PageHeader :title="title" :crumbs="crumbs">
        <Button v-if="canAdd" @click="adder?.open()">Add member</Button>
      </PageHeader>
    </slot>
    <SuccessStatus :message="done" class="not-empty:-mb-3 empty:-mb-6" />
    <FilterBar
      ref="bar"
      search-label="Search people"
      :search="query.filter.value.q"
      :filters="[roleFilter]"
      :values="roleQuery"
      :toggle="
        canShowDeactivated
          ? { name: 'include_deactivated', label: 'Show deactivated', checked: showDeactivated }
          : undefined
      "
      :saved="saved"
      @change="onFilter"
    />
    <section
      aria-labelledby="roster-heading"
      :aria-busy="page.loading.value ? 'true' : 'false'"
      class="flex flex-col gap-3"
    >
      <h2 id="roster-heading" class="sr-only">{{ listName }}</h2>
      <ErrorState
        v-if="page.error.value"
        :key="page.failures.value"
        :live="page.failures.value > 1"
        :thing="thing"
        :error="page.error.value"
        :pending="page.loading.value"
        @retry="page.retry"
      />
      <Skeleton v-else-if="!page.data.value" />
      <!-- A search or a filter that matches no one names it, with Clear filters (UI-FBK-8). -->
      <EmptyState v-else-if="!page.data.value.total && narrowed" :heading="noMatch" :level="3">
        Try another search or role, or clear the filters.
        <template #action>
          <Button variant="secondary" @click="bar?.clear()">Clear filters</Button>
        </template>
      </EmptyState>
      <!-- Only deactivated people, unticked: "nothing yet", and its admins a pointer (DL-297). -->
      <EmptyState
        v-else-if="!page.data.value.total"
        :heading="`No ${listName.toLowerCase()} yet`"
        :level="3"
      >
        {{
          canShowDeactivated && !showDeactivated
            ? 'Deactivated people aren’t listed here. To include them, select Show deactivated in List settings.'
            : 'People added here will appear in this list.'
        }}
      </EmptyState>
      <template v-else>
        <div
          role="region"
          aria-labelledby="roster-heading"
          tabindex="0"
          class="relative overflow-x-auto"
        >
          <table
            ref="table"
            aria-labelledby="roster-heading"
            class="w-full min-w-(--content-narrow) table-fixed border-collapse text-sm"
          >
            <!-- Fixed widths, so showing the deactivated never moves the columns (owner, S3-C0k); its
                 minimum width scrolls it in its region on a narrow screen. -->
            <colgroup>
              <col class="w-1/3" />
              <col />
              <col class="w-1/4" />
              <col v-if="withActions" class="w-16" />
            </colgroup>
            <thead>
              <tr class="border-b border-border text-left">
                <th scope="col" class="p-2">Name</th>
                <th scope="col" class="p-2">Email</th>
                <th scope="col" class="p-2">Role</th>
                <th v-if="withActions" scope="col" class="p-2">
                  <span class="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in page.data.value.items"
                :key="row.user_id"
                :class="['border-b border-border-subtle', !row.is_active && 'text-text-muted']"
              >
                <td class="p-2 break-words">
                  <PersonName :name="row.name" :active="row.is_active" />
                </td>
                <td class="p-2 break-words">{{ row.email }}</td>
                <td class="p-2">{{ roleLabels[row.role as R] }}</td>
                <td v-if="withActions" class="p-2 text-right">
                  <MoreActionsMenu row :name="row.name" :actions="actionsFor(row)" />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <Pagination
          v-if="page.data.value.total > query.limit"
          :offset="query.offset.value"
          :limit="query.limit"
          :total="page.data.value.total"
          :count="page.data.value.items.length"
          :link-to="query.linkTo"
        />
      </template>
    </section>
    <p class="sr-only" aria-live="polite">{{ announcement }}</p>
    <!-- A 403 reload can take away the control that opened a dialog: focus then goes to the h1. -->
    <AddPersonDialog
      ref="adder"
      :roster="roster"
      :fallback-focus="focusHeading"
      :switch-label="switchLabel"
      @done="finished"
      @refused="forbidden"
      @switch="emit('switch')"
    />
    <ChangeRoleDialog
      ref="roleChanger"
      :roster="roster"
      :fallback-focus="focusHeading"
      @done="roleChanged"
      @refused="forbidden"
    />
    <RemoveDialog
      ref="remover"
      :roster="roster"
      :fallback-focus="focusHeading"
      @done="removed"
      @refused="forbidden"
    />
    <AccountActions
      ref="account"
      :workspace-id="roster.workspaceId"
      :fallback-focus="focusHeading"
      @done="removed"
      @refused="forbidden"
    />
    <slot name="dialogs" :done="finished" :refused="forbidden" :add="() => adder?.open(true)" />
  </div>
</template>
