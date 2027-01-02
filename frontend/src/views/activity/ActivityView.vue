<script setup lang="ts">
// A project's Activity (`/{org_slug}/projects/{key}/activity`; design-doc §10, DL-416, DL-446):
// every change logged in the project, newest first, as a cursor feed ("Show more", UI-TBL-9), each
// entry in plain language as on an item's History, led by its item: a requirement's or task's ID
// linking to its page (an approval request's, its requirement's), "Deleted" while it's in the
// trash; a phase or the project named. Over it the filter bar (UI-TBL-10): Item, Person (Me, the
// people chosen, more through the project's members; None is "System", the changes no person
// made), Field, and Date (From and To, the UTC days, DL-446), all in the URL. Content: for those
// with `project.view_activity` (an export-controlled project's inherited admins have none, Q10);
// anyone else who sees the project gets the 403 page. Loading, the not-found page, and the
// redirect are `useProjectPage`'s.
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { api, client } from '@/api/client'
import type { components } from '@/api/schema'
import { ACTIVITY_ITEM, DELETED, HISTORY_FIELD } from '@/app/labels'
import { focusHeading } from '@/app/routeFocus'
import ActivityEntryText from '@/components/ActivityEntryText.vue'
import Badge from '@/components/Badge.vue'
import Button from '@/components/Button.vue'
import CursorFeed from '@/components/CursorFeed.vue'
import EmptyState from '@/components/EmptyState.vue'
import FilterBar, { type EnumFilter, type FilterChanges, isDay } from '@/components/FilterBar.vue'
import { allows } from '@/composables/allowedActions'
import { useListQuery } from '@/composables/useListQuery'
import { useMemberNames, UUID } from '@/composables/useMemberNames'
import ForbiddenView from '@/views/errors/ForbiddenView.vue'
import NotFoundView from '@/views/errors/NotFoundView.vue'
import ProjectHeader from '@/views/project/ProjectHeader.vue'
import ProjectPageLoading from '@/views/project/ProjectPageLoading.vue'
import ProjectSettingsTabs from '@/views/project/ProjectSettingsTabs.vue'
import { settingsLink } from '@/views/project/settings'
import { useProjectPage } from '@/views/project/useProjectPage'

type Entry = components['schemas']['ActivityEntry']
type ItemType = components['schemas']['ActivityEntityType']
type Field = components['schemas']['ActivityField']

const WHO_TO_ASK = "Ask one of the project's admins if you need its activity."

const route = useRoute()
const router = useRouter()
const { key, project, notFound, retry, whoToAsk } = useProjectPage('project-activity')
const loaded = computed(() => project.data.value)
const allowed = computed(() => allows(loaded.value, 'project.view_activity'))

const list = useListQuery({
  limit: 0,
  multi: [
    'entity_type',
    'actor',
    'actor__is_null',
    'field',
    'changed_at__gt',
    'changed_at__lt',
  ] as const,
})
const bar = ref<InstanceType<typeof FilterBar>>()
const onFilter = (changes: FilterChanges) => void router.replace(list.filtered(changes))

// The filters in use: an old link's unknown value is dropped, not sent (it would be the feed's
// 422); own keys only, so `constructor` isn't a field.
const chosen = computed(() => {
  const check: Record<string, (v: string) => boolean> = {
    entity_type: (v) => Object.keys(ACTIVITY_ITEM).includes(v),
    actor: (v) => UUID.test(v) || v === 'me',
    actor__is_null: (v) => v === 'true',
    field: (v) => Object.keys(HISTORY_FIELD).includes(v),
    changed_at__gt: isDay,
    changed_at__lt: isDay,
  }
  const picked: Record<string, string[]> = {}
  for (const [name, values] of Object.entries<string[]>(list.values.value)) {
    const kept = values.filter(check[name]!)
    if (kept.length) picked[name] = name.startsWith('changed_at') ? kept.slice(0, 1) : kept
  }
  // None and people never go together (DL-442): a link with both is System, as its chip says.
  if (picked.actor__is_null) delete picked.actor
  return picked
})
const filtering = computed(() => Object.keys(chosen.value).length > 0)

// The request: the filters as chosen, the bar's `['true']` for None the API's `true`.
const query = computed(() => {
  const c = chosen.value
  return {
    ...(c.entity_type ? { entity_type: c.entity_type as ItemType[] } : {}),
    ...(c.actor ? { actor: c.actor } : {}),
    ...(c.actor__is_null ? { actor__is_null: true } : {}),
    ...(c.field ? { field: c.field as Field[] } : {}),
    ...(c.changed_at__gt ? { changed_at__gt: c.changed_at__gt[0] } : {}),
    ...(c.changed_at__lt ? { changed_at__lt: c.changed_at__lt[0] } : {}),
  }
})
const stamp = computed(() => JSON.stringify(query.value))
const fetchPage = (before?: string) =>
  api(
    client.GET('/api/projects/{key}/activity', {
      params: { path: { key: loaded.value!.key }, query: { ...query.value, before } },
    }),
  )

// The people the loaded entries name: a former member the members list leaves out still has a
// name on the changes they made.
const entryNames = ref<Record<string, string>>({})
const { names, looking, search } = useMemberNames(
  () => loaded.value!.key,
  () => (allowed.value ? (chosen.value.actor ?? []) : []),
)

const said = ref('')
// Said on every reload: a filter change's count may be the same words as before (UI-TBL-3).
watch(stamp, () => (said.value = 'Loading the activity…'))
function onLoaded(feed: { items: Entry[]; next_cursor: string | null }) {
  for (const entry of feed.items)
    if (entry.changed_by_id && entry.changed_by_name)
      entryNames.value[entry.changed_by_id] = entry.changed_by_name
  const count = feed.items.length
  // A cursor feed has no total (UI-TBL-9): the first page's count, and whether there's more.
  said.value = !count
    ? 'No entries'
    : `${count} ${count === 1 ? 'entry' : 'entries'}${feed.next_cursor ? ', and more' : ''}`
}

const upper = (text: string) => text[0]!.toUpperCase() + text.slice(1)
const filters = computed<EnumFilter[]>(() => {
  const people = (chosen.value.actor ?? []).filter((id) => id !== 'me')
  return [
    {
      name: 'entity_type',
      label: 'Item',
      options: Object.entries(ACTIVITY_ITEM).map(([value, label]) => ({ value, label: label! })),
    },
    {
      name: 'actor',
      label: 'Person',
      empty: true,
      emptyLabel: 'System',
      options: [
        { value: 'me', label: 'Me' },
        ...people.map((id) => ({
          value: id,
          label: names.value[id] ?? entryNames.value[id] ?? 'Unknown person',
        })),
      ],
      unknown: looking.value ? 'Loading…' : 'Unknown person',
      search,
    },
    {
      name: 'field',
      label: 'Field',
      // No screen shows the categories (DL-485): offered only while an old link's address has it.
      options: Object.entries(HISTORY_FIELD)
        .filter(
          ([value]) => value !== 'restriction_categories' || chosen.value.field?.includes(value),
        )
        .map(([value, label]) => ({ value, label: upper(label!) })),
    },
    { name: 'changed_at', label: 'Date', date: true, options: [] },
  ]
})

// An entry's item: a requirement's or task's display ID is its route's number. A phase or the
// project is named, never linked, whatever its name ends with.
const ITEM_ID = /-(RQ|TA)-(\d+)$/
const LINKED: ItemType[] = ['requirement', 'task', 'approval_request']
function itemLink(entry: Entry) {
  const match =
    LINKED.includes(entry.entity_type) &&
    entry.entity_name &&
    entry.entity_is_active &&
    ITEM_ID.exec(entry.entity_name)
  if (!match) return null
  return {
    name: match[1] === 'RQ' ? 'project-requirement' : 'project-task',
    params: { orgSlug: route.params.orgSlug, key: loaded.value!.key, number: match[2] },
  }
}
function itemName(entry: Entry) {
  if (entry.entity_type === 'project') return 'the project'
  if (entry.entity_type === 'phase')
    return entry.entity_name ? `the ${entry.entity_name} phase` : 'a deleted phase'
  return entry.entity_name ?? 'a deleted item'
}
</script>

<template>
  <NotFoundView v-if="notFound" />
  <ForbiddenView v-else-if="loaded && !allowed" :who-to-ask="whoToAsk(WHO_TO_ASK)" />
  <div v-else class="flex flex-col gap-6">
    <ProjectPageLoading
      v-if="!loaded"
      :project="project"
      :title="key.toUpperCase()"
      :rows="4"
      @retry="retry"
    />
    <template v-else>
      <ProjectHeader
        :project="loaded"
        page="activity"
        :trail="[{ label: 'Settings', to: settingsLink(loaded) }, { label: 'Activity' }]"
      />
      <ProjectSettingsTabs :project="loaded" current="activity" />
      <FilterBar
        ref="bar"
        :filters="filters"
        :values="chosen"
        :saved="{ projectId: loaded.id, list: 'activity' }"
        @change="onFilter"
      />
      <section aria-labelledby="activity-heading" class="flex flex-col gap-3">
        <h2 id="activity-heading" class="sr-only">Changes</h2>
        <CursorFeed
          :fetch-page="fetchPage"
          :stamp="stamp"
          :focus-heading="focusHeading"
          thing="the activity"
          :noun="['entry', 'entries']"
          empty-heading="No activity yet"
          empty-text="Changes to the project's requirements, tasks, phases, and settings show here, newest first."
          :empty-level="3"
          @loaded="onLoaded"
        >
          <template v-if="filtering" #empty>
            <EmptyState heading="No activity matches these filters" :level="3">
              Try other filters, or clear them.
              <template #action>
                <Button variant="secondary" @click="bar?.clear()">Clear filters</Button>
              </template>
            </EmptyState>
          </template>
          <template #item="{ item: entry }">
            <ActivityEntryText :entry="entry">
              <template #item
                >On
                <RouterLink
                  v-if="itemLink(entry)"
                  :to="itemLink(entry)!"
                  class="font-mono underline"
                  >{{ entry.entity_name }}</RouterLink
                ><span
                  v-else-if="LINKED.includes(entry.entity_type) && entry.entity_name"
                  class="font-mono"
                  >{{ entry.entity_name }}</span
                ><template v-else>{{ itemName(entry) }}</template
                ><template v-if="!entry.entity_is_active && entry.entity_name"
                  >{{ ' '
                  }}<Badge :tone="DELETED.tone" :icon="DELETED.icon">{{
                    DELETED.label
                  }}</Badge></template
                >,{{ ' ' }}</template
              >
            </ActivityEntryText>
          </template>
        </CursorFeed>
      </section>
    </template>
    <!-- Outside the busy region, where a screen reader holds changes back until they're done. -->
    <p class="sr-only" aria-live="polite">{{ said }}</p>
  </div>
</template>
