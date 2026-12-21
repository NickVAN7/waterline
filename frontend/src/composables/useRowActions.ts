/** The row actions Timeline and Workstreams share (DL-456 (2), S4-C19): focus after an action,
 * and a drop turned into the move request the Move menu sends (UI-SVR-6). Each view keeps its
 * own requests and messages, which differ. */
import { nextTick, ref, type Ref } from 'vue'
import type { DataTableRowReorderEvent } from 'primevue/datatable'

import type { components } from '@/api/schema'
import { focusHeading } from '@/app/routeFocus'

type ItemMove = components['schemas']['ItemMove']

export function useRowActions<Row extends { id: string; name: string }>(options: {
  manages: Ref<boolean>
  newButton: Ref<{ focus: () => void } | undefined>
  move: (row: Row, body: ItemMove, words: string) => void
}) {
  const table = ref<HTMLElement>()

  /** Focus on the actions menu of the row with `id`, or of the row at `index` (the last row if
   * past it), or the page's New button, or the `h1`, in that order. */
  async function focusRow(id: string | null, index = -1) {
    await nextTick()
    const all = [...(table.value?.querySelectorAll<HTMLElement>('tbody tr') ?? [])]
    const row =
      (id && all.find((tr) => tr.dataset.row === id)) ||
      (index >= 0 ? all[Math.min(index, all.length - 1)] : undefined)
    const target = row?.querySelector<HTMLElement>('button')
    if (target) target.focus()
    else if (options.manages.value && options.newButton.value) options.newButton.value.focus()
    else await focusHeading()
  }

  // A drop: the table hands over its reordered copy; the neighbor is the row now before it, or
  // after it at the top, as the backlog's (S4-C18). The list itself changes on the reload.
  function onReorder(event: DataTableRowReorderEvent) {
    if (event.dragIndex === event.dropIndex) return
    const order = event.value as Row[]
    const row = order[event.dropIndex]!
    const before = order[event.dropIndex - 1]
    if (before) options.move(row, { after_id: before.id }, `after ${before.name}`)
    else options.move(row, { before_id: order[1]!.id }, 'to the top')
  }

  return { table, focusRow, onReorder }
}
