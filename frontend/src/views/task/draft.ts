/**
 * A task being created, as the create dialog carries it to the full page (UI-SHL-12, DL-434): in
 * the history entry's state, with the Tasks tab to land on.
 */
import type { components } from '@/api/schema'
import { PRIORITY } from '@/app/labels'

type Priority = components['schemas']['Priority']
type TaskType = components['schemas']['TaskType']

export interface TaskDraft {
  title: string
  description_md: string
  type: TaskType
  priority: Priority
  /** '' for none. */
  requirement_id: string
}

/** Where a created task lands: the Tasks tab it came from (DL-434). */
export type TasksTab = 'project-backlog' | 'project-board'

/** The draft in a history entry's state, or undefined when there's none or it isn't one. */
export function readTaskDraft(state: unknown): TaskDraft | undefined {
  const draft = (state as { draft?: Record<string, unknown> } | null)?.draft
  if (!draft) return undefined
  const { title, description_md, type, priority, requirement_id } = draft
  if (
    typeof title !== 'string' ||
    typeof description_md !== 'string' ||
    typeof type !== 'string' ||
    typeof priority !== 'string' ||
    !Object.prototype.hasOwnProperty.call(PRIORITY, priority) ||
    typeof requirement_id !== 'string'
  )
    return undefined
  return {
    title,
    description_md,
    type: type as TaskType,
    priority: priority as Priority,
    requirement_id,
  }
}

/** The tab in a history entry's state: the backlog unless it's the board. */
export function readTasksTab(state: unknown): TasksTab {
  return (state as { from?: unknown } | null)?.from === 'project-board'
    ? 'project-board'
    : 'project-backlog'
}

/** Where the dialog was opened (a path in this app), for the full page's Cancel. */
export function readBack(state: unknown): string | undefined {
  const back = (state as { back?: unknown } | null)?.back
  // A path in this app: `/x`, never `//host` or `/\host`, which a browser reads as one.
  return typeof back === 'string' && /^\/[^/\\]/.test(back) ? back : undefined
}
