<script setup lang="ts">
// An item's details (DL-451): its `DetailsGroup`s under one "Details" `h2`, hidden as the groups'
// own headings show what each holds, so they're `h3`s at the token's size for one (`text-base`),
// beside the Description `h2`, in view and edit mode alike (S3-C32a's Impeccable critique).
import { useId } from 'vue'

const headingId = useId()
</script>

<template>
  <section :aria-labelledby="headingId" class="flex flex-col gap-6">
    <h2 :id="headingId" class="sr-only">Details</h2>
    <slot />
  </section>
</template>
