<script setup lang="ts">
// The workspace's users (`/workspace/users`; build plan, "The account API", DL-72): everyone with a
// membership in the workspace and every account with none, each with whether they're active and,
// read-only, whether they're a system admin (granted only through the CLI, design-doc §4), and the
// account actions their row's `allowed_actions` allow. Accounts are created through the staff and
// org flows, never here (DL-75): the header's "Add member" menu leads to those pages. Active
// accounts only; the staff's admins get "Show deactivated", kept in the URL (DL-293 to DL-295),
// last in the filter bar after its search (DL-419); the list declares no other filter. The Actions
// column shows only when a row has an action (TD-102).
import Menu from 'primevue/menu'
import type { MenuItem } from 'primevue/menuitem'
import { computed, ref, useId, watch } from 'vue'

import { api, client } from '@/api/client'
import { WORKSPACE_CRUMB } from '@/app/crumbs'
import { ACTIVE, DEACTIVATED, orgMembershipText, USER, workspaceRoleText } from '@/app/labels'
import { focusHeading, replacedPage, settlePage } from '@/app/routeFocus'
import Button from '@/components/Button.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorState from '@/components/ErrorState.vue'
import FilterBar, { type FilterChanges } from '@/components/FilterBar.vue'
import Icon from '@/components/Icon.vue'
import PageHeader from '@/components/PageHeader.vue'
import Pagination from '@/components/Pagination.vue'
import MoreActionsMenu from '@/components/MoreActionsMenu.vue'
import Skeleton from '@/components/Skeleton.vue'
import SuccessStatus from '@/components/SuccessStatus.vue'
import { allows } from '@/composables/allowedActions'
import { useListQuery } from '@/composables/useListQuery'
import { useRefocusWhenGone, useShowDeactivated } from '@/composables/usePeopleList'
import { useLoad } from '@/composables/useLoad'
import { useWorkspace } from '@/composables/useWorkspace'
import { useCurrentUserStore } from '@/stores/currentUser'
import { useRouter } from 'vue-router'
import ForbiddenView from '@/views/errors/ForbiddenView.vue'
import AccountActions from '@/views/user/AccountActions.vue'

import { WHO_TO_ASK } from './workspaceAdmin'

const workspace = useWorkspace()
const store = useCurrentUserStore()
const router = useRouter()
const list = useListQuery({ limit: 25, filters: ['include_deactivated', 'q'] as const })
const canShowDeactivated = computed(() => allows(workspace.value, 'workspace_staff.manage'))
const showDeactivated = useShowDeactivated(list, () => canShowDeactivated.value)
const bar = ref<InstanceType<typeof FilterBar>>()
function onFilter(changes: FilterChanges) {
  void router.replace(list.filtered(changes))
}
// Whoever sees Users may open both pages, so both links are always there.
const addItems: MenuItem[] = [
  { label: "To the workspace's staff", route: { name: 'workspace-staff' } },
  { label: 'To an organization', route: { name: 'workspace-orgs' } },
]
const addMenu = ref<InstanceType<typeof Menu>>()
const addMenuId = useId()
const addExpanded = ref(false)
// PrimeVue sets `aria-level`, which a menu item may not have (axe `aria-allowed-attr`).
const addPt = { item: { 'aria-level': undefined } }
const done = ref('')
const account = ref<InstanceType<typeof AccountActions>>()

const page = useLoad(() =>
  api(
    client.GET('/api/workspaces/{workspace_id}/users', {
      params: {
        path: { workspace_id: workspace.value!.id },
        query: {
          limit: list.limit,
          offset: list.offset.value,
          sort: 'name',
          ...(list.filter.value.q ? { q: list.filter.value.q } : {}),
          ...(showDeactivated.value ? { include_deactivated: true } : {}),
        },
      },
    }),
  ),
)
watch(
  [workspace, list.params],
  () => {
    if (allows(workspace.value, 'workspace.view')) void page.run()
  },
  { immediate: true },
)
list.returnWhenEmpty(page.data)
// The template's 403 condition (it repeats it there, which narrows `workspace`).
const shut = computed(
  () =>
    !workspace.value ||
    !allows(workspace.value, 'workspace.view') ||
    page.error.value?.status === 404,
)
watch(
  () => page.error.value?.status === 404,
  (gone) => {
    if (gone) void settlePage()
  },
)

type UserRow = NonNullable<typeof page.data.value>['items'][number]
const table = ref<HTMLTableElement>()
// The row an account action may take away (a deactivation, DL-293; UI-FRM-14).
const refocus = useRefocusWhenGone(table)
function actionsFor(user: UserRow) {
  return (account.value?.actionsFor(user) ?? []).map((action) =>
    'run' in action
      ? {
          ...action,
          run: () => {
            refocus.mark(page.data.value?.items.indexOf(user) ?? -1, user.id)
            action.run()
          },
        }
      : action,
  )
}

// The Actions column, for the staff's admins always (so a search or a page never moves the
// columns, S3-C0k), for anyone else only when a row on the page has an action (TD-102).
const withActions = computed(
  () =>
    canShowDeactivated.value ||
    (page.data.value?.items.some((user) => actionsFor(user).length > 0) ?? false),
)

async function finished(message: string) {
  done.value = message
  await page.run()
  await refocus.settle(page.data.value?.items.map((u) => u.id) ?? [])
}

// A 403 in a dialog: what the user may do changed, on the rows and the page (UI-FRM-7). If the
// page is gone with it, the 403 page takes focus, on a visit's first page too (UI-SHL-9).
async function refused() {
  await Promise.all([page.run(), store.load().catch(() => {})])
  if (shut.value) await replacedPage()
}

const announcement = computed(() => {
  if (page.loading.value) return 'Loading the users…'
  const total = page.data.value?.total
  if (total === undefined) return ''
  return total === 1 ? '1 user' : `${total} users`
})
</script>

<template>
  <!-- A page anyone may know exists, for workspace owners and admins only (UI-FBK-14). -->
  <ForbiddenView
    v-if="!workspace || !allows(workspace, 'workspace.view') || page.error.value?.status === 404"
    :who-to-ask="WHO_TO_ASK"
  />
  <div v-else class="flex flex-col gap-6">
    <PageHeader title="Users" :crumbs="[WORKSPACE_CRUMB, { label: 'Users' }]">
      <Button
        variant="secondary"
        aria-haspopup="menu"
        :aria-controls="addExpanded ? addMenuId : undefined"
        :aria-expanded="addExpanded ? 'true' : 'false'"
        @click="addMenu?.toggle($event)"
        >Add member<Icon name="chevron-down"
      /></Button>
      <Menu
        :id="addMenuId"
        ref="addMenu"
        :model="addItems"
        popup
        aria-label="Add member"
        :pt="addPt"
        @show="addExpanded = true"
        @hide="addExpanded = false"
      >
        <template #item="{ item, props: itemProps }">
          <RouterLink v-slot="{ href, navigate }" :to="item.route" custom>
            <a :href="href" v-bind="itemProps.action" @click="navigate">{{ item.label }}</a>
          </RouterLink>
        </template>
      </Menu>
    </PageHeader>
    <SuccessStatus :message="done" class="not-empty:-mb-3 empty:-mb-6" />
    <FilterBar
      ref="bar"
      search-label="Search users"
      :search="list.filter.value.q"
      :toggle="
        canShowDeactivated
          ? { name: 'include_deactivated', label: 'Show deactivated', checked: showDeactivated }
          : undefined
      "
      @change="onFilter"
    />
    <section
      aria-labelledby="users-heading"
      :aria-busy="page.loading.value ? 'true' : 'false'"
      class="flex flex-col gap-3"
    >
      <h2 id="users-heading" class="sr-only">Users in the workspace</h2>
      <ErrorState
        v-if="page.error.value"
        :key="page.failures.value"
        :live="page.failures.value > 1"
        thing="the users"
        :error="page.error.value"
        :pending="page.loading.value"
        @retry="page.retry"
      />
      <Skeleton v-else-if="!page.data.value" />
      <!-- Never empty unfiltered (it lists the user); a search can match no one (UI-FBK-8). -->
      <EmptyState
        v-else-if="!page.data.value.total && list.filter.value.q"
        :heading="`No users match “${list.filter.value.q}”`"
        :level="3"
      >
        Try another search, or clear it.
        <template #action>
          <Button variant="secondary" @click="bar?.clear()">Clear filters</Button>
        </template>
      </EmptyState>
      <template v-else>
        <div
          role="region"
          aria-labelledby="users-heading"
          tabindex="0"
          class="relative overflow-x-auto"
        >
          <!-- Fixed widths, so showing the deactivated never moves the columns (owner, S3-C0k); its
               minimum width scrolls it in its region on a narrow screen. -->
          <table
            ref="table"
            aria-labelledby="users-heading"
            class="w-full min-w-(--content-narrow) table-fixed border-collapse text-sm"
          >
            <colgroup>
              <col class="w-1/6" />
              <col class="w-1/5" />
              <col class="w-1/8" />
              <col />
              <col class="w-36" />
              <col v-if="withActions" class="w-16" />
            </colgroup>
            <thead>
              <tr class="border-b border-border text-left">
                <th scope="col" class="p-2">Name</th>
                <th scope="col" class="p-2">Email</th>
                <th scope="col" class="p-2">Username</th>
                <th scope="col" class="p-2">Role</th>
                <th scope="col" class="p-2">Status</th>
                <th v-if="withActions" scope="col" class="p-2">
                  <span class="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="user in page.data.value.items"
                :key="user.id"
                class="border-b border-border-subtle"
                :class="[!user.is_active && 'text-text-muted']"
              >
                <td class="p-2 break-words">{{ user.name }}</td>
                <td class="p-2 break-words">{{ user.email }}</td>
                <td class="p-2 font-mono break-words">{{ user.username }}</td>
                <td class="p-2">
                  <!-- The staff role and system admin, then each org the user belongs to (S3-C0k);
                       "User" only with neither (DL-188). -->
                  <p
                    v-if="user.workspace_role || user.is_system_admin || !user.memberships.length"
                    class="m-0"
                  >
                    {{ workspaceRoleText(user.workspace_role, user.is_system_admin, USER) }}
                  </p>
                  <ul v-if="user.memberships.length" class="m-0 list-none p-0 text-text-muted">
                    <li v-for="m in user.memberships" :key="m.org_id">
                      {{ orgMembershipText(m) }}
                    </li>
                  </ul>
                </td>
                <td class="p-2">
                  {{ user.is_active ? ACTIVE : DEACTIVATED.label }}
                </td>
                <td v-if="withActions" class="p-2 text-right">
                  <MoreActionsMenu row :name="user.name" :actions="actionsFor(user)" />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <Pagination
          v-if="page.data.value.total > list.limit"
          :offset="list.offset.value"
          :limit="list.limit"
          :total="page.data.value.total"
          :count="page.data.value.items.length"
          :link-to="list.linkTo"
        />
      </template>
    </section>
    <p class="sr-only" aria-live="polite">{{ announcement }}</p>
    <AccountActions
      ref="account"
      :workspace-id="workspace.id"
      :fallback-focus="focusHeading"
      @done="finished"
      @refused="refused"
    />
  </div>
</template>
