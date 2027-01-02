<script setup lang="ts">
// One labelled group of an item's details (DL-448, DL-451, DL-452): Overview, People, or Planning,
// inside `ItemDetails`, its `h3` over the grid of term and value (DL-325, DL-326), in view and edit mode
// alike, so a field takes its value's place in the same group. `list`: the grid is the `dl` (view
// mode), one column of close rows (DL-491); otherwise a two-column `div` for the form's fields, the
// facts that stay in `dl`s of their own.
// Not a named region: four nested ones per item would crowd the landmarks list; `ItemDetails` is
// the region, and each group is found by its heading (S3-C32a's ui-reviewer).
defineProps<{ heading: string; list?: boolean }>()
</script>

<template>
  <section class="flex flex-col gap-3">
    <h3 class="m-0 text-base font-semibold">{{ heading }}</h3>
    <component
      :is="list ? 'dl' : 'div'"
      class="m-0 grid"
      :class="list ? 'gap-y-1.5' : 'gap-x-6 gap-y-3 @sm:grid-cols-2'"
    >
      <slot />
    </component>
  </section>
</template>
