/** The four moves of an item in an ordered list (UI-SVR-6): Move to top, up, down, and to bottom,
 * each sending its neighbor's id (never a rank, the server decides), and one the item's place
 * rules out kept with its reason (UI-TOK-10). Shared by the Timeline, Workstreams, a task's
 * subtasks, and the backlog's Move to menu. `move` gets the body and how to say where it went. */
import type { components } from '@/api/schema'

import type { MoveAction } from './MoveToMenu.vue'

type ItemMove = components['schemas']['ItemMove']

export function listMoves(
  list: readonly { id: string }[],
  at: number,
  move: (body: ItemMove, words: string) => void,
): MoveAction[] {
  const first = at <= 0 ? 'already first' : undefined
  const last = at === list.length - 1 ? 'already last' : undefined
  return [
    {
      label: 'Move to top',
      run: () => move({ before_id: list[0]!.id }, 'to the top'),
      blockedReason: first,
    },
    {
      label: 'Move up',
      run: () => move({ before_id: list[at - 1]!.id }, 'up'),
      blockedReason: first,
    },
    {
      label: 'Move down',
      run: () => move({ after_id: list[at + 1]!.id }, 'down'),
      blockedReason: last,
    },
    // No neighbor: the server puts it last.
    { label: 'Move to bottom', run: () => move({}, 'to the bottom'), blockedReason: last },
  ]
}
