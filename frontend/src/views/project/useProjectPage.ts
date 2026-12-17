/**
 * A project page's project (`/{org_slug}/projects/{key}/…`; DL-97): loaded by its key, a stale or
 * wrong org slug or a lowercase key replaced with the project's own, then selected in the shell.
 * A project the user can't see is the not-found page, the same as one that doesn't exist
 * (UI-FBK-14). The route sets `meta.settlesItself`: the page settles once the `h1` is there.
 */
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { api, client } from '@/api/client'
import { focusHeading, redirectInPlace, replacedPage, settlePage } from '@/app/routeFocus'
import { useLoad } from '@/composables/useLoad'
import { useCurrentOrgStore } from '@/stores/currentOrg'

const WHO_TO_ASK_EXPORT =
  "This project's content is export-controlled: only its members can read it. Ask one of its admins to add you."

export function useProjectPage(
  routeName:
    | 'project-home'
    | 'project-requirements'
    | 'project-requirement'
    | 'project-requirement-new'
    | 'project-backlog'
    | 'project-board'
    | 'project-task-new'
    | 'project-task'
    | 'project-members'
    | 'project-trash'
    | 'project-timeline'
    | 'project-workstreams'
    | 'project-activity'
    | 'project-access'
    | 'project-settings',
) {
  const route = useRoute()
  const router = useRouter()
  const nav = useCurrentOrgStore()

  const key = String(route.params.key)
  const project = useLoad(() =>
    api(client.GET('/api/projects/{key}', { params: { path: { key: key.toUpperCase() } } })),
  )
  // A page left before its project loads must not select it afterwards (My work clears it).
  let left = false
  onBeforeUnmount(() => (left = true))
  const notFound = computed(() => project.error.value?.status === 404)

  /** Once loaded: the project's own URL, or it becomes the selected project. False if redirected. */
  async function opened(): Promise<boolean> {
    if (left) return false
    const loaded = project.data.value
    if (!loaded) return true
    const orgSlug = nav.orgs.find((o) => o.id === loaded.organization_id)?.slug
    if (orgSlug && (orgSlug !== route.params.orgSlug || key !== loaded.key)) {
      await redirectInPlace(() =>
        // The route's other params (a requirement's number) and its query (an open item) come along.
        router.replace({
          name: routeName,
          params: { ...route.params, orgSlug, key: loaded.key },
          query: route.query,
        }),
      )
      return false
    }
    nav.select(loaded)
    return true
  }

  onMounted(async () => {
    await project.run()
    if (await opened()) await settlePage()
  })

  // Try again (UI-FBK-15): focus goes to the `h1` once it loads.
  async function retry() {
    if ((await project.run()) && (await opened())) await focusHeading()
  }

  /** After a refusal: the project read again, what the user may do with it, the shell's project
   * too (UI-FRM-7). If the page has turned into another (the project gone, or `stillShown`
   * false), it settles as a navigation does: title, and focus on the new `h1`, on a visit's first
   * page too, since the user acted (UI-SHL-9). False when it has. */
  async function reload(stillShown: () => boolean = () => true): Promise<boolean> {
    await project.run()
    if (project.data.value && !left) nav.select(project.data.value)
    if (notFound.value || !stillShown()) {
      await replacedPage()
      return false
    }
    return true
  }

  const exportControlled = computed(
    () => !!project.data.value?.restriction_categories.includes('export_controlled'),
  )
  /** A content page's 403 who-to-ask: an export-controlled project's content is for its members
   * only (design-doc §3.1), whatever the page's own reason. */
  const whoToAsk = (own: string) => (exportControlled.value ? WHO_TO_ASK_EXPORT : own)

  return { key, project, notFound, retry, reload, exportControlled, whoToAsk }
}
