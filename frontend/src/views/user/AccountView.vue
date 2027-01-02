<script setup lang="ts">
// Account settings (design-doc §4): your profile, the System / Light / Dark theme (UI-TOK-2,
// DL-164: applied as soon as it's chosen), a link to change your password, its own page
// (DL-137), your sessions (DL-298), and your saved filters (DL-450). Opened at `#saved-filters`
// (the filter bar's Manage saved filters), focus goes to that section's heading, not the h1, except
// on a first load (DL-450, UI-SHL-9).
import { BUTTON_BASE, VARIANTS } from '@/components/Button.vue'
import { computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'

import { settlePage } from '@/app/routeFocus'

import PageHeader from '@/components/PageHeader.vue'
import { type ThemeChoice, useTheme } from '@/composables/useTheme'
import { useCurrentOrgStore } from '@/stores/currentOrg'

import ProfileForm from './ProfileForm.vue'
import SavedFiltersSection from './SavedFiltersSection.vue'
import SessionsSection from './SessionsSection.vue'

// Account belongs to no project, so none stays selected (UI-SHL-6); the org stays.
useCurrentOrgStore().clearProject()

const route = useRoute()
onMounted(() =>
  settlePage(route.hash === '#saved-filters' ? document.getElementById('saved-filters') : null),
)

const { choice, choose } = useTheme()
const theme = computed({ get: () => choice.value, set: choose })

const THEMES: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'System (follows your device)' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]
</script>

<template>
  <div class="flex max-w-(--content-narrow) flex-col gap-8">
    <PageHeader title="Account settings" />
    <section
      aria-labelledby="profile-heading"
      class="flex flex-col gap-4 border-t border-border-subtle pt-6 first-of-type:border-t-0 first-of-type:pt-0"
    >
      <h2 id="profile-heading" class="m-0 text-xl font-semibold">Profile</h2>
      <ProfileForm />
    </section>
    <section
      aria-labelledby="appearance-heading"
      class="flex flex-col gap-4 border-t border-border-subtle pt-6 first-of-type:border-t-0 first-of-type:pt-0"
    >
      <h2 id="appearance-heading" class="m-0 text-xl font-semibold">Appearance</h2>
      <fieldset class="m-0 flex flex-col gap-2 border-0 p-0" aria-describedby="theme-note">
        <legend class="mb-2 p-0 font-medium">Theme</legend>
        <p id="theme-note" class="m-0 text-sm text-text-muted">Saved in this browser only.</p>
        <label v-for="option in THEMES" :key="option.value" class="flex items-center gap-2">
          <input
            v-model="theme"
            type="radio"
            name="theme"
            :value="option.value"
            class="size-(--target-min) shrink-0"
          />
          {{ option.label }}
        </label>
      </fieldset>
    </section>
    <section
      aria-labelledby="password-heading"
      class="flex flex-col gap-4 border-t border-border-subtle pt-6 first-of-type:border-t-0 first-of-type:pt-0"
    >
      <div class="flex flex-col gap-1">
        <h2 id="password-heading" class="m-0 text-xl font-semibold">Password</h2>
        <p class="m-0 text-text-muted">Changing it signs you out everywhere else.</p>
      </div>
      <!-- A link, since it goes to its own page, drawn as a secondary button (owner, S2 feedback). -->
      <RouterLink
        :to="{ name: 'account-password' }"
        :class="[BUTTON_BASE, VARIANTS.secondary, 'self-start']"
        >Change password</RouterLink
      >
    </section>
    <SavedFiltersSection />
    <SessionsSection />
  </div>
</template>
