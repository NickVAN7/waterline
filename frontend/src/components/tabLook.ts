// How a tab looks (UI-SHL-16): `PageTabs`' links, and tabs inside a page. The current one is marked
// by a bar too, never color alone (UI-TOK-9); the others have no border, not a transparent one,
// which forced colors would draw (TD-112).
export const TAB_STRIP = 'flex flex-wrap gap-x-4 border-b border-border-subtle'
export const TAB_TEXT = 'px-3 text-lg font-medium'
export const TAB = `-mb-px pb-3 no-underline ${TAB_TEXT}`
export const TAB_CURRENT = 'border-b-3 border-accent text-text'
export const TAB_OTHER = 'text-text-muted hover:text-text'
