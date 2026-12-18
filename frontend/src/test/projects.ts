/** Projects as the API returns them, for component tests. */
import type { components } from '@/api/schema'
import type { Project } from '@/stores/currentOrg'

import { ACME } from './api'

// A project row: My work's and the org's project list's, with its star and allowed actions (DL-306).
type Item = components['schemas']['MyProjectItem']

export function projectItem(key: string, overrides: Partial<Item> = {}): Item {
  return {
    id: `0190f0a0-0000-7000-8000-${key.padEnd(12, '0').slice(0, 12).toLowerCase()}`,
    key,
    name: `${key} project`,
    type: 'software',
    status: 'active',
    lead_id: null,
    lead_name: null,
    organization_id: ACME.id,
    organization_slug: ACME.slug,
    organization_name: ACME.name,
    my_access: 'admin',
    archived: false,
    is_favorite: false,
    allowed_actions: [],
    ...overrides,
  }
}

export function project(overrides: Partial<Project> = {}): Project {
  return {
    id: '0190f0a0-0000-7000-8000-0000000000c1',
    organization_id: ACME.id,
    key: 'ERP',
    name: 'ERP rollout',
    description: null,
    type: 'erp',
    status: 'active',
    lead_id: '0190f0a0-0000-7000-8000-0000000000d1',
    lead_name: 'Liam Lead',
    lead_is_active: true,
    enabled_modules: [],
    archived: false,
    restriction_level: null,
    restriction_categories: [],
    modules_holding_data: [],
    task_types: ['feature', 'bug', 'chore', 'spike', 'config', 'data', 'training'],
    get_started: null,
    home_numbers: null,
    current_phase: null,
    allowed_actions: [],
    ...overrides,
  }
}
