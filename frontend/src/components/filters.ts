/**
 * The URL's filters a list applies: each field in `valid` with the values that pass its check; an
 * old link's unknown field or value is dropped, not sent (it would be the API's 422). Any field
 * there may be None, `<field>__is_null` with `'true'` alone, and then its values are dropped: the
 * two never go together (DL-442).
 */
export function pickFilters<T extends Record<string, string[]>>(
  values: Record<string, string[]>,
  valid: Record<string, (v: string) => boolean>,
): T {
  const picked: Record<string, string[]> = {}
  for (const [name, chosen] of Object.entries(values)) {
    const check = valid[name.replace(/__is_null$/, '')]
    if (!check) continue
    const kept = chosen.filter(name.endsWith('__is_null') ? (v) => v === 'true' : check)
    if (kept.length) picked[name] = kept
  }
  for (const name of Object.keys(valid)) if (picked[`${name}__is_null`]) delete picked[name]
  return picked as T
}
