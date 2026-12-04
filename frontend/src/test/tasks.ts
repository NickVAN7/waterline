/** A task as the API reads it, for specs: an ERP-project feature in To do unless `extra` says
 * otherwise. */
import type { components } from '@/api/schema'

type TaskRead = components['schemas']['TaskRead']
type WorkstreamRead = components['schemas']['WorkstreamRead']
type PhaseRead = components['schemas']['PhaseRead']

export const taskId = (n: number) => `0190f0a0-0000-7000-8000-${String(n).padStart(12, '0')}`

export function taskRead(number: number, title: string, extra: Partial<TaskRead> = {}): TaskRead {
  return {
    id: taskId(number),
    number,
    title,
    type: 'feature',
    status: 'todo',
    priority: 'medium',
    severity: null,
    assignee_id: null,
    assignee_name: null,
    assignee_is_active: null,
    reviewer_id: null,
    reviewer_name: null,
    reviewer_is_active: null,
    requirement_id: null,
    phase_id: null,
    workstream_id: null,
    due_date: null,
    restriction_level: null,
    restriction_categories: [],
    description_md: '',
    reporter_id: taskId(99),
    reporter_name: 'Rita Reporter',
    reporter_is_active: true,
    start_date: null,
    time_estimate: null,
    time_taken: null,
    effective_restriction_level: null,
    effective_restriction_categories: [],
    subtasks_done: 0,
    subtasks_total: 0,
    branch_name: `erp-ta-${number}`,
    version: 1,
    created_at: '2026-11-29T10:00:00Z',
    updated_at: '2026-11-29T10:00:00Z',
    allowed_actions: [],
    allowed_transitions: [],
    requirement: null,
    phase_name: null,
    workstream_name: null,
    ...extra,
  }
}

/** A workstream as the API reads it; `n` its id's number. */
export function workstream(n: number, name: string, archived = false): WorkstreamRead {
  return {
    id: taskId(n),
    name,
    description: '',
    lead_id: null,
    lead_name: null,
    lead_is_active: null,
    archived,
    created_at: '2026-11-29T10:00:00Z',
    updated_at: '2026-11-29T10:00:00Z',
    allowed_actions: [],
  }
}
/** A phase as the API reads it. */
export function phase(n: number, name: string): PhaseRead {
  return {
    id: taskId(n),
    name,
    description: '',
    start_date: null,
    end_date: null,
    baseline_start: null,
    baseline_end: null,
    status: 'planned',
    created_at: '2026-11-29T10:00:00Z',
    updated_at: '2026-11-29T10:00:00Z',
    allowed_actions: [],
  }
}
