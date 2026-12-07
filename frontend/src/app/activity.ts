/**
 * An activity entry in plain language (design-doc §10; DL-147, DL-273 to DL-276, DL-416): the
 * words after the actor's name ("changed the status from To do to In progress"), shared by an
 * item's History and the project's Activity feed. The names are the server's, resolved at read
 * time: a former member's (with the "Deactivated" badge), a parent or requirement by its ID (with
 * "Deleted" while it's in the trash), an approval's revision by its number. A requirement's
 * approval requests' entries say whose they are (DL-388, DL-395, DL-397). A task's title,
 * description, type, time taken, and subtasks aren't logged, nor a requirement's content.
 */
import type { components } from '@/api/schema'

import {
  calendarDay,
  DEACTIVATED,
  DELETED,
  HISTORY_FIELD,
  PHASE_STATUS,
  PRIORITY,
  PROJECT_STATUS,
  REQUIREMENT_STATUS,
  RESTRICTION_CATEGORY,
  RESTRICTION_LEVEL,
  SEVERITY,
  TASK_STATUS,
  type BadgeLabel,
} from './labels'

type Entry = components['schemas']['ActivityEntry']
/** A part of an entry's sentence: plain words, or a value that may carry a badge. */
export type Part = string | { text: string; badge?: BadgeLabel }

// Each item's statuses, by the entry's item.
const STATUS: Partial<Record<Entry['entity_type'], Record<string, BadgeLabel>>> = {
  task: TASK_STATUS,
  requirement: REQUIREMENT_STATUS,
  phase: PHASE_STATUS,
  project: PROJECT_STATUS,
}

function value(entry: Entry, which: 'old' | 'new'): Part {
  const raw = which === 'old' ? entry.old_value : entry.new_value
  const name = which === 'old' ? entry.old_value_name : entry.new_value_name
  const active = which === 'old' ? entry.old_value_is_active : entry.new_value_is_active
  switch (entry.field_changed) {
    case 'status':
      return raw ? (STATUS[entry.entity_type]?.[raw]?.label ?? raw) : 'none'
    case 'severity':
      return raw ? SEVERITY[raw as keyof typeof SEVERITY].label : 'none'
    case 'start_date':
    case 'end_date':
    case 'due_date':
    case 'baseline_start':
    case 'baseline_end':
      return raw ? calendarDay(raw) : 'none'
    case 'time_estimate':
      return raw ? Number(raw).toLocaleString() : 'none'
    case 'priority':
      return raw ? PRIORITY[raw as keyof typeof PRIORITY] : 'none'
    case 'restriction_level':
      return raw
        ? RESTRICTION_LEVEL[raw as keyof typeof RESTRICTION_LEVEL].label
        : "the project's level"
    case 'restriction_categories':
      return raw
        ? raw
            .split(',')
            .map((c) => RESTRICTION_CATEGORY[c as keyof typeof RESTRICTION_CATEGORY])
            .join(', ')
        : 'none'
    case 'parent_requirement_id':
    case 'requirement_id':
      if (!raw) return entry.field_changed === 'requirement_id' ? 'none' : 'the top level'
      return { text: name ?? '', badge: active === false ? DELETED : undefined }
    case 'workstream_id':
      // An archived workstream is still named; workstreams are never deleted.
      return raw ? (name ?? '') : 'none'
    case 'phase_id':
      // A phase is deleted for good once nothing uses it: the server has no name left for it.
      return raw ? (name ?? 'a deleted phase') : 'none'
    default:
      // A person: an assignee, reviewer, or lead may be none.
      if (!raw) return 'none'
      return { text: name ?? '', badge: active === false ? DEACTIVATED : undefined }
  }
}

// A request's status entries, by the status it moved to.
const REQUEST_STATUS_SENTENCE = new Map([
  ['approved', 'approved the approval request'],
  ['rejected', 'rejected the approval request'],
  ['cancelled', 'cancelled the approval request'],
])

// An approval request's entry: the server logs only these five (DL-388, DL-397).
function requestSentence(entry: Entry): Part[] {
  if (entry.action === 'created') return ['requested approval']
  if (entry.field_changed === 'approver_id') {
    return ['replaced approver', value(entry, 'old'), 'with', value(entry, 'new')]
  }
  const status =
    entry.field_changed === 'status' && REQUEST_STATUS_SENTENCE.get(entry.new_value ?? '')
  return [status || 'made a change to the approval request']
}

/** What the entry's actor did, as the parts of a sentence. */
export function entrySentence(entry: Entry): Part[] {
  if (entry.entity_type === 'approval_request') return requestSentence(entry)
  if (entry.action === 'created') return [`created the ${entry.entity_type}`]
  if (entry.action === 'deleted') return ['deleted it']
  if (entry.action === 'restored') return ['restored it']
  // A link's other side: a task's requirement, a requirement's task. A requirement's delete
  // detaching its tasks logs the other side's ID as the old value, on both (DL-413, TD-134).
  const other = entry.entity_type === 'task' ? 'requirement' : 'task'
  if (entry.action === 'unlinked') {
    if (!entry.old_value_name) return [`unlinked a ${other}`]
    const deleted = entry.old_value_is_active === false ? DELETED : undefined
    return [`unlinked ${other}`, { text: entry.old_value_name, badge: deleted }]
  }
  if (entry.field_changed === 'approved_revision_id') {
    return entry.new_value_name ? [`approved revision ${entry.new_value_name}`] : ['approved it']
  }
  const field = entry.field_changed && HISTORY_FIELD[entry.field_changed]
  if (entry.action !== 'updated' || !field) return ['made a change']
  return [`changed the ${field} from`, value(entry, 'old'), 'to', value(entry, 'new')]
}
