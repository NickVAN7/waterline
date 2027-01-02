/**
 * What a task's and a requirement's detail views share (R16.10, S4-C16a), on the page and in the
 * side panel: loading the item and settling the page on it (UI-SHL-9), a Try again that focuses
 * the host's heading (UI-FBK-15), the action failure's alert and the announcer (UI-FRM-6,
 * UI-FRM-7), the status change, edit mode's open, close, save, refusal and gone (F17), focus back
 * on the status button, Actions, or the heading, a restriction's save, and the bottom tabs'
 * bar. Each view keeps what differs: its statuses, its menu's more actions, its messages' words.
 */
import { computed, nextTick, ref, watch, type Ref } from 'vue'

import { ApiError } from '@/api/client'
import type { components } from '@/api/schema'
import { replacedPage, settlePage, syncTitle } from '@/app/routeFocus'
import type ItemActionsMenu from '@/components/ItemActionsMenu.vue'
import type StatusMenu from '@/components/StatusMenu.vue'
import { TAB_TEXT } from '@/components/tabLook'
import { allows, type Action } from '@/composables/allowedActions'
import { messageFor, useActionFailure } from '@/composables/useActionFailure'
import { useAnnouncer } from '@/composables/useAnnouncer'
import { useLoad } from '@/composables/useLoad'

type Level = components['schemas']['RestrictionLevel']
type Category = components['schemas']['RestrictionCategory']
type Item = {
  number: number
  version: number
  title: string
  status: string
  restriction_level: Level | null
  restriction_categories: Category[]
  allowed_actions: Action[]
}

export type ItemDetailProps = {
  project: components['schemas']['ProjectRead']
  number: number
  inPanel?: boolean
  reloadProject: () => Promise<boolean>
  focusHeading: () => void | Promise<void>
}

export function useItemDetail<T extends Item, S extends string>(options: {
  props: ItemDetailProps
  /** The item's GET, its status PATCH and its restriction PUT, each typed by its own path. */
  load: () => Promise<T>
  patchStatus: (number: number, version: number, status: S) => Promise<T>
  putRestriction: (
    number: number,
    body: { level: Level | null; categories: Category[] },
  ) => Promise<T>
  noun: 'task' | 'requirement'
  /** Its ID as shown ("ERP-TA-4"). */
  id: Ref<string>
  onChanged: (item: T) => void
  onGone: () => void
  /** Whether ⋯ More actions has anything, read lazily (the view's menu is built after this). */
  hasMore: () => boolean
  editForm: Ref<{ focus: () => unknown } | undefined>
  /** The status's label, for "Status: …" once a change is saved. */
  statusLabel: (item: T) => string
  /** The words for a refused status change (a 403). */
  forbidden: (status: S) => string
}) {
  const { props, noun, id } = options
  const item = useLoad(options.load)
  void item.run()
  const gone = computed(() => item.error.value?.status === 404)
  watch(gone, (is) => is && options.onGone())
  watch(item.data, (shown) => shown && options.onChanged(shown))
  // On the page, the h1 is the item's title, there only once it loads: the page settles then
  // (UI-SHL-9); a failure has an h1 of its own to settle on.
  watch(
    () => !!item.data.value,
    async (has, had) => {
      if (!props.inPanel && has && !had) await settlePage()
    },
  )
  watch(
    () => !!item.error.value,
    async (failed) => {
      if (!props.inPanel && failed && !item.data.value) await settlePage()
    },
  )
  // A title changed in place (a save, a reload) renames the page too (UI-SHL-9).
  watch(
    () => item.data.value?.title,
    async (title, was) => {
      if (!props.inPanel && title && was && title !== was) await syncTitle()
    },
  )
  // A Try again that loads it sends focus to the host's heading, its button gone (UI-FBK-15): in
  // the panel its title, not the page's h1 behind it, which `useLoad`'s `retry` would focus.
  async function retry() {
    if (await item.run()) await props.focusHeading()
  }
  // What a change on the page alters, so History reloads to show it: a restriction change doesn't
  // bump `version` (DL-168).
  const historyStamp = computed(() => {
    const shown = item.data.value
    return shown
      ? [shown.version, shown.restriction_level, shown.restriction_categories.join()].join('|')
      : ''
  })
  // A refused change reloads what the user may do (UI-FRM-7), then the item.
  async function reload() {
    if (await props.reloadProject()) await item.run()
  }

  const failure = useActionFailure()
  const changing = ref(false)
  const actionsMenu = ref<InstanceType<typeof ItemActionsMenu>>()
  const statusMenu = ref<InstanceType<typeof StatusMenu>>()

  // A change that succeeds is said (WCAG 4.1.3): cleared, then set in another task, so the same
  // words are read again (UI-FRM-6).
  const announcer = useAnnouncer()
  function announce(text: string) {
    failure.quiet()
    announcer.announce(text)
  }
  const RETRY = "Couldn't change the status. Try again in a moment."
  const CONFLICT = `Someone changed this ${noun} since you opened it. The page now shows the latest; change the status again if you still need to.`

  async function changeStatus(next: S) {
    const shown = item.data.value
    if (!shown || next === shown.status) return
    changing.value = true
    failure.message.value = ''
    announce('Changing the status…')
    try {
      item.data.value = await options.patchStatus(shown.number, shown.version, next)
      announce(`Status: ${options.statusLabel(item.data.value)}`)
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
      // "Changing…" may still be on its timer: a fast failure would bring it back after the alert.
      announcer.quiet()
      // A 403 reloads what the user may do; a 409 reloads the item. If that reload fails, the old
      // data is still showing, so the message mustn't say it's the latest. The menu that held
      // focus may be gone with the permission: the alert takes it (UI-FRM-7).
      if (error.status === 403) await reload()
      const reloaded = error.status === 409 && (await item.run())
      await failure.show(
        messageFor(error.status, {
          403: options.forbidden(next),
          409: reloaded ? CONFLICT : RETRY,
          other: RETRY,
        }),
        error,
      )
    } finally {
      changing.value = false
    }
  }

  // The menu's button, or the heading when the menu has nothing to show (the inputs the header
  // passes it).
  const hasActions = computed(() => allows(item.data.value, `${noun}.update`) || options.hasMore())
  const focusActions = () => (hasActions.value ? actionsMenu.value?.focus() : props.focusHeading())
  // The failure is the status change's: back to its button, while it's there.
  const dismiss = () =>
    failure.dismiss(() => (statusMenu.value ? statusMenu.value.focus() : focusActions()))

  // No screen shows the categories (DL-485): they're sent back as the item was last read, so a
  // reload after a refusal doesn't send stale ones.
  async function saveRestriction(number: number, level: Level | null) {
    const categories = item.data.value!.restriction_categories
    item.data.value = await options.putRestriction(number, { level, categories })
  }

  const editing = ref(false)
  // Edit mode's heading, in place of the title the form holds (F17, DL-395).
  const editingTitle = computed(() => `Editing ${id.value}`)
  async function edit() {
    // The form would hold the version the status change is about to replace, its save a 409.
    if (changing.value) return
    failure.message.value = ''
    editing.value = true
    await nextTick()
    await options.editForm.value?.focus()
  }
  // Back to the page, focus on Actions, or on the heading when the menu has nothing to show.
  async function closeEdit() {
    editing.value = false
    await nextTick()
    await focusActions()
  }
  const SAVED = noun === 'task' ? 'Task saved.' : 'Requirement saved.'
  async function edited(saved: T) {
    item.data.value = saved
    announce(SAVED)
    await closeEdit()
  }
  // Refused: the page reloads what the user may do; the form stays, with what was typed, while
  // they still may edit (UI-FRM-7), or goes with its alert, the page's own saying why.
  async function editRefused() {
    await reload()
    if (allows(item.data.value, `${noun}.update`)) return
    editing.value = false
    await failure.show(`You don't have permission to edit this ${noun}.`, undefined)
  }
  // Gone since it loaded: the reload brings the not-found page, whose h1 takes focus on a visit's
  // first page too (UI-SHL-9, TD-90), or the panel's note, after its title.
  async function editGone() {
    editing.value = false
    await item.run()
    if (props.inPanel) await props.focusHeading()
    else await replacedPage()
  }

  return {
    item,
    gone,
    retry,
    historyStamp,
    reload,
    failure: failure.message,
    failures: failure.count,
    failureAlert: failure.alert,
    failureSaid: failure.said,
    failureReference: failure.reference,
    said: announcer.said,
    announce,
    changing,
    changeStatus,
    actionsMenu,
    statusMenu,
    dismiss,
    saveRestriction,
    editing,
    editingTitle,
    edit,
    closeEdit,
    edited,
    editRefused,
    editGone,
  }
}

/**
 * The bottom tabs' bar: a border on the current one only, so forced colors show it there and
 * nowhere else (a transparent border is drawn too; UI-TOK-9, TD-112). The text is the strips'
 * (`TAB_TEXT`), whose `font-medium` undoes Aura's tab weight (600) on every tab. The bottom padding,
 * bar, and line are its own: it sits on Aura's line under the list, which clips, so a tab pulled
 * over the line, as the strip's classes pull theirs, would lose a pixel.
 */
export const tabPt = {
  root: ({ context }: { context: { active: boolean } }) => ({
    class: [
      TAB_TEXT,
      // The bar's 3 px come out of the current one's padding, so every label sits level.
      context.active
        ? 'border-b-3 border-accent pb-2.25 text-text'
        : 'pb-3 text-text-muted hover:text-text',
    ],
  }),
}
