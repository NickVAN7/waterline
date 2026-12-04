/** A list's Export CSV link (S3-C14): the export path with the list's request as its query, each
 * repeated value its own parameter, so the file holds what the list shows. */
export function exportLink(path: string, query: Record<string, string | string[] | boolean>) {
  const params = new URLSearchParams()
  for (const [name, value] of Object.entries(query))
    for (const one of Array.isArray(value) ? value : [value]) params.append(name, String(one))
  const search = params.toString()
  return `${path}${search ? `?${search}` : ''}`
}
