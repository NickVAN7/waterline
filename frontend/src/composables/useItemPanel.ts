/**
 * The item open in a list's side panel (UI-SHL-11), for every list that has one: which it is, from
 * the URL (`?open=TA-7`); opening, swapping, and closing the panel with it; the question before
 * unsaved edits are lost (DL-323); and where a deleted item went. The page keeps what the panel
 * shows, and binds `panel`, `detail`, and `discarding` in its template. Called in `setup`: it
 * registers the route guards.
 */
import { computed, nextTick, ref, watch, type Ref } from 'vue'
import {
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
  type RouteLocationNormalized,
  useRoute,
  useRouter,
} from 'vue-router'

import { focusHeading } from '@/app/routeFocus'
import type ConfirmDialog from '@/components/ConfirmDialog.vue'
import type ItemPanel from '@/components/ItemPanel.vue'
import { useAnnouncer } from '@/composables/useAnnouncer'

export function useItemPanel<
  Id extends string | number,
  Detail extends { dirty: boolean },
>(options: {
  /** The item `?open=` names ("TA-7" → 7), or null for anything else. */
  parse: (open: string) => Id | null
  /** Back again: 7 → "TA-7". */
  format: (id: Id) => string
  projectKey: () => string
  /** No panel while the list may not be shown. */
  allowed: Ref<boolean>
  /** The page's other tabs, route name → "the backlog", for the question about unsaved edits. */
  tabs?: Record<string, string>
  /** After Keep editing: a list with a selection puts it back on the open item. */
  kept?: () => void
  /** Loads the list again, after a delete in the panel. */
  reload: () => Promise<unknown>
  /** What's said of a deleted item: by default, that it's in Trash. */
  deletedText?: (id: string) => string
}) {
  const { parse, format, projectKey, allowed, tabs = {}, kept, reload } = options
  const { deletedText = (id: string) => `${id} moved to Trash.` } = options
  const route = useRoute()
  const router = useRouter()

  // The item the URL names, or null.
  const openId = computed(() => parse(String(route.query.open ?? '')))
  const panel = ref<InstanceType<typeof ItemPanel>>()
  // What the panel holds: kept while it closes, so focus goes back before its content does.
  const panelId = ref(null) as Ref<Id | null>
  let bySelection = false
  watch(
    () => (allowed.value ? openId.value : null),
    async (id, was) => {
      if (!id) return panel.value?.close()
      panelId.value = id
      await nextTick()
      // A selection that opened it keeps focus on the list (DL-435); the ID or Open moves it.
      const takeFocus = !bySelection
      bySelection = false
      if (!was) await panel.value?.open({ takeFocus })
      else await panel.value?.swapped({ takeFocus })
    },
    { immediate: true },
  )

  /** Opens an item; `bySelection` when selecting it in the list did, which keeps focus there. */
  function go(id: Id, { bySelection: selected = false } = {}) {
    bySelection = selected && id !== panelId.value
    // Already open: the same address goes nowhere, so the title takes focus, as opening gives it.
    if (id === panelId.value) return panel.value?.focusTitle()
    const to = { query: { ...route.query, open: format(id) } }
    // Another item swaps in, in place: Back still closes the panel.
    void (panelId.value ? router.replace(to) : router.push(to))
  }

  // Unsaved edits in the panel (DL-323): Close, Esc, Back, another item, Open full page, and another
  // tab each change the route, so each asks here first, naming the item being left and what happens.
  const detail = ref() as Ref<Detail | undefined>
  const discarding = ref<InstanceType<typeof ConfirmDialog>>()
  async function keepEdits(to: RouteLocationNormalized): Promise<boolean> {
    if (!detail.value?.dirty || !panelId.value) return true
    const open = format(panelId.value)
    const next = to.name !== route.name ? null : String(to.query.open ?? '')
    if (next === open) return true
    const tab = tabs[String(to.name)]
    const happens =
      next === null
        ? tab
          ? `Switching to ${tab} discards them.`
          : 'Leaving this page discards them.'
        : next
          ? `Opening ${projectKey()}-${next} discards them.`
          : 'Closing the panel discards them.'
    const discard =
      (await discarding.value?.open({
        title: 'Discard your changes?',
        text: `Your edits to ${projectKey()}-${open} aren't saved. ${happens}`,
        button: 'Discard changes',
        variant: 'danger',
        dismiss: 'Keep editing',
        // The panel then focuses the new title, the ID it closes onto, or the new page's h1; an
        // opening by selection keeps focus on the list (DL-435): the dialog returns it there.
        navigates: !bySelection,
      })) ?? true
    if (!discard) {
      // Kept editing: the open item is still the selected one (DL-432), and the next opening is
      // judged afresh.
      bySelection = false
      kept?.()
    }
    return discard
  }
  onBeforeRouteUpdate(keepEdits)
  onBeforeRouteLeave(keepEdits)

  function closed() {
    panelId.value = null
    dismiss()
  }
  // Esc or Close: Back, when the entry before is the list without the panel (it was opened here),
  // so history doesn't gain an entry per opening; otherwise (a shared link) the list replaces it.
  function dismiss() {
    if (!route.query.open) return
    const query = { ...route.query }
    delete query.open
    const list = router.resolve({ query })
    if (router.options.history.state.back === list.fullPath) router.back()
    else void router.replace(list)
  }

  // Where a deleted item went: set in another task once the page is there, so the live region that
  // holds it is read (UI-FRM-6). From the item's page (`history.state.deleted`) it's said once, not
  // again on a reload of this entry (the browser keeps the entry's state).
  const { said, announce } = useAnnouncer()
  const sayDeleted = (id: string) => announce(deletedText(id))
  const arrived = router.options.history.state.deleted as string | undefined
  if (window.history.state?.deleted)
    window.history.replaceState({ ...window.history.state, deleted: undefined }, '')
  watch(
    allowed,
    (shownNow) => {
      if (shownNow && arrived && !said.value) sayDeleted(arrived)
    },
    { immediate: true },
  )
  // Deleted in the panel: it closes onto the list, focus on the h1 rather than the row's link,
  // which may be gone.
  async function deleted(id: string) {
    panel.value?.close({ returnFocus: false })
    sayDeleted(id)
    await reload()
    await focusHeading()
  }

  return { panelId, panel, detail, discarding, go, dismiss, closed, deleted, said }
}
