// A project's star changed (DL-305), on My work and the org's project list (S4-C15): the request
// and what it says. A 403 is the project archived, or access lost, since the page loaded; the
// page's reload then takes the star away (DL-303). Anything not an API error is thrown.
import { api, ApiError, client, NETWORK_ERROR } from '@/api/client'
import { FORM_MESSAGES } from '@/composables/useFormErrors'

type Starred = { key: string; name: string; is_favorite: boolean }

export async function sendStar(
  project: Starred,
): Promise<{ done: string } | { failed: string; error: ApiError }> {
  const path = { params: { path: { key: project.key } } }
  try {
    await api(
      project.is_favorite
        ? client.DELETE('/api/projects/{key}/favorite', path)
        : client.PUT('/api/projects/{key}/favorite', path),
    )
    return {
      done: project.is_favorite
        ? `Removed ${project.name} from your favorites.`
        : `Added ${project.name} to your favorites.`,
    }
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    return {
      error,
      failed:
        error.status === 403
          ? `You don't have permission to change the star on ${project.name}.`
          : `Couldn't change the star on ${project.name}. ${
              error.code === NETWORK_ERROR ? FORM_MESSAGES.network : FORM_MESSAGES.generic
            }`,
    }
  }
}
