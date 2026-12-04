/**
 * A person filter's people (DL-428): the project members its picker searches, and the names of the
 * people a URL names, by id, looked up whenever it names someone new (a reload, a shared link, a
 * person picked). Someone the members list doesn't return (removed, deactivated) stays unnamed:
 * the chip says "Unknown person" unless the host knows them another way. Shared by the backlog
 * and the requirement tree.
 */
import { ref, watch } from 'vue'

import { api, ApiError, client } from '@/api/client'
import { PERSON_PAGE, remaining } from '@/components/PersonPicker.vue'

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** `ids`: the people the URL names, or [] while the list may not be shown. */
export function useMemberNames(projectKey: () => string, ids: () => string[]) {
  const names = ref<Record<string, string>>({})
  const looking = ref(false)
  // Ids already looked up, found or not, so a miss isn't asked for again.
  const asked = new Set<string>()

  watch(
    () => [...new Set(ids())].filter((id) => UUID.test(id) && !asked.has(id)).join(),
    async (wanted) => {
      if (!wanted) return
      const list = wanted.split(',')
      looking.value = true
      try {
        const page = await api(
          client.GET('/api/projects/{key}/members', {
            params: { path: { key: projectKey() }, query: { user_id: list, limit: list.length } },
          }),
        )
        names.value = {
          ...names.value,
          ...Object.fromEntries(page.items.map((m) => [m.user_id, m.name])),
        }
      } catch (error) {
        // The chip says "Unknown person": the filter still applies.
        if (!(error instanceof ApiError)) throw error
      } finally {
        list.forEach((id) => asked.add(id))
        looking.value = false
      }
    },
    { immediate: true },
  )

  /** The people a person filter's picker offers: the project members (`project.view`). */
  async function search(q: string, offset: number) {
    const page = await api(
      client.GET('/api/projects/{key}/members', {
        params: {
          path: { key: projectKey() },
          query: { limit: PERSON_PAGE, offset, ...(q ? { q } : {}) },
        },
      }),
    )
    return { items: page.items, more: remaining(page, offset) }
  }

  return { names, looking, search }
}
