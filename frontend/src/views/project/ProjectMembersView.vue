<script setup lang="ts">
// A project's members (`/{org_slug}/projects/{key}/members`; build plan, "The project members
// API"), on the shared roster page. Anyone who sees the project reads the list (`project.view`);
// its admins (`project_member.manage`) add by email, or from the picker (an account from outside
// the org joins it too, `join_org`, DL-78), change roles, and remove, with no last-admin guard
// (DL-71). On an export-controlled project every add confirms the person is authorized
// (design-doc §3.1). Its admins also open the access review (`project.view_access`). Loading, the
// not-found page, and the redirect are `useProjectPage`'s.
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { api, client } from '@/api/client'
import type { components } from '@/api/schema'
import { PROJECT_ROLE } from '@/app/labels'
import { focusHeading } from '@/app/routeFocus'
import Button from '@/components/Button.vue'
import MoreActionsMenu from '@/components/MoreActionsMenu.vue'
import { allows } from '@/composables/allowedActions'
import NotFoundView from '@/views/errors/NotFoundView.vue'
import RosterPage from '@/views/roster/RosterPage.vue'
import type { AddOptions, Roster, RosterListQuery } from '@/views/roster/roster'

import AddMemberDialog from './AddMemberDialog.vue'
import ProjectHeader from './ProjectHeader.vue'
import ProjectPageLoading from './ProjectPageLoading.vue'
import ProjectSettingsTabs from './ProjectSettingsTabs.vue'
import { settingsLink } from './settings'
import { useProjectPage } from './useProjectPage'

type Role = components['schemas']['ProjectRole']

// Only if the list itself is refused; a project the user can't see is the not-found page.
const WHO_TO_ASK = "Ask one of the project's admins if you need to see its members."

const { key, project, notFound, retry, reload, exportControlled } =
  useProjectPage('project-members')
const router = useRouter()
const route = useRoute()
const loaded = computed(() => project.data.value)
const canManage = computed(() => allows(loaded.value, 'project_member.manage'))
// The project's workspace, for the add-person form's user check (DL-66); the project read has
// only its org.
const workspaceId = ref('')
const picker = ref<InstanceType<typeof AddMemberDialog>>()

const path = () => ({ key: loaded.value!.key })
// The server refuses a confirmation where none is needed (`confirmation_not_needed`), so each is
// sent only when given. Cast: the schema types them as always sent (they have defaults).
const confirmations = (options: AddOptions) => ({
  ...(options.joinOrg ? { join_org: true } : {}),
  ...(options.exportControlConfirmed ? { export_control_confirmed: true } : {}),
})
const roster = computed<Roster>(() => ({
  scope: 'the project',
  roles: (Object.keys(PROJECT_ROLE) as Role[]).map((value) => ({
    value,
    label: PROJECT_ROLE[value],
  })),
  exportControlled: exportControlled.value,
  workspaceId: workspaceId.value,
  add: (email, role, options) =>
    api(
      client.POST('/api/projects/{key}/members', {
        params: { path: path() },
        body: {
          email,
          role: role as Role,
          ...confirmations(options),
        } as components['schemas']['ProjectMemberAdd'],
      }),
    ),
  create: (person, options) =>
    api(
      client.POST('/api/projects/{key}/members/new', {
        params: { path: path() },
        body: {
          ...person,
          role: person.role as Role,
          ...confirmations({ ...options, joinOrg: false }),
        } as components['schemas']['ProjectMemberCreate'],
      }),
    ),
  changeRole: (userId, role) =>
    api(
      client.PATCH('/api/projects/{key}/members/{user_id}', {
        params: { path: { ...path(), user_id: userId } },
        body: { role: role as Role },
      }),
    ),
  remove: (userId) =>
    api(
      client.DELETE('/api/projects/{key}/members/{user_id}', {
        params: { path: { ...path(), user_id: userId } },
      }),
    ),
}))

// For its admins, the workspace comes first, so Add member (and its dialog) appears only once
// the user check can run; a failure of either is the list's error, with Try again.
async function list(query: RosterListQuery<components['schemas']['ProjectRole']>) {
  if (canManage.value && !workspaceId.value) {
    workspaceId.value = (
      await api(
        client.GET('/api/orgs/{org_id}', {
          params: { path: { org_id: loaded.value!.organization_id } },
        }),
      )
    ).workspace_id
  }
  return api(client.GET('/api/projects/{key}/members', { params: { path: path(), query } }))
}

// A 403 in a dialog: the project's actions changed too (its buttons, the export-control flag). If
// the project is gone with them, focus moves to the new page's h1, on a visit's first page too
// (UI-SHL-9, TD-90).
const refused = () => reload()
</script>

<template>
  <NotFoundView v-if="notFound" />
  <div v-else class="flex flex-col gap-6">
    <ProjectPageLoading
      v-if="!loaded"
      :project="project"
      :title="key.toUpperCase()"
      :rows="4"
      @retry="retry"
    />
    <RosterPage
      v-else
      :key="loaded.id"
      :title="`${loaded.name} members`"
      list-name="Members"
      thing="the members"
      :roster="roster"
      :list="list"
      manage="project_member.manage"
      remove-label="Remove from project"
      :can-show-deactivated="canManage"
      :role-labels="PROJECT_ROLE"
      allowed
      :who-to-ask="WHO_TO_ASK"
      :saved="{ projectId: loaded.id, list: 'project_members' }"
      hidden
      :switch-label="`Add current ${route.params.orgSlug} member`"
      @refused="refused"
      @switch="picker?.open()"
    >
      <template #header="{ add }">
        <ProjectHeader
          :project="loaded"
          page="members"
          :trail="[{ label: 'Settings', to: settingsLink(loaded) }, { label: 'Members' }]"
        >
          <Button v-if="canManage && workspaceId" @click="add()">Add member</Button>
          <MoreActionsMenu
            v-if="allows(loaded, 'project.view_access')"
            :name="loaded.name"
            :actions="[
              {
                label: 'Access review',
                run: () => router.push({ name: 'project-access', params: { key: loaded!.key } }),
              },
            ]"
          />
        </ProjectHeader>
        <ProjectSettingsTabs :project="loaded" current="members" />
      </template>
      <template #dialogs="{ done, refused: rosterRefused, add }">
        <!-- Mounted whatever the actions: a 403 reload mustn't take it away while it's open. -->
        <AddMemberDialog
          ref="picker"
          :fallback-focus="focusHeading"
          :project-key="loaded.key"
          :roles="roster.roles"
          :export-controlled="!!roster.exportControlled"
          @done="done"
          @refused="rosterRefused"
          @back="add()"
        />
      </template>
    </RosterPage>
    <!-- Outside the busy region, where a screen reader holds changes back until it's done. -->
    <p class="sr-only" aria-live="polite">
      {{ project.loading.value && !loaded ? 'Loading the project…' : '' }}
    </p>
  </div>
</template>
