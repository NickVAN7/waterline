<script setup lang="ts">
// An item's details (DL-451): its `DetailsGroup`s under one "Details" `h2`, hidden as the groups'
// own headings show what each holds, so they're `h3`s at the token's size for one (`text-base`),
// beside the Description `h2`, in view and edit mode alike (S3-C32a's Impeccable critique).
// With a `summary` slot (view mode only), the summary facts sit on one wrapping line and the
// groups go behind a closed "More details" (R16.2's pick (b), S4-C16a).
import { useId } from 'vue'

const headingId = useId()
</script>

<template>
  <section :aria-labelledby="headingId" class="flex flex-col gap-6">
    <h2 :id="headingId" class="sr-only">Details</h2>
    <template v-if="$slots.summary">
      <dl class="m-0 flex flex-wrap gap-x-4 gap-y-1"><slot name="summary" /></dl>
      <details>
        <summary
          class="w-fit cursor-pointer min-h-(--target-min) font-medium text-link hover:text-link-hover"
        >
          More details
        </summary>
        <div class="mt-4 flex flex-col gap-6"><slot /></div>
      </details>
    </template>
    <slot v-else />
  </section>
</template>
