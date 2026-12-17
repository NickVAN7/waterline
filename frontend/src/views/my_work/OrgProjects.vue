<script setup lang="ts">
// One organization's projects on My work (DL-329, DL-330, DL-349, DL-359): its heading (the org's
// name, or "Projects" when it's the user's only org) with how many open projects of it they can
// open, its first open projects ("Showing 5 of N projects" past them, DL-368) with "All N
// projects", its org list, counted as that list counts (all but the archived), left out when
// that's none. "No open projects" where the rows would be when it has none.
import { computed } from 'vue'

import type { components } from '@/api/schema'
import { allows } from '@/composables/allowedActions'
import { useCurrentOrgStore } from '@/stores/currentOrg'

import MyProjectRows from './MyProjectRows.vue'

type MyProject = components['schemas']['MyProjectItem']

const props = defineProps<{
  /** The section's id, its heading's `${id}-heading`. */
  id: string
  org: components['schemas']['OrgWork']
  heading: string
  starring: string
  /** The page is reloading (after a star): the section is busy, as `MyWorkSection`'s are. */
  loading: boolean
}>()
defineEmits<{ toggle: [list: string, project: MyProject, index: number] }>()

// The name links to the org's overview for its admins; a lone org's "Projects" heading stays plain.
// `OrgWork` has no allowed actions, so they come from the org's entry in the store.
const store = useCurrentOrgStore()
const linked = computed(
  () =>
    props.heading === props.org.name &&
    allows(
      store.orgs.find((o) => o.id === props.org.id),
      'org_member.manage',
    ),
)
const projectsCount = (n: number) => (n === 1 ? '1 project' : `${n} projects`)
// Each org's stars are named apart, so focus returns to the right one after a star change.
const openList = computed(() => `org-${props.org.id}`)
</script>

<template>
  <section
    :aria-labelledby="`${id}-heading`"
    :aria-busy="loading ? 'true' : 'false'"
    class="flex flex-col gap-3"
  >
    <div class="flex flex-wrap items-baseline gap-x-3">
      <h2 :id="`${id}-heading`" class="m-0 text-lg font-semibold">
        <RouterLink
          v-if="linked"
          :to="{ name: 'org-overview', params: { orgSlug: org.slug } }"
          class="inline-flex min-h-(--target-min) items-center"
          >{{ heading }}</RouterLink
        >
        <template v-else>{{ heading }}</template>
      </h2>
      <span class="text-sm text-text-muted">{{ projectsCount(org.total) }}</span>
    </div>
    <MyProjectRows
      v-if="org.projects.length"
      :projects="org.projects"
      :list="openList"
      :starring="starring"
      @toggle="(project, index) => $emit('toggle', openList, project, index)"
    />
    <p v-else class="m-0 text-sm text-text-muted">No open projects</p>
    <!-- Nothing when the org's list would show nothing: every project here is archived (DL-359). -->
    <div
      v-if="org.total > org.projects.length || org.listed_total"
      class="flex flex-wrap items-baseline gap-x-3"
    >
      <p v-if="org.total > org.projects.length" class="m-0 text-sm text-text-muted">
        Showing {{ org.projects.length }} of {{ org.total }} projects
      </p>
      <RouterLink
        v-if="org.listed_total"
        :to="{ name: 'org-projects', params: { orgSlug: org.slug } }"
        class="inline-flex min-h-(--target-min) items-center text-sm"
        >All {{ projectsCount(org.listed_total) }}</RouterLink
      >
    </div>
  </section>
</template>
