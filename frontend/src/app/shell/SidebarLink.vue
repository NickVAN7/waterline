<script setup lang="ts">
// A sidebar link (UI-SHL-5). The page you're on has `aria-current="page"` and is marked by more
// than color: the 3 px accent bar at its leading edge and bolder text, with no hover tint over it
// (UI-TOK-9). A page with tabs is current on each of them (`alsoOn`: Tasks on its board, DL-430).
import { useRoute, type RouteLocationRaw } from 'vue-router'

const props = defineProps<{ to: RouteLocationRaw; alsoOn?: string[] }>()
const route = useRoute()
const also = () => !!props.alsoOn?.includes(String(route.name))
</script>

<template>
  <RouterLink v-slot="{ href, navigate, isExactActive }" :to="to" custom>
    <a
      :href="href"
      :aria-current="isExactActive || also() ? 'page' : undefined"
      :class="[
        'flex items-center gap-2 rounded-md py-1 pr-2 text-text no-underline',
        // The bar only on the current link: forced colors draw a transparent border too, so every
        // link would show it (UI-TOK-9, TD-112). The others get its width as padding (1 + 3 + 8).
        isExactActive || also()
          ? 'ml-px border-l-3 border-accent bg-selected pl-2 font-semibold'
          : 'pl-3 hover:bg-hover',
      ]"
      @click="navigate"
    >
      <slot />
    </a>
  </RouterLink>
</template>
