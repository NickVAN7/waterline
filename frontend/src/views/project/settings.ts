/** Project settings' gate: who sees its General page, and where Settings goes for the others. */
import { allows } from '@/composables/allowedActions'
import type { Project } from '@/stores/currentOrg'

/** Who a user without any settings action should ask (the 403 page, UI-FBK-14). */
export const WHO_TO_ASK =
  "Project settings are for the project's admins. Ask one of them if you need a change."

/** Any of the actions the settings page offers: its details, restriction, or archiving. */
export function hasSettings(project: Project | null | undefined): boolean {
  return (
    allows(project, 'project.update') ||
    allows(project, 'project.raise_restriction') ||
    allows(project, 'project.archive') ||
    allows(project, 'project.unarchive')
  )
}

/**
 * Where Settings goes (DL-470): General, or Members for whoever General offers nothing. Without
 * `orgSlug`, the current page's.
 */
export function settingsLink(project: Project, orgSlug?: string) {
  return {
    name: hasSettings(project) ? 'project-settings' : 'project-members',
    params: { orgSlug, key: project.key },
  }
}
