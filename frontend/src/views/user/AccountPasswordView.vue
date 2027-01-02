<script setup lang="ts">
// Change password (`/account/password`; design-doc §4, DL-137): its own page, reached from account
// settings, its trail leading back (DL-327). The forced change is `ChangePasswordView`, on the auth card.
import PageHeader from '@/components/PageHeader.vue'
import { useCurrentOrgStore } from '@/stores/currentOrg'
import ChangePasswordForm from '@/views/auth/ChangePasswordForm.vue'

// Account belongs to no project, so none stays selected (UI-SHL-6); the org stays.
useCurrentOrgStore().clearProject()
</script>

<template>
  <div class="flex max-w-(--content-narrow) flex-col gap-6">
    <PageHeader
      title="Change password"
      :crumbs="[
        { label: 'Account settings', to: { name: 'account' } },
        { label: 'Change password' },
      ]"
    />
    <p class="m-0 text-text-muted">Changing it signs you out everywhere else.</p>
    <ChangePasswordForm />
  </div>
</template>
