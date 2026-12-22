<script lang="ts">
// The one markdown renderer (UI-MD-1, DL-140): markdown-it with raw HTML off, then DOMPurify on
// its output. The CSP is the second layer behind it (design-doc §4, DL-142). Docs mode (DL-341),
// for the bundled guide only, adds heading anchors, callouts, keys, local images, and links to
// our own pages; stored content never gets it. Stored content links item IDs instead (DL-144).
import DOMPurify from 'dompurify'
import MarkdownItFn, { type MarkdownIt, type StateCore, type Token } from 'markdown-it'

import { type IconName, PATHS } from './Icon.vue'

const SAFE_URL = /^(?:https?:|mailto:)/i
// What the sanitizer lets through in stored content: those, and an item ID's link, which only the
// item-ID rule makes (an author's own link to a path is refused by `SAFE_URL` before it).
const STORED_URL =
  /^(?:https?:|mailto:|\/[a-z][a-z0-9-]{1,39}\/projects\/[A-Z][A-Z0-9]{2,5}\/(?:requirements|tasks)\/[1-9]\d*$)/i
const SLUG = /^[a-z][a-z0-9-]{1,39}$/
// `WTL-RQ-12`, `WTL-TA-4`, `WTL-TA-4.2` (a subtask, linked to its task), not inside a longer word;
// a requirement has no sub-number, so `WTL-RQ-3.2` stays text.
const ITEM_ID =
  /(?<![\w-])([A-Z][A-Z0-9]{2,5})-(?:RQ-([1-9]\d*)(?!\.\d)|TA-([1-9]\d*)(?:\.[1-9]\d*)?)(?![\w-])/g
// Docs mode also allows a path on our own origin (another guide page, a bundled image), never
// `//host`, and a page's `images/<file>`, which the image rule swaps for its bundled URL.
const DOCS_URL = /^(?:https?:|mailto:|\/(?!\/)|images\/)/i

type RenderEnv = {
  level: number
  // Stored content: the page's org, for item-ID links.
  orgSlug?: string
  // A form's Preview: every link opens in a new tab, so a click never loses what was typed.
  newTab?: boolean
  // Docs mode: each heading id's repeats, for its `-2`, and the bundled images by their path.
  docs?: { ids: Map<string, number>; images: Record<string, string> }
}

// `> [!TIP]`, `> [!NOTE]`, `> [!WARNING]` as success, info, and danger tone boxes (DL-341, DL-364).
const CALLOUTS: Record<string, { label: string; tone: string; icon: IconName }> = {
  // Each its own tone, so an aside never reads as a caution (DL-364).
  TIP: { label: 'Tip', tone: 'success', icon: 'check' },
  NOTE: { label: 'Note', tone: 'info', icon: 'info' },
  WARNING: { label: 'Warning', tone: 'danger', icon: 'alert' },
}

/** A heading's plain text: its inline token's text and code spans. */
function headingText(inline: Token | undefined): string {
  return (inline?.children ?? [])
    .filter((child) => child.type === 'text' || child.type === 'code_inline')
    .map((child) => child.content)
    .join('')
}

function headingId(text: string, ids: Map<string, number>): string {
  const base = (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).join('-')
  const seen = (ids.get(base) ?? 0) + 1
  ids.set(base, seen)
  return seen === 1 ? base : `${base}-${seen}`
}

function iconSvg(name: IconName): string {
  const paths = PATHS[name].map((d) => `<path d="${d}"></path>`).join('')
  return `<svg viewBox="0 0 24 24" width="1.25em" height="1.25em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`
}

/** A blockquote opening `[!TIP]` (or NOTE, WARNING) becomes a callout: a `div` in its tone,
 * the marker replaced by the icon and the bold label. */
function callout(tokens: Token[], i: number, state: StateCore) {
  const inline = tokens[i + 2]
  const first = inline?.children?.[0]
  const marker =
    tokens[i + 1]?.type === 'paragraph_open' && first?.type === 'text'
      ? /^\[!(TIP|NOTE|WARNING)\]\s*/.exec(first.content)
      : null
  if (!marker) return
  const kind = CALLOUTS[marker[1]!]!
  first!.content = first!.content.slice(marker[0].length)
  if (!first!.content && inline!.children![1]?.type === 'softbreak') inline!.children!.splice(1, 1)
  const label = new state.Token('html_inline', '', 0)
  label.content = `<strong class="callout-label">${iconSvg(kind.icon)}${kind.label}</strong>`
  inline!.children!.unshift(label)
  const open = tokens[i]!
  const close = tokens
    .slice(i + 1)
    .find((t) => t.type === 'blockquote_close' && t.level === open.level)!
  open.tag = close.tag = 'div'
  open.attrSet('class', `callout callout-${kind.tone}`)
}

/** `++Right arrow++` in text becomes `<kbd>Right arrow</kbd>`. */
function keys(inline: Token, state: StateCore, md: MarkdownIt) {
  inline.children = (inline.children ?? []).flatMap((child) => {
    if (child.type !== 'text' || !child.content.includes('++')) return [child]
    return child.content.split(/\+\+(.+?)\+\+/).map((part, n) => {
      const token = new state.Token(n % 2 ? 'html_inline' : 'text', '', 0)
      token.content = n % 2 ? `<kbd>${md.utils.escapeHtml(part)}</kbd>` : part
      return token
    })
  })
}

/** An item ID in text outside a link becomes a link to the item under the page's org: the key
 * names the project, and its page swaps a wrong slug for its own (design-doc §3, DL-144). Code
 * spans are their own tokens, so an ID in one stays text. */
function itemLinks(inline: Token, state: StateCore, orgSlug: string) {
  let inLink = 0
  inline.children = (inline.children ?? []).flatMap((child) => {
    if (child.type === 'link_open') inLink++
    if (child.type === 'link_close') inLink--
    if (child.type !== 'text' || inLink) return [child]
    const out: Token[] = []
    const text = (content: string) => {
      const token = new state.Token('text', '', 0)
      token.content = content
      out.push(token)
    }
    let at = 0
    for (const match of child.content.matchAll(ITEM_ID)) {
      const [id, key, requirement, task] = match
      text(child.content.slice(at, match.index))
      const open = new state.Token('link_open', 'a', 1)
      const path = requirement ? `requirements/${requirement}` : `tasks/${task}`
      open.attrSet('href', `/${orgSlug}/projects/${key}/${path}`)
      out.push(open)
      text(id)
      out.push(new state.Token('link_close', 'a', -1))
      at = match.index + id.length
    }
    if (!at) return [child]
    text(child.content.slice(at))
    return out
  })
}

/** Each link opens in a new tab, and says so to a screen reader. */
function newTabLinks(inline: Token, state: StateCore) {
  inline.children = (inline.children ?? []).flatMap((child) => {
    if (child.type === 'link_open') child.attrSet('target', '_blank')
    if (child.type !== 'link_close') return [child]
    const note = new state.Token('html_inline', '', 0)
    note.content = '<span class="sr-only"> (opens in a new tab)</span>'
    return [note, child]
  })
}

function create(docs: boolean): MarkdownIt {
  // CommonMark plus tables and strikethrough (markdown-it's default preset) and autolinks.
  const md = MarkdownItFn({ html: false, linkify: true })
  // A link to anything else renders as its text.
  const allowed = docs ? DOCS_URL : SAFE_URL
  md.validateLink = (url) => allowed.test(url.trim())

  // No remote images: one would tell its host who opened the page (design-doc §3), so image
  // syntax renders as a link to the image, named by its alt text. In docs mode a bundled image
  // (`images/<file>`) renders as itself (DL-341), beside its `-dark` sibling when there is one,
  // each shown only in its theme (DL-343). Each is a link opening it full size in a new tab, and
  // loads only when shown and near the view (DL-363); the theme class is on the link, so a hidden
  // version leaves no empty link behind.
  md.renderer.rules.image = (tokens, idx, _options, env) => {
    const token = tokens[idx]!
    const src = String(token.attrGet('src') ?? '')
    const alt = md.utils.escapeHtml(token.content)
    const images = (env as RenderEnv | undefined)?.docs?.images
    const local = images?.[src]
    if (local) {
      const img = (url: string, theme = '') => {
        const href = md.utils.escapeHtml(url)
        return (
          `<a href="${href}" target="_blank" rel="noopener"${theme && ` class="${theme}"`}>` +
          `<img src="${href}" alt="${alt}" loading="lazy">` +
          `<span class="sr-only"> (opens in a new tab)</span></a>`
        )
      }
      const dark = images![src.replace(/(\.[a-z]+)$/i, '-dark$1')]
      return dark ? img(local, 'theme-light') + img(dark, 'theme-dark') : img(local)
    }
    const name = alt || md.utils.escapeHtml(src)
    // In a form's Preview it opens in a new tab, as every other link there does.
    if ((env as RenderEnv | undefined)?.newTab) {
      return `<a href="${md.utils.escapeHtml(src)}" target="_blank">${name}<span class="sr-only"> (opens in a new tab)</span></a>`
    }
    return `<a href="${md.utils.escapeHtml(src)}">${name}</a>`
  }

  md.core.ruler.push('waterline', (state) => {
    const tokens = state.tokens
    const env = state.env as RenderEnv
    // Headings shift below the heading the content sits under (`level`, an h1 by default): the
    // content's highest heading becomes h(level + 1) and the rest keep their distance from it,
    // capped at h6, an author's own skips kept (DL-382). So content never adds a second h1 nor
    // breaks the page's heading order (UI-SHL-8). Docs mode's level 0 keeps them as written.
    const levels = tokens
      .filter((t) => t.type === 'heading_open')
      .map((t) => Number(t.tag.slice(1)))
    const shift = env.level && levels.length ? env.level + 1 - Math.min(...levels) : 0
    tokens.forEach((token, i) => {
      // A table's one header row names its columns (DL-366, UI-MD-1).
      if (token.type === 'th_open') token.attrSet('scope', 'col')
      if (env.docs && token.type === 'heading_open') {
        token.attrSet('id', headingId(headingText(tokens[i + 1]), env.docs.ids))
      }
      if (env.docs && token.type === 'blockquote_open') callout(tokens, i, state)
      if (env.docs && token.type === 'inline') keys(token, state, md)
      if (env.orgSlug && token.type === 'inline') itemLinks(token, state, env.orgSlug)
      if (env.newTab && token.type === 'inline') newTabLinks(token, state)
      if (token.type === 'heading_open' || token.type === 'heading_close') {
        token.tag = `h${Math.min(6, Number(token.tag.slice(1)) + shift)}`
      }
      // Task lists: "[ ]" or "[x]" opening a list item becomes a box drawn in our tokens, named
      // "Done" or "Not done": a disabled checkbox wears the browser's grey, under 3:1 (TD-88).
      const first = token.children?.[0]
      const task = first?.type === 'text' ? /^\[([ xX])\] /.exec(first.content) : null
      if (
        task &&
        tokens[i - 1]?.type === 'paragraph_open' &&
        tokens[i - 2]?.type === 'list_item_open'
      ) {
        const done = task[1] !== ' '
        first!.content = first!.content.slice(task[0].length)
        const box = new state.Token('html_inline', '', 0)
        box.content = `<span class="task-box${done ? ' task-done' : ''}" role="img" aria-label="${done ? 'Done' : 'Not done'}"></span> `
        token.children!.unshift(box)
      }
    })
  })
  return md
}

const md = create(false)
const docsMd = create(true)

export const sanitizeOptions = {
  ALLOWED_URI_REGEXP: STORED_URL,
  // DOMPurify checks every other attribute's value against that regex too.
  ADD_URI_SAFE_ATTR: ['start', 'scope'],
  FORBID_TAGS: ['img', 'style', 'form'],
  FORBID_ATTR: ['style'],
}
// A Preview's links keep their `target` (and `follow` leaves them to the browser).
const previewSanitizeOptions = {
  ...sanitizeOptions,
  ADD_URI_SAFE_ATTR: [...sanitizeOptions.ADD_URI_SAFE_ATTR, 'target'],
  ADD_ATTR: ['target'],
}
// Docs mode keeps `img`, which only the image rule makes, from a bundled image's URL.
const docsSanitizeOptions = {
  ...sanitizeOptions,
  ALLOWED_URI_REGEXP: DOCS_URL,
  // A callout's icon: without these, the URL check above strips its size and paths, and the
  // svg falls back to 300 by 150 (DOMPurify compares lowercased names).
  ADD_URI_SAFE_ATTR: [
    ...sanitizeOptions.ADD_URI_SAFE_ATTR,
    'viewbox',
    'width',
    'height',
    'fill',
    'stroke',
    'stroke-width',
    'stroke-linecap',
    'stroke-linejoin',
    'd',
    // A screenshot's link and image (DL-363).
    'target',
    'loading',
  ],
  ADD_ATTR: ['target', 'loading'],
  FORBID_TAGS: ['style', 'form'],
}

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') node.setAttribute('rel', 'noopener noreferrer')
})

/** The markdown as sanitized HTML; `images` turns on docs mode. A stored content's item IDs link
 * only under a valid `orgSlug` (the page's). */
function renderMarkdown(
  source: string,
  level: number,
  images: Record<string, string> | undefined,
  orgSlug?: string,
  newTab = false,
): string {
  if (!images) {
    const env: RenderEnv = {
      level,
      orgSlug: orgSlug && SLUG.test(orgSlug) ? orgSlug : undefined,
      newTab,
    }
    const options = newTab ? previewSanitizeOptions : sanitizeOptions
    return DOMPurify.sanitize(md.render(source, env), options)
  }
  const env: RenderEnv = { level, docs: { ids: new Map(), images } }
  return DOMPurify.sanitize(docsMd.render(source, env), docsSanitizeOptions)
}

/** The `##` sections of a guide page rendered in docs mode at level 0: each one's text and the
 * id its heading gets (the article's On this page, DL-340). */
export function sections(source: string): { id: string; text: string }[] {
  const env: RenderEnv = { level: 0, docs: { ids: new Map(), images: {} } }
  const tokens = docsMd.parse(source, env)
  return tokens.flatMap((token, i) =>
    token.type === 'heading_open' && token.markup === '##'
      ? [{ id: String(token.attrGet('id')), text: headingText(tokens[i + 1]) }]
      : [],
  )
}
</script>

<script setup lang="ts">
import { computed, inject } from 'vue'
import { routeLocationKey, routerKey } from 'vue-router'

// `level`: the heading level the content sits under. `docs`: docs mode, for the bundled guide
// only (DL-341), with `images` its bundled images by path. `newTab`: a form's Preview.
const props = withDefaults(
  defineProps<{
    source: string
    level?: number
    docs?: boolean
    newTab?: boolean
    images?: Record<string, string>
  }>(),
  { level: 1, docs: false, newTab: false, images: () => ({}) },
)
// Optional: content shown outside the router (a component test) renders without item links.
const route = inject(routeLocationKey, null)
const router = inject(routerKey, null)
const html = computed(() => {
  const orgSlug = route?.params.orgSlug
  return renderMarkdown(
    props.source,
    props.level,
    props.docs ? props.images : undefined,
    typeof orgSlug === 'string' ? orgSlug : undefined,
    props.newTab,
  )
})

/** A link to one of our own pages (a guide page, an item) opens it in the app, not as a new page
 * load. Only routes a click its links already get: a link's own Enter is a click. */
function follow(event: MouseEvent) {
  const link = (event.target as HTMLElement).closest('a')
  const href = link?.getAttribute('href')
  // A link with a target (a screenshot, opening in a new tab) is the browser's to open.
  if (!router || !href?.startsWith('/') || link!.hasAttribute('target') || event.button !== 0)
    return
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  void router.push(href)
}
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- the one sanctioned v-html: sanitized above (UI-MD-1) -->
  <div class="markdown" @click="follow" v-html="html" />
</template>

<style scoped>
/* Tailwind's preflight strips these; content needs them back, in tokens only. */
.markdown {
  /* A long URL or word wraps instead of scrolling the page at 320 px (WCAG 1.4.10). */
  overflow-wrap: anywhere;
}
/* But not in a table's cells: "anywhere" lets a column shrink to one letter, breaking every word
   ("memb/ers") on a phone; there a word breaks only when it can't fit (S4-C21). */
.markdown :deep(:where(th, td)) {
  overflow-wrap: break-word;
}
/* A URL or code in a cell is one long word, which break-word wouldn't let the column shrink for:
   it breaks anywhere, so the table still fits at 320 px. */
.markdown :deep(:where(th, td) :where(a, code)) {
  overflow-wrap: anywhere;
}
/* A link in running text is underlined: --color-link against --color-text is about 1.7:1, so
   color alone can't mark it (WCAG 1.4.1). */
.markdown :deep(a) {
  text-decoration: underline;
}
.markdown :deep(:where(p, ul, ol, pre, blockquote, table)) {
  margin-block: 0 calc(var(--spacing) * 3);
}
.markdown :deep(:where(ul, ol)) {
  padding-inline-start: calc(var(--spacing) * 6);
}
.markdown :deep(ul) {
  list-style: disc;
}
.markdown :deep(ol) {
  list-style: decimal;
}
.markdown :deep(h1) {
  /* Only at level 0, which no guide page reaches (guide.spec refuses a `#` heading). */
  margin: 0;
  font-size: var(--text-2xl);
  line-height: var(--leading-tight);
  font-weight: 600;
}
.markdown :deep(:where(h2, h3, h4, h5, h6)) {
  margin-block: calc(var(--spacing) * 4) calc(var(--spacing) * 2);
  font-weight: 600;
}
.markdown :deep(h2) {
  font-size: var(--text-xl);
}
.markdown :deep(h3) {
  font-size: var(--text-lg);
}
.markdown :deep(:where(code, pre)) {
  font-family: var(--font-mono);
}
.markdown :deep(pre) {
  /* Wrapped, not scrolled: a scrolling region would need a tab stop, and it reflows at 320 px. */
  white-space: pre-wrap;
  padding: calc(var(--spacing) * 3);
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-md);
}
.markdown :deep(blockquote) {
  padding-inline-start: calc(var(--spacing) * 3);
  border-inline-start: calc(var(--spacing) * 1) solid var(--color-border-subtle);
  color: var(--color-text-muted);
}
.markdown :deep(:where(th, td)) {
  padding: var(--spacing) calc(var(--spacing) * 2);
  border: 1px solid var(--color-border-subtle);
  text-align: start;
}
.markdown :deep(.task-box) {
  position: relative;
  display: inline-block;
  width: 1em;
  height: 1em;
  vertical-align: -0.125em;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
}
/* The check: two borders of a box turned 45 degrees, so forced colors draw it too. */
.markdown :deep(.task-done)::after {
  content: '';
  position: absolute;
  inset-inline-start: 30%;
  inset-block-start: 5%;
  width: 35%;
  height: 65%;
  border: solid var(--color-text);
  border-width: 0 0.15em 0.15em 0;
  transform: rotate(45deg);
}
.markdown :deep(.callout) {
  padding: calc(var(--spacing) * 3);
  border: 1px solid;
  border-radius: var(--radius-lg);
}
.markdown :deep(.callout-info) {
  border-color: var(--color-tone-info-edge);
  background: var(--color-tone-info-bg);
  color: var(--color-tone-info-fg);
}
.markdown :deep(.callout-success) {
  border-color: var(--color-tone-success-edge);
  background: var(--color-tone-success-bg);
  color: var(--color-tone-success-fg);
}
.markdown :deep(.callout-danger) {
  border-color: var(--color-tone-danger-edge);
  background: var(--color-tone-danger-bg);
  color: var(--color-tone-danger-fg);
}
.markdown :deep(.callout-label) {
  display: flex;
  align-items: center;
  gap: calc(var(--spacing) * 2);
}
.markdown :deep(kbd) {
  padding: 0 var(--spacing);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  font-family: var(--font-mono);
  font-size: var(--text-sm);
}
.markdown :deep(img) {
  max-width: 100%;
  height: auto;
  /* A screenshot's edge, where its background meets the page's. */
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-md);
}
.markdown :deep(:where(li > p:only-child, :last-child)) {
  margin-block-end: 0;
}
</style>
