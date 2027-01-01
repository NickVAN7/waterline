<script setup lang="ts">
// The project selector (UI-SHL-6): a menu button showing the selected project, opening a popover
// headed by the current org's name, of links to that org's projects, then "All projects" (a menu
// row with an arrow, set apart from the projects by a rule) and "New project" for those who may create one
// (`project.create`), lined up with the rows, which opens the create dialog (DL-137). It opens on
// the first page of projects; its filter searches the org's projects on the server (DL-422, TD-38).
import { computed, ref } from 'vue'

import { api, client } from '@/api/client'
import Button from '@/components/Button.vue'
import Icon from '@/components/Icon.vue'
import { allows } from '@/composables/allowedActions'
import { useLoad } from '@/composables/useLoad'
import { useCurrentOrgStore } from '@/stores/currentOrg'
import CreateProjectDialog from '@/views/project/CreateProjectDialog.vue'

import LinkPopover from './LinkPopover.vue'

const nav = useCurrentOrgStore()
const popover = ref<InstanceType<typeof LinkPopover>>()
const creator = ref<InstanceType<typeof CreateProjectDialog>>()

function newProject(close: () => void) {
  close()
  popover.value?.focus()
  void creator.value?.open()
}

const PROJECTS_LIMIT = 50
const q = ref('')

// Loaded on each open and each search; `useLoad` keeps only the latest answer, so a slow one from
// another org, or for older text, never lands here.
const page = useLoad(() =>
  api(
    client.GET('/api/orgs/{org_id}/projects', {
      params: {
        path: { org_id: nav.org!.id },
        query: { limit: PROJECTS_LIMIT, sort: 'name', ...(q.value ? { q: q.value } : {}) },
      },
    }),
  ),
)

// The org's starred projects, loaded once per opening (not per search); failing, the plain list shows.
const favorites = useLoad(() =>
  api(
    client.GET('/api/orgs/{org_id}/projects', {
      params: {
        path: { org_id: nav.org!.id },
        query: { favorite: true, limit: PROJECTS_LIMIT, sort: 'name' },
      },
    }),
  ),
)

// What started the load: a typed search's failure is the user's own action, an alert at once
// (UI-FBK-2); only Try again shows its pending state.
const searched = ref(false)
const retrying = ref(false)

function load() {
  if (nav.org) void page.run()
}

function loadAll() {
  load()
  if (nav.org) void favorites.run()
}

function opened() {
  q.value = ''
  searched.value = false
  retrying.value = false
  loadAll()
}

function search(term: string) {
  q.value = term
  searched.value = true
  retrying.value = false
  load()
}

function tryAgain() {
  retrying.value = true
  if (q.value) load()
  else loadAll()
}

const loading = computed(() => page.loading.value || favorites.loading.value)

// Nothing listed while loading, so the last org's projects never show under this one.
const projects = computed(() =>
  loading.value || page.error.value ? [] : (page.data.value?.items ?? []),
)

// The last load failed, or a Try again after a failure is running, until both its loads end.
const failedOnce = computed(() => page.failures.value > 0 || (retrying.value && loading.value))

const emptyText = computed(() => {
  if (loading.value) return 'Loading projects…'
  return q.value ? 'No projects match.' : 'No projects to show.'
})

type Project = (typeof projects.value)[number]
const toLink = (project: Project) => ({
  id: project.id,
  label: project.name,
  detail: project.key,
  to: {
    name: 'project-home',
    params: { orgSlug: project.organization_slug, key: project.key },
  },
})

// Favorites first, then the rest without them; none while searching or when their load failed.
const favoriteLinks = computed(() =>
  q.value || loading.value || favorites.error.value
    ? []
    : (favorites.data.value?.items ?? []).map(toLink),
)
const restLinks = computed(() => {
  const starred = new Set(favoriteLinks.value.map((link) => link.id))
  return projects.value.filter((project) => !starred.has(project.id)).map(toLink)
})
const groups = computed(() =>
  favoriteLinks.value.length && projects.value.length
    ? [
        { label: 'Favorites', icon: 'star' as const, links: favoriteLinks.value },
        { label: `All projects in ${nav.org?.name}`, links: restLinks.value },
      ]
    : undefined,
)
const links = computed(() =>
  groups.value ? groups.value.flatMap((group) => group.links) : projects.value.map(toLink),
)
</script>

<template>
  <LinkPopover
    v-if="nav.org"
    ref="popover"
    name="Projects"
    singular="project"
    wide
    :links="links"
    :groups="groups"
    :current-id="nav.project?.id"
    :busy="loading"
    search
    :total="loading || page.error.value ? undefined : page.data.value?.total"
    @open="opened"
    @filter="search"
  >
    <template #button>
      <span class="sr-only">Project: </span>{{ nav.project?.name ?? 'Choose a project' }}
    </template>
    <template #header>
      <p class="m-0 border-b border-border-subtle pr-2 pb-2 pl-3 font-semibold">
        {{ nav.org.name }}
      </p>
    </template>
    <template #empty>
      <!-- Kept while Try again runs, so focus stays on it (UI-FBK-15). -->
      <div v-if="failedOnce" class="flex flex-col items-start gap-2">
        <!-- A failed Try again is a new alert, announced (UI-FBK-2), once the list isn't busy. -->
        <span
          id="project-selector-error"
          :key="`${page.failures.value}-${loading}`"
          :role="!loading && (page.failures.value > 1 || searched) ? 'alert' : undefined"
        >
          Couldn't load the projects.
        </span>
        <Button
          variant="secondary"
          aria-describedby="project-selector-error"
          :pending="loading && retrying"
          pending-label="Trying…"
          @click="tryAgain"
        >
          Try again
        </Button>
      </div>
      <template v-else>{{ emptyText }}</template>
    </template>
    <template #footer="{ close }">
      <div class="flex flex-col border-t border-border-subtle pt-2">
        <RouterLink
          :to="{ name: 'org-projects', params: { orgSlug: nav.org.slug } }"
          class="flex min-h-(--control-height) items-center justify-between gap-2 rounded-md pr-2 pl-3 font-medium text-text no-underline hover:bg-hover"
          @click="close"
        >
          All projects<Icon name="chevron-right" />
        </RouterLink>
        <button
          v-if="allows(nav.org, 'project.create')"
          type="button"
          class="flex min-h-(--control-height) items-center rounded-md pr-2 pl-3 text-left text-text hover:bg-hover"
          @click="newProject(close)"
        >
          New project
        </button>
      </div>
    </template>
  </LinkPopover>
  <!-- Out of the sidebar's nav landmark (and its hidden state below 48 rem). -->
  <Teleport to="body">
    <CreateProjectDialog v-if="nav.org" ref="creator" :org="nav.org" />
  </Teleport>
</template>
