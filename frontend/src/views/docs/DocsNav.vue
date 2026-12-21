<script setup lang="ts">
// Documentation in the sidebar, on a docs route (DL-338, UI-SHL-5): the landing page, then each
// group's pages, the one being read marked as admin pages are. Each group collapses (S4-C20): open
// when it holds the page being read; a group the reader opens or closes stays so until the page
// changes, which redraws every group (keyed by the page) so only the new page's is open.
import { useRoute } from 'vue-router'

import SidebarLink from '@/app/shell/SidebarLink.vue'

import { GROUPS, PAGES } from './guide'

const route = useRoute()

const groups = GROUPS.map((name, index) => ({
  name,
  id: `docs-nav-${index}`,
  pages: PAGES.filter((page) => page.group === name),
}))
</script>

<template>
  <nav aria-label="Documentation" class="flex flex-col gap-4">
    <SidebarLink :to="{ name: 'docs' }">Documentation</SidebarLink>
    <details
      v-for="group in groups"
      :key="`${group.name}:${route.params.slug}`"
      :open="group.pages.some((page) => page.slug === route.params.slug)"
      class="border-t border-border-subtle pt-2 first-of-type:border-t-0 first-of-type:pt-0"
    >
      <summary class="cursor-pointer rounded px-2 py-1 text-sm font-semibold text-text">
        <span :id="group.id">{{ group.name }}</span>
      </summary>
      <ul :aria-labelledby="group.id" class="m-0 mt-1 flex list-none flex-col gap-1 pl-3">
        <li v-for="page in group.pages" :key="page.slug">
          <SidebarLink :to="{ name: 'docs-page', params: { slug: page.slug } }">{{
            page.title
          }}</SidebarLink>
        </li>
      </ul>
    </details>
  </nav>
</template>
