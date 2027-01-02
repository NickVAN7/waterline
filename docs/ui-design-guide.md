# Waterline — UI Design Guide

> **Status:** the authoritative UI guide (DL-61), written as step 7 of `screen-inventory.md` on
> Oct 10, 2026, and in use since S1-C14 (the first web screens). The styling approach (§1) and
> every pattern in §4 to §7 were decided with the owner in the Oct 10 walkthrough, each against
> a live example. **Still open:** the exact brand hex values (§3.1 uses colors sampled from the
> logo), the PrimeVue checks, and the SVAR items listed in §10. The SVAR widgets (§7.1) were
> added the same day and checked by a second throwaway spike.
>
> **Where it lives:** `docs/ui-design-guide.md`, with a short "UI" section in
> `frontend/CLAUDE.md` that carries only the rules easy to break silently and points here
> (the build plan keeps `CLAUDE.md` files short and rule-focused). Reasons for a separate
> document: tokens, patterns, and the checklist the `ui-reviewer` agent uses are reference
> material, and they would swamp a file Claude reads at the start of every frontend session.

**How to use this guide.** Every rule has an ID (`UI-FRM-5`). Reviewers and the `ui-reviewer`
agent cite IDs, and the agent's checklist is keyed to them, so renumbering is a design change.
The guide is authoritative; if `frontend/CLAUDE.md` or the agent disagrees, fix them to match.

**Inputs this guide builds on (not reopened here):** WCAG 2.2 AA (design-doc §1); skeleton
loaders for loading states (screen-inventory step 5); data restriction shown as text, never
color alone (design-doc §3.1); the error body `{code, message, details, request_id}` and its handling
(`frontend/CLAUDE.md`); `allowed_actions` hiding (build plan, "API conventions"); the S1-C14
list of screens (build plan).

---

## 1. Styling approach

**Decided: PrimeVue (styled mode, our own preset) for components, plus Tailwind CSS v4 for
layout and utilities, both fed by one set of design tokens.**

- **Tokens first.** The palette, type scale, radii, and sizes are defined once (§3) in a
  Tailwind `@theme static` block. Tailwind turns them into utilities (`bg-surface`,
  `text-muted`, `rounded-md`), and a PrimeVue preset (§3.5) points every PrimeVue color role
  at the same CSS variables. There is one palette, not two.
- **PrimeVue** supplies the hard widgets (menus, popovers, selects, tables, inputs) with
  documented keyboard and ARIA behavior, so we don't hand-build them. The theme is **Aura as
  the base, overridden by our preset**, never PrimeVue's defaults.
- **Tailwind** does layout and one-off styling inside templates. Spacing is Tailwind's built-in
  4 px scale (`p-4`, `gap-2`); there are no custom spacing tokens.
- **Native elements first** still holds (UI-STY-3): `<dialog>`, `<fieldset>`, `<table>`, and
  plain `<button>` and `<a>` are used where they do the job.
- **SVAR for what PrimeVue does not have.** PrimeVue has no kanban board and no Gantt chart. The
  task board uses SVAR Vue **Kanban** and the editable grids **DataGrid** (V1); an ordered list
  (the requirement tree, the backlog) is PrimeVue's TreeTable or DataTable through our wrapper
  (UI-SVR-2, DL-375);
  the schedule chart uses SVAR **Gantt** (V2). SVAR is themed by one mapping file onto the same
  tokens (UI-SVR-3), so there is still one palette. Rules and known defects are in §7.1.

**Why this over the alternatives** (compared from general knowledge, then checked by a
throwaway spike, below):

| Option | Verdict |
|---|---|
| Plain CSS + tokens + a headless primitive library | Full control, but every visual detail (and the table, select, and form styling) is ours to build and maintain |
| Tailwind alone | Styles but adds no behavior; menus and comboboxes would still be hand-built |
| Vuetify | Material look is the hardest to bend to our tokens |
| **PrimeVue + Tailwind, one token set** | **Chosen.** Accessible behavior comes with the components; our look comes from the preset; Tailwind covers layout without a second palette |

**What the spike confirmed** (a scratch Vite app, not the repo; versions: `primevue` 5.0,
`@primeuix/themes` 3.0, `tailwindcss` 4.3 with `@tailwindcss/vite`, `tailwindcss-primeui` 0.6):
`--color-*: initial` inside `@theme static` removes Tailwind's default palette so only our
tokens exist; `light-dark()` values work as theme values; the CSS layer order
`theme, base, primevue, components, utilities` lets utilities override PrimeVue without
`!important`; and a preset built from our variables renders PrimeVue components in our colors
in both themes. It also found PrimeVue colors that do **not** follow our tokens until the
preset maps them (the secondary button and the table header and cell colors), which is why
§3.5 is a checklist. **Not yet spiked:** the namespace resets other than `--color-*`
(`--text-*`, `--radius-*`, `--shadow-*`), which follow Tailwind's documented pattern, and the
items in §10. A **second spike** covered the SVAR widgets (§7.1).

- **UI-STY-1** Colors, font sizes, radii, shadows, sizes, and z-indexes come from tokens (§3),
  reached as Tailwind utilities (`bg-surface`, `text-sm`) or `var(--…)`. **No hex, `rgb()`, or
  `hsl()` literals in components, and no Tailwind arbitrary values** (`p-[13px]`,
  `text-[#123]`, `w-[37rem]`). Allowed: an arbitrary value that only references a token
  (`w-[var(--sidebar-width)]`), `0`, and 1 px borders. Spacing uses the built-in scale.
- **UI-STY-2** Where styles live: Tailwind utilities in the template first; `<style scoped>`
  only for what utilities cannot express (a pseudo-element, a complex selector), using tokens.
  Tokens are in `src/app/styles/tokens.css`, base rules in `src/app/styles/base.css`, and the
  PrimeVue preset in `src/app/theme/preset.ts`. No inline `style` for look (computed widths are
  fine), and no `!important` to beat a PrimeVue style: fix it in the preset or through the
  component's passthrough. (The one exception is the focus-ring rule in `svar-theme.css`,
  UI-SVR-3, because SVAR's own rules carry scoped attribute selectors that cannot be out-ranked
  cleanly.)
- **UI-STY-3** Native elements first: `<button>`, `<a>`, `<input>`, `<fieldset>`, `<table>`, and
  `<dialog>` opened with `showModal()` for modals. PrimeVue is used where no native element does
  the job: **menu** (user menu, row actions), **popover** (org menu, project selector),
  **select** and **combobox** (fixed choices; searchable pickers for members, staff, and orgs),
  **checkbox** and **input** styling, and the **date picker** and **number input** (`DatePicker`,
  `InputNumber`, DL-438). The **toast** is our own component built to §6.2;
  PrimeVue's Toast is not used unless a check shows it meets UI-FBK-9 and UI-FBK-10. Never
  hand-roll a focus trap, roving tabindex, or ARIA state machine; the one exception is the
  requirement tree's ID links, of which only one is in the Tab order (DL-266). **The project selector is a
  disclosure popover of links, not a PrimeVue Select**, because a listbox is the wrong
  semantics for navigation (UI-SHL-6).
- **UI-STY-4** No icon font. Icons are inline SVG through one `<Icon>` component, and PrimeVue
  components that default to PrimeIcons get our icons through their icon slots. A decorative
  icon is `aria-hidden="true"`; an icon that carries meaning sits beside text or has an
  accessible name.
- **UI-STY-5** Adding a UI dependency, or changing the major version of PrimeVue or Tailwind, is
  a design change, reviewed like other tooling.
- **UI-STY-6** Every PrimeVue component in use has its colors mapped in the preset (§3.5) and
  its states (default, hover, focus, selected, disabled, invalid) checked in both themes before
  it ships. A component whose default colors still show is a bug.
- **UI-STY-7** SVAR Vue (`@svar-ui/*`, MIT) is the only widget library besides PrimeVue, and
  only for the board, the editable grid, and the Gantt chart. Its scope, versions, theming, and
  wrapper rules are UI-SVR-1 to UI-SVR-9 (§7.1). Another widget library is a design change
  (UI-STY-5).

---

## 2. Accessibility baseline (WCAG 2.2 AA)

Checked by: **A** axe (component tests, `vitest-axe`, and end-to-end tests,
`@axe-core/playwright`), **E** an end-to-end helper (§9), **M** the manual keyboard and
screen-reader pass at slice verification, **R** the `ui-reviewer` agent.

| WCAG | What it means in Waterline | Rules | Checked by |
|---|---|---|---|
| 1.3.1 Info and relationships | A settings page's sections each sit under an `h2`, divided the same way on every page | UI-SHL-15 | R |
| 1.4.1 Use of color | Status, RAG, badges, restriction, selection, and form errors always carry text, an icon, or a shape too; a link in running text is underlined | UI-FBK-5, UI-FRM-5, UI-TOK-9, UI-TOK-13 | R, M |
| 1.4.3 / 1.4.11 Contrast | Text 4.5:1; component boundaries, icons, and focus ring 3:1, in both themes | UI-TOK-3 | A (browser only), R |
| 1.4.4 / 1.4.10 / 1.4.12 Resize, reflow, text spacing | rem font sizes; no horizontal page scroll down to 320 CSS px; no fixed heights on text | UI-TOK-4, UI-SHL-7 | M, R |
| 1.4.13 Content on hover or focus | A hint appears on hover and on keyboard focus, stays while hovered, and Esc dismisses it | UI-FRM-17 | E, M, R |
| 2.1.1 / 2.1.2 Keyboard | Everything operable by keyboard; no traps outside modals | UI-STY-3 | M, R |
| 2.2.1 Timing adjustable | Toasts pause on hover and focus, can be dismissed, and never carry the only copy of a message | UI-FBK-9 | R |
| 2.4.1 Bypass blocks | Skip link first | UI-SHL-1 | A, M |
| 2.4.2 / 2.4.3 Page titled, focus order | Title per route; focus moves to the page heading on navigation; dialogs return focus | UI-SHL-9, UI-FRM-14, UI-TBL-9 | M, R |
| 2.4.7 / 2.4.11 Focus visible, not obscured | Ring on every control; sticky header, selection toolbar, and toasts never cover the focused element | UI-TOK-5, UI-SHL-3, UI-TBL-8, UI-FBK-10 | E, M |
| 2.4.8 Location (AAA, adopted) | A breadcrumb trail above the `h1` on every page but the top-level ones | UI-SHL-14 | E, R |
| 2.5.7 Dragging | Every drag has a single-pointer alternative (design-doc §6) | UI-TBL-5 | R, M |
| 2.5.8 Target size | At least 24×24 CSS px | UI-TOK-6 | A (browser only), R |
| 3.2.6 Consistent help | If a help mechanism is added, it sits in the same place on every page | UI-SHL-8 | R |
| 3.3.1 / 3.3.2 / 3.3.3 Errors and labels | Visible labels; errors named in text, tied to the field, with a way to fix | UI-FRM-1 to 7 | A (partly), R, M |
| 3.3.7 Redundant entry | Never ask again for what the user already gave in the same flow | UI-FRM-13 | R |
| 3.3.8 Accessible authentication | Password fields allow paste and password managers | UI-FRM-10 | R |
| 4.1.2 / 4.1.3 Name, role, value; status messages | Controls named; results announced through live regions | UI-FRM-9, UI-FBK-2, UI-TBL-3, UI-TBL-6, UI-TBL-9, UI-TBL-11 | A (partly), M |

**What axe cannot do** (so the manual pass and the reviewer exist): judge whether a label or
heading makes sense, check focus order or focus return, check that a live region announces the
right thing, run contrast or target-size rules in the jsdom component tests (no layout there;
the end-to-end run covers them), or notice a missing alternative to a drag.

---

## 3. Tokens

### 3.1 Colors

Defined once with `light-dark()`, so a token has one definition and the two themes cannot drift
apart. `color-scheme: light dark` follows the operating system; account settings can override it
(UI-TOK-2). `light-dark()` is Baseline 2024 "newly available" (working across current browsers since
May 2024, not yet "widely available") and only takes effect when `color-scheme` includes both
values, as above. That is fine for the Chromium-only end-to-end runs and an internal tool; if a
user on an older browser must be supported, this is the one place to add a fallback.

**Brand accent.** The accent comes from the company logo: **navy `#213870`** in the light theme
and **ice blue `#87c9ee`** in the dark theme. These two values were sampled from the logo image,
not read from the website's CSS, so they may be slightly off; the owner will supply the exact
hex values, and every ratio below must be re-run when they change (`check_contrast.py`, §9).
The logo's middle blue (`#197bb0`) is 4.8:1 on white and 3.8:1 on the dark page, so it is kept
for brand uses and is not an interface token. Error red stays red; the accent is never used for
errors.

Every foreground/background pair below was checked against its WCAG minimum in both themes (154
checks, all passing): text, muted text, links, and placeholders on page, panel, and raised
surfaces; button text on accent and danger; component borders, the focus ring, and the required
asterisk (danger as text) on all three surfaces; the hover and selected surfaces against text,
muted text, links, the accent, borders, and the focus ring; and, for each of five status tones,
its text on its fill, its icon/border color against its fill, the page, and panels. The checker
was also confirmed able to fail (a weakened placeholder and selected color were both caught).

```css
/* src/app/styles/tokens.css */
:root { color-scheme: light dark; }
:root[data-theme="light"] { color-scheme: light; }
:root[data-theme="dark"]  { color-scheme: dark; }

@theme static {
  /* Drop Tailwind's defaults so only our tokens exist */
  --color-*: initial;
  --text-*: initial;
  --radius-*: initial;
  --shadow-*: initial;

  /* Surfaces */
  --color-bg: light-dark(#ffffff, #0f141a);
  --color-surface: light-dark(#f4f6f8, #171e26);
  --color-surface-raised: light-dark(#ffffff, #1e2730);

  /* Borders: --color-border is for component boundaries (inputs, checkboxes), >= 3:1.
     --color-border-subtle is decorative separators only. */
  --color-border: light-dark(#6b7685, #8793a2);
  --color-border-subtle: light-dark(#d5dbe1, #2c3744);

  /* Text */
  --color-text: light-dark(#0a1018, #f6f9fc);
  --color-text-muted: light-dark(#4a5565, #a8b3bf);
  --color-placeholder: light-dark(#66707f, #84909e);
  --color-link: light-dark(#213870, #87c9ee);
  --color-link-hover: light-dark(#14244f, #b3dff5);

  /* Accent (primary actions), from the logo: navy in light, ice blue in dark */
  --color-accent: light-dark(#213870, #87c9ee);
  --color-accent-hover: light-dark(#172a57, #a9d8f2);
  --color-on-accent: light-dark(#ffffff, #0a1420);

  /* Danger (destructive actions, required-field asterisk) */
  --color-danger: light-dark(#b42318, #f28b82);
  --color-danger-hover: light-dark(#8f1c13, #f6a8a1);
  --color-on-danger: light-dark(#ffffff, #2a0a0a);

  /* Interaction states */
  --color-hover: light-dark(#e4e9ee, #2a3643);      /* rows, menu items, secondary button */
  --color-selected: light-dark(#dbdfe8, #293c49);   /* selected rows and items; never alone (UI-TOK-9) */
  --color-disabled-bg: light-dark(#e9edf1, #232d38);
  --color-disabled-text: light-dark(#69737f, #8a96a4);
  --color-disabled-border: light-dark(#c3cbd4, #3a4757);
  --color-focus: light-dark(#213870, #87c9ee);      /* the focus ring and nothing else */

  /* Status tones: -bg (fill), -fg (text on the fill), -edge (icon and border) */
  --color-tone-success-bg: light-dark(#e6f4ea, #10281a);
  --color-tone-success-fg: light-dark(#13502a, #a9e6bf);
  --color-tone-success-edge: light-dark(#2c7a46, #4fb673);
  --color-tone-warning-bg: light-dark(#fff3cf, #33270a);
  --color-tone-warning-fg: light-dark(#5f3d00, #f6d78a);
  --color-tone-warning-edge: light-dark(#946200, #d9a22e);
  --color-tone-danger-bg: light-dark(#fdecec, #3a1517);
  --color-tone-danger-fg: light-dark(#8a1a1a, #f7b5b5);
  --color-tone-danger-edge: light-dark(#c0302f, #ef7070);
  --color-tone-info-bg: light-dark(#e6f0fa, #0f2a46);
  --color-tone-info-fg: light-dark(#0a437a, #acd3fb);
  --color-tone-info-edge: light-dark(#2b6cb0, #5ea4ee);
  --color-tone-neutral-bg: light-dark(#eef1f4, #232d38);
  --color-tone-neutral-fg: light-dark(#38424f, #cbd4de);
  --color-tone-neutral-edge: light-dark(#6b7685, #8793a2);
  /* ...type, radius, shadow, sizes, motion, and layers continue in §3.2 */
}
```

The tone tokens are named `--color-tone-*` (not `--tone-*`) so Tailwind generates utilities for
them (`bg-tone-success-bg text-tone-success-fg`).

### 3.2 Type, radius, size, motion, layers

These sit in the same `@theme static` block as §3.1.

```css
@theme static {
  /* Type: system fonts (no network, no layout shift); monospace for keys and IDs (WTL-TA-45) */
  --font-sans: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --font-mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;

  --text-xs: 0.875rem;    /* 14px: badges, table meta; the smallest size allowed */
  --text-sm: 0.9375rem;   /* 15px: tables, help text */
  --text-base: 1rem;      /* 16px: body, form fields; an h3 inside an item's section */
  --text-lg: 1.25rem;     /* 20px: a section h2 in an item's detail (under the panel's xl title) and on My work; an h3; lead text */
  --text-xl: 1.5rem;      /* 24px: a section h2 on settings, Account, overview, access review, and Documentation pages; the side panel's title */
  --text-2xl: 2rem;       /* 32px: h1 */
  /* Line height: body 1.5 (`leading-normal`), headings 1.25 (`leading-tight`).
     Weights: 400 body, 500 labels and table headers, 600 headings. */

  /* Radius */
  --radius-sm: 0.25rem;   /* badges, checkboxes */
  --radius-md: 0.375rem;  /* buttons, inputs */
  --radius-lg: 0.625rem;  /* dialogs, cards, banners */

  /* Elevation: borders carry structure; shadows only for floating layers */
  --shadow-popover: 0 4px 16px rgb(0 0 0 / 0.18);
  --shadow-dialog: 0 12px 40px rgb(0 0 0 / 0.28);

  /* Sizes (spacing is Tailwind's built-in 4px scale: p-4, gap-2) */
  --target-min: 1.5rem;          /* 24px: the floor for any pointer target (WCAG 2.5.8) */
  --control-height-sm: 2rem;     /* 32px: icon-only buttons, dense rows */
  --control-height: 2.25rem;     /* 36px: buttons and inputs */
  --header-height: 3.5rem;
  /* under the sticky header, and the app-level alert above it while one shows (UI-FBK-18) */
  --sticky-top: calc(var(--alert-clearance, 0px) + var(--header-height));
  --split-pane-height: calc(100dvh - var(--sticky-top)); /* the side panel beside a list */
  --sidebar-width: 15rem;
  --sidebar-height: calc(100dvh - var(--sticky-top)); /* it stays put as the page scrolls */
  --content-narrow: 48rem;       /* forms, settings, dialogs (DL-373) */
  --content-prose: 100ch;        /* a guide article's text (DL-373) */
  --docs-card-min: 16.25rem;     /* a Documentation card's narrowest width (DL-339) */

  /* Focus ring */
  --focus-ring-width: 2px;
  --focus-ring-offset: 2px;

  /* Motion */
  --duration-fast: 120ms;
  --duration-base: 200ms;

  /* Layers */
  --z-header: 10;
  --z-toolbar: 20;
  --z-popover: 30;
  --z-dialog: 40;
  --z-toast: 50;
}
```

The type scale is one step larger than Tailwind's default at the small end on purpose (the
smallest allowed text is 14 px, where Tailwind's `text-xs` is 12 px), so Tailwind's own
`text-xs`, `text-3xl`, and so on do not exist here.

### 3.3 Base rules (in `base.css`)

```css
:where(a, button, input, select, textarea, summary, [tabindex]):focus-visible {
  outline: var(--focus-ring-width) solid var(--color-focus);
  outline-offset: var(--focus-ring-offset);
}

html {
  /* Keeps keyboard focus clear of the sticky header, an app-level alert and a sticky selection
     toolbar (when one is showing), and any visible toasts */
  scroll-padding-top: calc(var(--sticky-top) + var(--toolbar-clearance, 0px) + 1rem);
  scroll-padding-bottom: var(--toast-clearance, 0px);
}

/* The app-level alert sits at an open dialog's bottom (UI-FBK-18) */
dialog {
  scroll-padding-bottom: var(--alert-clearance, 0px);
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

- **UI-TOK-1** Components use semantic tokens only. No raw palette values, and no component
  branches on the theme.
- **UI-TOK-2** Both themes work on every screen. The default follows the operating system;
  account settings' **Appearance** section offers System / Light / Dark (DL-137; from S2-C0g),
  stored in `localStorage` (wrapped in `try/catch`, since storage can be unavailable) and applied
  as `data-theme` on `<html>`. The end-to-end axe
  runs execute in both themes.
- **UI-TOK-3** Contrast minimums: text 4.5:1 (3:1 for text of 24 px or larger, or 18.66 px and
  bold); component boundaries, icons that carry meaning, and the focus ring 3:1 against the
  colors next to them. A new token pair meets these in both themes before it is added, and is
  added to `check_contrast.py` (§9) in the same change. When `tokens.css` exists, a test enforces
  this for every pair (open item 3, done).
- **UI-TOK-4** Font sizes are in `rem`, so text follows the user's settings. Body text is
  16 px, nothing is smaller than `--text-xs`, body line height is at least 1.5, and containers
  that hold text have no fixed height, so user text-spacing overrides do not clip.
- **UI-TOK-5** **Focus ring.** Every interactive element shows the `:focus-visible` ring from
  §3.3: 2 px, offset 2 px, in the dedicated `--color-focus` token (never the accent, a status
  tone, or a hover color), so the ring never touches the control's own fill. Never
  `outline: none` without an equal replacement. The ring is an `outline`, not a `box-shadow`,
  because outlines survive forced-colors mode. PrimeVue components use the same ring (§3.5).
- **UI-TOK-6** Every pointer target is at least `--target-min` (24×24 px) including padding,
  without relying on WCAG's spacing exception. Buttons and inputs are `--control-height`;
  icon-only buttons are at least `--control-height-sm` square (the row-remove X, the toast and
  alert dismiss X). **One exception:** the show/hide toggle inside a password field is 28×28
  (UI-FRM-10), still above the 24 px floor. Links inside running text are exempt.
- **UI-TOK-7** Durations come from tokens. No animation carries information that is not also in
  text. The global reduced-motion rule above stays in `base.css`. One exception: the spinner in
  a pending button (UI-FRM-8) turns at Tailwind's `animate-spin` speed (DL-92).

### 3.4 Control states

- **UI-TOK-8** **Buttons.** *Primary:* `--color-accent` fill, `--color-on-accent` label, hover
  `--color-accent-hover`; one per view or dialog. *Secondary:* outline in `--color-border`,
  label in `--color-text`, **no fill**; hover fills with `--color-hover`. *Danger:* the same
  shape as primary in `--color-danger` and `--color-on-danger`, for destructive actions.
  *Ghost:* no border or fill, for low-emphasis actions. A button never needs a caption below
  it; the reason text in UI-TOK-10 is only for a control that is disabled by state.
- **UI-TOK-9** **Selected.** A selected row or item uses `--color-selected`, **plus a cue that is
  not color**: for table rows, a 3 px leading bar in `--color-accent` (drawn as a border, so it
  survives forced-colors mode), with `aria-selected` or the checkbox's checked state exposing
  it; a multi-select table's row also has a checked checkbox, and a single-select one (the
  requirement tree) has none, since a checkbox there reads as multi-select (DL-244). For a
  navigation item, `aria-current="page"` plus the
  same bar. A selected row does not also get the hover tint.
- **UI-TOK-10** **Disabled and pending.** *Hide* an action the user may never take (a permission
  denial, or a state that rules it out for good, such as a decided request's Cancel;
  `allowed_actions`, DL-232). *Disable with a visible reason* an action that is blocked by
  state (archived project, last owner, no rows selected, a settings form with no
  changes to save: DL-476): `aria-disabled="true"` (the control
  stays focusable), `--color-disabled-bg`, `--color-disabled-text`, `--color-disabled-border`,
  and the reason as text tied by `aria-describedby`. A settings form's unchanged Save
  shows its reason on hover, on keyboard focus, and when pressed, never at rest, still its description
  (`Button`'s `reason`, DL-486). Exception: a selection toolbar's action may
  stay hidden until something is selected (DL-466; not a table's bulk actions, UI-TBL-8), and the tree's
  **Expand requirement** is left out for a requirement with nothing under it (DL-494). No `opacity` for disabled. A native
  `disabled` attribute is rare: only when a nearby control already explains why. **Pending is
  not a disabled look:** a pending button keeps its colors, shows a spinner and its pending
  label, has a fixed `min-width` at least as wide as its longest label ("Save changes" is
  about 134 px, so the primary button is 150 px), and ignores clicks (UI-FRM-8).
- **UI-TOK-11** **Placeholders** use `--color-placeholder`, not muted text and not an opacity;
  a disabled field's placeholder uses `--color-disabled-text`. A placeholder is an example, never
  a label (UI-FRM-1). PrimeVue's own placeholder color is mapped to the token (§3.5).
- **UI-TOK-13** A link inside running text (a paragraph, a list item, rendered markdown) is
  underlined: `--color-link` against `--color-text` is about 1.7:1, so color alone can't mark it
  (WCAG 1.4.1, DL-248). A standalone link (navigation, a lone "Go to My work") may omit the
  underline.

### 3.5 PrimeVue preset

`src/app/theme/preset.ts` extends Aura with `definePreset` and maps **every PrimeVue color role
to our variables**, using the same mapping for PrimeVue's light and dark schemes because the
variables switch themselves. Configure PrimeVue with `darkModeSelector: '[data-theme="dark"]'`
and `cssLayer: { name: 'primevue', order: 'theme, base, primevue, components, utilities' }`,
and declare the same layer order in `main.css` before `@import "tailwindcss"`. The preset must
cover (found in the spike, to be completed per component as it is adopted, UI-STY-6):

| Area | Mapping |
|---|---|
| `primary` scale | PrimeVue wants 11 steps; derive them from `--color-accent` and `--color-accent-hover` with `color-mix` |
| Focus ring | `--color-focus`, 2 px, offset 2 px, no shadow. The Button component has its own focus-ring colors per severity (primary color and a surface gray), so **override the Button focus ring for each severity** |
| Form fields | Background, border (`--color-border`), invalid border (`--color-tone-danger-edge`), **placeholder (`--color-placeholder`)**, disabled (`--color-disabled-*`), icon colors |
| Overlays, lists, menus | Surfaces, borders, and `--color-hover` / `--color-selected` for option and item states |
| Buttons | Danger severity in `--color-danger`; **secondary as the outlined variant** (the default secondary fill is not in our tokens) |
| Tags and severities | Success, info, warning, danger from the `--color-tone-*` tokens |
| Table | Header, cell, and border colors (these showed as unmapped in the spike) |

- **UI-TOK-12** The preset is the only place PrimeVue's colors are set. A component never
  overrides PrimeVue colors with its own utilities to hide a missing mapping; add the mapping.
  The SVAR widgets are the mirror case: `svar-theme.css` is the only place their colors are set
  (UI-SVR-3).

---

## 4. App shell

```
┌────────────────────────────────────────────────────────────────────┐
│ [Skip to main content]    first focusable; visible on focus        │
├────────────────────────────────────────────────────────────────────┤
│ ◉ Waterline  [Acme Corp ▾]                            [Jane D. ▾]  │
├──────────────┬─────────────────────────────────────────────────────┤
│ My work      │ <h1>Page title</h1>              [Primary action]   │
│ ──────────── │ project pages: archived banner; project header      │
│ [Waterline ▾]│ with its restriction badge                          │
│  Home        │ ──────────────────────────────────────────          │
│  Requirements│ content: the whole width beside the sidebar         │
│  Tasks       │                                                     │
│  Test cases  │                                                     │
│  Settings    │                                                     │
└──────────────┴─────────────────────────────────────────────────────┘
```

Sign-in, forced password change, and the no-access page use a minimal `AuthLayout` (centered
card, no sidebar or org menu, still a `main` landmark and a page title). 403 and 404 views
render inside the full shell when signed in.

- **UI-SHL-1** The skip link is the first focusable element (after UI-FBK-18's alert, while it shows)
  and moves focus to `main`.
- **UI-SHL-2** Landmarks: one `banner` (header), `nav aria-label="Main"` (My work and the
  project selector), `nav aria-label="Project"` (the selected project's pages), and one
  `main` (`tabindex="-1"` so the skip link can focus it). Nothing meaningful sits outside a
  landmark. A landmark is rendered only when it has content: a navigation with no links (the
  Main nav while signed out) is left out, not left empty (DL-93).
- **UI-SHL-3** The header is sticky at `--header-height`. Below 40 rem it wraps onto as many
  rows as its contents need and is not sticky, so the page reflows to 320 CSS px with no
  horizontal scroll and a taller header never covers focus (DL-98). The other sticky layers in v1
  are a table's selection toolbar, only while rows are selected (UI-TBL-8), and the item side
  panel's split pane, under the header at `--header-height` (UI-SHL-11), and a guide page's On
  this page nav, under the header from 64 rem wide and 30 rem tall (DL-340), and from 48 rem the
  sidebar, under the header at `--sidebar-height`, scrolling within itself if it's taller (owner,
  S2 feedback; S3-C0j), and the app-level alert, above the header (UI-FBK-18): the layers under the
  header sit at `--sticky-top`, which counts both. Any later sticky
  element needs the same `scroll-padding` treatment and an end-to-end focus check
  (UI-FBK-10). A table whose header is sticky inside its own scroll region fills it (never
  transparent) and pads the region's `scroll-padding-top` by its height (DL-427).
- **UI-SHL-4** **Org menu** (DL-137; from S2-C0e and S2-C0f): the header reads "Waterline"
  followed by the current org's name, and **that name is the org menu**, a menu button listing
  the orgs to switch to as links (`aria-current="true"` on the current one; each opens
  `/{org_slug}/projects`) and, when `allowed_actions` allows, the current org's **Overview**,
  **Members**, and **Settings** (UI-SHL-10), indented under it. The current org, and the project
  selector's current project, are marked as the sidebar marks a page (bar, fill, bold; UI-TOK-9;
  S5-C0g). Past about eight orgs (workspace admins see all of
  them) the popover gains a filter field. With one org and no org admin rights it is plain text,
  not a control. The current org's name is always visible. There is no separate org switcher;
  the user menu holds, in order, **Account settings** (the theme choice moved there in S2-C0g,
  DL-164), workspace **Administration** (when `allowed_actions` allows), from S2-C21d
  **Documentation** (DL-238, DL-308), and **Sign out**, with an icon and the danger tone.
- **UI-SHL-5** **Sidebar** (`--sidebar-width`), top to bottom: **My work** (an icon, bolder
  text, and a divider below it, so it reads as separate from project navigation); the **project
  selector** (UI-SHL-6); then the **selected project's pages** (UI-SHL-6). **On an admin page**
  (UI-SHL-10) the sidebar shows My work and then that admin area's section nav (the org's
  Overview, Members, and Settings; the workspace's Staff, Orgs, Users, and Settings) in place of
  the project selector and project pages (DL-137; from S2-C0f). A small caption says whose pages
  follow: **Project** above the selector (hidden from screen readers, whose button already says
  "Project:"), **Organization** and the org's name above its pages, **Workspace administration**
  above the workspace's (owner, S2 feedback; S3-C0j). An item shows only when
  `allowed_actions` allows it. Text is always visible; icons only supplement it. Below 48 rem
  the sidebar becomes a "Menu" disclosure button in the header (`aria-expanded`,
  `aria-controls`); nothing depends on hover. On a docs route the sidebar shows My work, then
  Documentation (the landing page), then the guide's groups (a label naming each list) and pages,
  the current one marked as an admin page's is (DL-338; from S3-C0g). Each group collapses, a
  `<details>` that starts open (DL-489; one the reader closed opens again on the next page), its `<summary>`
  the group's name in `text-text`, a rule above each group after the first, its pages indented (S4-C20).
- **UI-SHL-6** **Project selector and project pages.** The selector is a menu button showing the
  current project ("Choose a project" with none, as on My work and Account's pages, which clear it; S4-C13, S5-C0g) that opens a disclosure popover of **links** (not a Select or listbox),
  headed by the current org's name (it lists that org's projects only, the first 50): the user's favorites first in a
  group headed "Favorites" with a filled star, then, below a rule, "All projects in <org>" with the rest, and one flat list with no
  favorites or while a filter is typed (S4-C13); past about
  eight projects, a **Filter projects** button shows a filter field and moves focus to it (the org
  menu's the same, shared `LinkPopover`); the selector's filter searches the server, and says
  "Showing 50 of 312" when more match (DL-422), and announces each result in a polite live
  region outside the list's `aria-busy` ("12 projects.", "1 project.", "No projects match."; DL-424); then "All projects" (a menu row with an arrow, below a rule, not
  underlined) and "New project" (only when allowed; not indented) (DL-137). In the sidebar the
  selector fills its width, its arrow at the end (owner, S2 feedback; S3-C0j). Below it, the selected project's pages
  are links, flat, in this order (DL-202): Home, Requirements, Tasks (Board and Backlog as tabs),
  Sprints, Timeline, Workstreams (DL-348), Test cases, Test runs, Settings. Settings shows to every
  member and holds General, Members, Activity and Trash as tabs, each with its own check (DL-470,
  `ProjectSettingsTabs`); the Requirements page also links Trash from its header (DL-350), the
  Tasks page's link having gone in S4-C18 (R18.7). Each
  appears once its feature is built, and a turned-off or unshipped module's page is left out. A module that isn't
  shipped can't be enabled (DL-136), so a module page appears only once its module has shipped
  and is enabled. **Only the page you are on has `aria-current="page"`**: "All projects" is
  not current while you are inside a project. The page itself still shows a project header
  (name, key in monospace, status badge, lead, or a "No lead" warning badge); there is no
  separate project sub-nav row. From S1-C16 the header shows the lead's name and the selector has "New project"
  (DL-97). The per-project access review is its own page, `/{org_slug}/projects/{key}/access`,
  opened from the ⋯ menu of the members page, not a pages item; the members page has one
  Add member (by email first), whose dialog's **Add current <org slug> member** opens the picker
  instead (DL-476), and the picker's **Back** opens the email step again.
- **UI-SHL-7** **Content width:** `main` takes the whole width beside the sidebar (and beside
  the split pane when it's open, UI-SHL-11), with at least 4 (`p-4`) side padding: a page's
  header, lists, tables, and card grids span it (DL-360). A form or settings page keeps its form
  at `--content-narrow` (48 rem), left-aligned like every other page; a page's form sets the cap
  on itself, since `main` has none. A guide article, its text up to `--content-prose` (100ch)
  and its On this page beside it, is centered in `main` (DL-367, DL-373). Pages reflow down to 320 CSS px with no horizontal page scroll. A wide table scrolls inside its own
  region (`role="region"`, an accessible name, `tabindex="0"`).
- **UI-SHL-8** **Page structure:** exactly one `h1` per page, in a `PageHeader` that holds the
  page's primary action(s) on the right (wrapping below at narrow widths), and may hold a muted detail beside the `h1`,
  outside it (`after-title`: the org overview's slug; S4-C13); a project page's
  `ProjectHeader` holds them the same way (from S2-C0g, TD-49). Two exceptions: the auth
  card's pages (sign-in, the forced password change): no actions, and a plain `h1` one
  size below the app's name, the card's largest text (`text-xl`; DL-176); and a
  guide page (`/docs/<page>`), whose `h1` is its front matter's title, between the group's label
  and the lead, with no `PageHeader` (DL-340). Sections use `h2`
  and nest in order. The help link (3.2.6) is the user menu's **Documentation** item (S2-C21d,
  DL-238), in the same place on every page.
- **UI-SHL-9** **Route changes:** on navigation, set `document.title` to
  `<short title> · Waterline`, the part that tells tabs apart first: the `h1`'s `data-tab-title`
  when it has one (an item's ID, `PORTAL-RQ-2`; a project page's key and page, `PORTAL members`,
  through `PageHeader`'s `tabTitle` and `ProjectHeader`'s `page`), otherwise the `h1`'s text
  (owner, S2 feedback; S3-C0j); and move focus to the new `h1` (`tabindex="-1"`) once the view has
  rendered. A change that only alters list state through `useListQuery` (sort, filter, page)
  does not move focus; it updates a polite live region instead ("12 projects"). On a guide page
  (`/docs/<page>`), a section's hash (`#<section>`) moves focus to that section's heading instead
  (DL-311, DL-338, DL-340); so does Account settings opened at `#saved-filters` (the filter bar's
  **Manage saved filters**), to that section's heading, after a visit's first page only
  (`settlePage(target)`, DL-450). A user's action
  whose reload replaces the page (a refusal that leaves the not-found or 403 page, a save that
  finds the item gone) does the same, on a visit's first page too (`replacedPage()`; S2-C22
  review).
- **UI-SHL-10** **Admin pages.** Organization administration (overview, members, settings) and
  workspace administration (staff, orgs, users, settings) are separate pages. The entry points
  (DL-137): the org menu in the header (UI-SHL-4) for the current org's pages (and, to its
  overview, the org's name on My work and **Organization overview** on its project list; S4-C13),
  and the user menu's "Administration" item for the workspace's, each shown only when `allowed_actions`
  allows it. Each admin area's section nav is in the sidebar (UI-SHL-5; links, with
  `aria-current="page"` on the current one), not in the page, so every page is linkable and its
  list state is in the URL (DL-104): workspace administration at `/workspace/staff`,
  `/workspace/orgs`, `/workspace/users` (a person's access review at
  `/workspace/users/{user_id}/access`), and `/workspace/settings`; org administration at
  `/{org_slug}/overview` (the landing page: the org's details and its projects, each with its
  name, key, type, status, and lead, linking to its settings, its archived projects in a section
  below headed "Archived projects", each marked Archived in place of its status (DL-180; from
  S2-C0g; S3-C0k), the slug in parentheses beside the title; anyone who opens org admin pages holds inherited
  project admin, design-doc §5), `/{org_slug}/members`, and
  `/{org_slug}/settings`.
- **UI-SHL-11** **Opening an item** (a requirement, task, test case, or test run) from a list or
  the board opens it in the shared **side panel** (`ItemPanel`; DL-202, DL-321 to DL-326):
  - **Where:** at 80rem and wider (DL-383), a split pane right of the page, from under the app
    header to the window's foot, the page (its header too) narrowing beside it (DL-356); the list
    stays usable (scroll, select, expand, open another item); below 80rem, a modal overlay (the page inert, focus kept
    in it, Esc closes). Crossing the width keeps what the panel holds, and the focus in it; a dialog opened from the panel (Delete…) closes, as Cancel would (TD-109). On the
    backlog and the board, at split widths the selected task is the open one: selecting a row or a
    card opens it, another swaps in, and closing leaves it selected with focus on it; below 80rem
    selecting only selects (DL-432). A selection that opens it keeps focus on the row or card, so
    a keyboard user browses; the ID, Open, or a link moves focus to the title (DL-435).
  - **Size:** 560px by default, or narrower so the list keeps 30rem (480px) of `main`'s content
    box, never below 400px (DL-385); 400 to 800px, by a vertical separator that drags, steps through
    400, 560, and 800 on a click without a drag (WCAG 2.5.7, DL-355), and works from the keyboard
    (`role="separator"`, named, `aria-valuenow/min/max` and a value text, Left and Right
    arrows); the width is kept per viewer in `localStorage`, in try/catch, and a kept width is
    used as it is. An item's edit form goes to two columns by the item's own width (a container
    query at `@sm`, 24rem), so one column at the narrowest pane, two at its default; its details are always one. Beside the
    pane the tree's status badges stay whole, the tree scrolling
    sideways in its own named region in the Tab order (UI-TBL-1).
  - **Address:** the list's route with the item open (e.g. `?open=TA-45`), so Back closes it and
    the address can be shared; another item's ID swaps it and updates `?open`. A direct link to
    an item, and **Copy link**, use the full-page route; an item with no page yet (a task until
    S3-C23, DL-425) has no **Open full page**, and **Copy link** copies the list's address with it
    open. For requirements, the tree's ID opens it at `…/requirements?open=RQ-<n>` (DL-262); for
    tasks, the backlog's at `…/tasks/backlog?open=TA-<n>`.
  - **Header** (DL-489): on one line, the item's ID (mono) and status badge, with **Awaiting approval** beside it
    while a request is pending (DL-386), and at the line's right end **Open full page**, **Copy link**, and **Close**; then the title, the panel's heading, a type size above
    its sections (`text-xl` in the panel, `text-2xl` on the page; F15, DL-396), described by the
    ID and status so they're read as it takes focus. The three come before the title in reading and Tab
    order, so Shift+Tab from the focused title reaches Close (icon buttons, each with an
    accessible name, and the same words in our tooltip, `v-tip`, on hover and keyboard focus,
    UI-FRM-17; DL-469). On the title's line, at its right, or under it where they don't fit: **Change status**
    (`StatusMenu`), one **Actions** menu (icon `menu`): **Edit** and the other actions, each group after a separator
    (its danger items after another, the menu hidden when empty; `ItemActionsMenu`, R16.8), and a requirement's
    **Add task**. Then
    the item's fields (`ItemDetails`, under a hidden "Details" `h2`, beside Description's):
    in view mode a **summary line** (a `dl` of one-line facts, `flex flex-wrap gap-x-4 gap-y-1`:
    a task's Type, Priority, Assignee, and Phase; a requirement's Priority and Reporter; R16.2's
    pick (b), S4-C16a; Type and Priority `whitespace-nowrap`, a name or phase `min-w-0
    break-words`, on one line when it fits and broken when it can't, WCAG 1.4.10, owner at the
    review), then a native `<details>`,
    closed, its `<summary>` **More details** in `--color-link`, holding the labelled groups
    (`DetailsGroup`, an `h3` each over a one-column definition list, each term beside its value, the rows
    `gap-y-1.5` and the groups `gap-4` apart; the edit form keeps two columns and its spacing, DL-491 (6);
    DL-448, DL-451, DL-452):
    **Overview** (a bug's Severity, a task's Requirement, and Restriction; a requirement's
    Parent and Restriction), **People** (a task's Reviewer and Reporter), and **Planning** (a
    task's Workstream, Start and Due dates, Estimate, and Time taken). The item's full page has
    the same actions beside its `h1`, the ID and status under it, its content capped at
    `--content-prose` (TD-118). The panel's focused title shows a 2 px `--color-focus` underline
    in place of the ring (TD-119, UI-TOK-5's replacement). An empty live region takes no space (F18).
  - **Edit mode** (F17, DL-395): the actions go; the heading (the panel's title, the page's `h1`)
    reads **Editing <ID>**, the title being in its field; each field takes its value's place
    in the same group, the facts it doesn't change staying in theirs (Priority's field in its
    cell; F17's one grid superseded by the groups, DL-448); edit mode shows every group, with no
    summary line. The Reporter is a picker for those with `task.reassign_reporter` /
    `requirement.reassign_reporter` (TD-144).
  - **Focus and landmarks:** opening or swapping focuses the title; at wide widths focus isn't
    trapped and the panel is a complementary region named for the item ("Requirement
    PORTAL-RQ-3"); Esc closes it when focus is inside and nothing there used the key (an edit
    form, a menu, a dialog opened from the panel); closing returns focus to the ID that opened
    it, or the page's `h1`. The open item's row is marked by more than color: the selected
    background, a bold title, and an "Open" label with a panel icon; its ID link has
    `aria-current="true"`. The board's open card is the selected one, its fill and leading bar,
    with `aria-current="true"` (S4-C18).
  - **Unsaved edits:** Close, Esc from outside the edit form (in it, Esc does nothing), Back,
    another item's ID, and Open full page first ask **Discard your changes?**, naming the item and
    what happens, with **Keep editing** (initial focus) and **Discard changes** (danger).
- **UI-SHL-12** **Creating an item** is a dialog with the essential fields that the user can
  **expand into a full page**, keeping what they typed; after creating, they land on the new
  item to fill in the rest (DL-202). For requirements, **Open as a full page** carries what was
  typed to `…/requirements/new` in the history entry's state, and creating opens the new
  requirement's page (DL-250, DL-261).
- **UI-SHL-13** **A turned-off module's page** (a bookmark to Sprints after the module was turned
  off) is an explanatory page inside the project, not a 404: "The Sprints module is turned off
  for this project. Contact your administrator for questions.", with the module's name. A module
  that hasn't shipped has no page at all (DL-200).
- **UI-SHL-14** **Breadcrumbs** (DL-327, DL-328, DL-357, DL-358): one trail (`Breadcrumbs`, on
  PrimeVue's `Breadcrumb`, flush with the `h1` it sits above) on every page but the top-level
  ones, in place of single back links.
  - **What it holds:** inside an org, Org › Project › Section › Item (the org's crumb, with a
    building icon, opens its projects; a project page's trail comes from `projectCrumbs`; Project settings' tabs are
    `Settings › <tab>`, and Access review `Settings › Members › Access review`, DL-470); outside
    one, its area (`Workspace › Users`, `Account settings › Change password`). An item is its ID,
    in mono, after its ancestors (the read's `ancestors`, root first). My work, Account settings,
    an org's projects, the Documentation landing page (an article under it, from S3-C0g, has
    `Documentation › <article>`), and the error pages have none; the side panel, not a page, has
    none either. A crumb the viewer may never open isn't shown: a person's access review shows
    `Workspace › Users › <name>` only with `workspace.view`, and none to an org admin who came
    from the org's members (the route names no org) (DL-358).
  - **How it reads:** `nav aria-label="Breadcrumb"` with an `ol`; every crumb but the last is a
    link, the last plain text with `aria-current="page"` and the only crumb with it (a link to
    the page it's on, Workspace on Staff, is `aria-current="false"`); the chevrons are
    decorative. It wraps when it doesn't fit (PrimeVue's own CSS would scroll it, the scrollbar
    hidden). 14px
    (`--text-xs`): links in `--color-text-muted`, `--color-text` and underlined on hover and
    focus; the current crumb in `--color-text`.
  - **Narrow:** under 40rem the middle crumbs fold into a "…" menu button ("Show 2 more levels"),
    the first and last kept; its menu lists them as links and opens with focus in it.
- **UI-SHL-15** **Page sections** (S4-C12, Q21): on a settings page, each section is a
  `<section>` with an `h2` at `text-xl font-semibold`; sections are `gap-8` apart; each section
  after the first rendered one has `border-t border-border-subtle pt-6` (written
  `border-t border-border-subtle pt-6 first-of-type:border-t-0 first-of-type:pt-0` on every
  section, so a section hidden by permission never leaves a divider on top); a hint under a
  heading sits `gap-1` below it (the heading and hint wrapped in `flex flex-col gap-1`). A Danger
  zone keeps its bordered box (UI-FRM-14) and no divider. A section closed by default (Account's
  Sessions, DL-476) keeps its `<section>`, its `h2` inside the `<summary>` of a `<details>`, the
  rest after it in `mt-4 flex flex-col gap-4`.
- **UI-SHL-16** **Page tabs** (S5-C0f): a page's tabs are links in `PageTabs`: 20 px text, the current one
  with `aria-current="page"` and a 3 px accent bar. An item's tabs take the same text
  (`tabLook.ts`' `TAB_TEXT`) on PrimeVue's `Tabs`, and wrap where they don't fit; the markdown editor's Write and Preview keep their own look.

---

## 5. Forms

- **UI-FRM-1** Every control has a visible `<label for>`. A placeholder never replaces a
  label, and nothing essential appears only as a placeholder. A value the user can't change, shown
  among fields (Account's email), is a `readonly` field, not a disabled one: it takes focus, so it's read and
  copied, on `--color-disabled-bg` with `--color-text-muted` text and the usual border (`TextField`'s
  `readonly`; owner, S5-C0f), and its help says who can change it.
- **UI-FRM-2** **Required marking:** a required field's label ends with a **red, bold asterisk**
  in `--color-danger` (at least 6:1 on every surface), marked `aria-hidden="true"`, and the
  control has `aria-required="true"`. A form with any required field starts with the legend
  "* Required field" (the asterisk drawn the same way); on Sign in, whose form is the page's only
  content, it sits `gap-1` under the `h1`, before the form (S4-C12). Optional fields are unmarked. Forms use
  `novalidate`, so our messages replace the browser's pop-ups. The asterisk is red on purpose:
  it is the one place the owner chose danger red for something that is not an error.
- **UI-FRM-3** **Help text** for a hard rule (a format, a limit, what the field is for when the
  label can't say) is **visible**, sits between the label and the control (except the password
  requirements list, which sits under the field, UI-FRM-10, DL-91), and is tied to the
  control with `aria-describedby`. It is short and never hard-codes a number the server owns (the
  password length changes with TD-12). Most fields need no help text at all. An optional nicety
  uses a hint instead (UI-FRM-17).
- **UI-FRM-4** The server is the validator. The client checks only that a required field is not
  empty; every other rule (format, uniqueness, policy) comes back as a 422 and is shown as the
  server wrote it. Do not copy business rules into the UI (`frontend/CLAUDE.md`). Exceptions:
  the password requirements list (UI-FRM-10) checks the requirements the server publishes as the
  user types; the server still decides on submit (DL-91); and a 422 on a listed requirement is
  shown as that line's own label with a "Not met:" cue, not the server's message (DL-95). And
  the add-person flow checks an email's shape before its user check, on step 1 and on step 2's
  editable email (UI-FRM-13, DL-137; from S2-C0h); the server still decides.
- **UI-FRM-5** **Field errors from a 422** (`details.fields[]` with `loc`, `message`, `type`):
  the last element of `loc` names the field. Show the message directly under the field with an
  error icon and text in `--color-tone-danger-fg`, give the control a thicker (2 px)
  `--color-tone-danger-edge` border, set `aria-invalid="true"`, and add the message's id to the
  control's `aria-describedby`. The border is extra: the icon and message carry the meaning.
  Errors appear only after a failed submit, never as the user types (the password requirements
  list, UI-FRM-10, is guidance, not errors). One exception: a 422 on a requirement the password
  requirements list names is shown on that line of the list, not as a separate message
  (UI-FRM-10, DL-94).
- **UI-FRM-6** **No error summary box.** The inline errors are the errors. When a submit fails,
  move focus to the **first invalid field**, and announce through a visually hidden polite live
  region "N fields need attention: Name, Key" (or "1 field needs attention: Name"). An error whose
  `loc` matches no field, and every form-level failure, is a form alert (UI-FRM-7). A field's
  error clears when the user edits it. A repeat of the same announcement is cleared and set
  again after a short delay in another task (`useAnnouncer`, or `useFormErrors` in a form), never in the
  same task, so the browser sees a change and reads it again (DL-93).
- **UI-FRM-7** **Form-level failures** use the `Alert` component (§6.1, UI-FBK-13) at the top of
  the form, `role="alert"`, with focus moved to it and the user's typed values kept, and plain
  copy written by us: **403**, "You don't have permission to do that", then refetch the entity
  so `allowed_actions` is current (a 422 `confirmation_required` or `confirmation_not_needed` on
  `export_control_confirmed`, meaning the project's export control changed, refetches it too,
  DL-116, as does `members_changed` on `confirmed_member_ids`, meaning its explicit members did,
  DL-120; their alert keeps the server's message, DL-123); **409**, a warning alert, "Someone else changed this while
  you were editing. Reload to see the latest version", with a Reload button, and the typed
  values stay until the user presses it; **network_error**, "We couldn't reach the server", with
  a Retry button; anything else, a generic message with no codes or stack details. The alert has
  a dismiss X; the form stays usable. Retry first moves focus to the control whose action failed,
  which shows its pending state, then repeats the action, so focus never falls to the page while
  the alert is replaced; dismissing returns focus as UI-FBK-13 says (DL-93). A **row or inline
  action** whose control stays in place beside its alert (a favorite star, Restore, Sign out
  other sessions) shows the same alert without Retry: pressing the control again is the retry.
  A control that leaves or changes when its action fails keeps Retry (DL-319).
- **UI-FRM-8** **Pending state:** the submit button stays enabled in the DOM with
  `aria-disabled="true"` (a real `disabled` would drop focus), keeps its normal colors (UI-TOK-10),
  its label changes to "Saving…" with a small inline spinner, its width is fixed so nothing
  shifts, and clicks are ignored until the request ends. (The no-spinner rule is for page and
  panel loads, not pending actions; screen-inventory step 5.) A polite live region announces
  "Saving…" and then the outcome.
- **UI-FRM-9** **Live availability checks** (project key, slug, username, email): debounced
  about 300 ms, shown as text under the field and announced through a polite live region
  ("Key is available" or "Key is taken"). They reveal only whether a value is taken, never
  where, and never block submitting; the server still decides. One exception: a user changing
  their own username in their profile gets no live check, since the user check is for admins
  (DL-66); a taken name comes back as the 422 on save (UI-FRM-5).
- **UI-FRM-10** **Password fields:** correct `autocomplete` (`username` or `email` for the
  identifier, `current-password`, `new-password`); paste is never blocked; **no `maxlength`**;
  **no "confirm password" field**. Where users choose their own new password (not an admin's
  generated temporary password, UI-FRM-11), a **requirements list** sits under the field
  (`PasswordRequirements`): each requirement the server publishes (`GET
  /api/auth/password-policy`, its label included) is a line with an icon and text that turns
  from unmet to met as the user types, never color alone; the icon's state is also visually
  hidden text ("Met" / "Not met"), read with the label; a 422-marked line's visible "Not met:"
  takes its place (DL-96). The list is tied to the field with
  `aria-describedby`, so it is read when the field gets focus, and is not a live region: nothing
  is announced per keystroke. A requirement the screen can't check (one it doesn't know, or "not
  your current password" with no current-password field) is shown as plain text. No number is
  written into the screen (DL-91). **A 422 on a listed requirement** (its field error's `type` is
  the requirement's `code`) shows on that line of the list instead of as a separate message
  under the field: the line keeps its label, prefixed "Not met:", and turns to the error state
  (error icon and text in `--color-tone-danger-fg`; DL-95), the field gets the 2 px danger border and `aria-invalid`, and it
  counts in UI-FRM-6's announcement and takes focus like any invalid field. An error the list
  doesn't name (the 256-character cap) is shown under the field as UI-FRM-5 says (DL-94). The show/hide toggle is a small icon button **inside** the field
  (28×28, `type="button"`, `aria-label` "Show password" / "Hide password", `aria-pressed`, and a
  `title`), and the browser's own reveal icon is hidden (`::-ms-reveal`). Whether a password
  manager's icon collides with the toggle on the real sign-in page is still to check (§10).
- **UI-FRM-11** **Temporary password:** before saving, an editable field pre-filled with the
  generated password and a "Generate another" button; after saving, a read-only display with a
  Copy button and the text "This password is shown once. Give it to the user; they must change
  it at first sign-in." Copy announces "Copied" through a live region, and if the clipboard is
  blocked says so plainly ("Couldn't copy. Select the password and copy it yourself.") rather
  than claiming success.
- **UI-FRM-12** **Grouping and choice controls:** related radios or checkboxes sit in a
  `<fieldset>` with a `<legend>`; a single checkbox's label is to its right. Use radios for
  three or four choices on a page, and a Select for more fixed choices, or for fixed choices in a
  dialog's form (type, role, priority; DL-259). Use the combobox only
  where the user must search people, orgs, or requirements (`RequirementPicker`, from S4-C14a: by
  key, number, or title, "None" among its options; the value changes only when an option is
  chosen); a people picker is the shared `PersonPicker`, which
  opens its list on focus and searches the server as the user types (DL-137, DL-422);
  past a full page, a muted last row says "<n> more matches, click to expand", and choosing it
  adds the next page, its first person the active option (DL-423). Text typed that names no one
  is never taken as no one (DL-493): Enter over it doesn't submit the form, and leaving the field
  puts back who was chosen and says so; only an emptied field means none. Choosing
  several people adds each from the picker to a list below it, each with a Remove button named
  for the person (the approvers); a default that names no one is a radio beside it (**Me** /
  **Someone else**, the first admin).
- **UI-FRM-13** **No redundant entry (3.3.7):** a multi-step flow keeps what the user typed
  (**Back** from a project's **Add current <org> member** keeps the email and role given before it). The
  **email-first** add-person flow asks for the email first and checks it (the user check, DL-66).
  If an account exists, a confirm step says only "An account already exists for <email>. Add
  them?" (never the account's name or username) and adds them on confirm; if it is already a
  member, the error says so (on an organization, at step 1, under Email, as for a deactivated account).
  This step, and a project's step to add an account from outside the
  organization to it too (`join_org`), start on Back (DL-117; UI-FRM-14). Step 1 checks the
  email's format before the user check. Otherwise step 2 shows the email as an **editable** field,
  checked again through the user check on Create account if it changed since the last check (an
  existing account opens the same confirm step; DL-185), so a mistyped email is fixed there rather
  than by going back, and asks for the name, the username, and the temporary password
  (UI-FRM-11); being a field, the email's value stands apart from its label (DL-137; from S2-C0h). The username is pre-filled with the server's
  suggestion for the name (`jane-doe`) and follows the name until the admin edits it; it is
  checked live (UI-FRM-9). The member table has separate Name and Email columns.
- **UI-FRM-14** **Dialogs:** native `<dialog>` opened with `showModal()`, so Esc closes and the
  page behind is inert (focus stays in the dialog; the browser's Tab may cycle through its own
  UI, which is expected). Initial focus goes to the first field in a form dialog, or to its
  title when that field opens a list on focus (a project's Add member picker, DL-378; `ModalDialog`'s
  `startOnTitle`); a confirmation
  dialog starts on its Cancel button, even when it holds a field such as a confirm checkbox
  (DL-115), and a confirmation step inside a dialog (an existing account, joining the
  organization) starts on its Back button (DL-117). When a dialog moves to a new step, the step's
  explanatory text is in the `aria-describedby` of the control that gets focus, so the reason is
  read with it (DL-118). Focus returns to the control that opened the
  dialog on close; **if that control no longer exists** (a removed row), focus goes to the row
  now at that position, or to the `h1` if there is none. A dialog is **centered** in the
  viewport, checked by an end-to-end test (DL-137; from S2-C0e). The confirm button names its
  action ("Remove member", never "OK"); destructive confirms use the danger button. A
  destructive action on a settings page (archiving a project) sits in a **"Danger zone"**
  section with a danger-tone border and heading (DL-137; from S2-C0h). An archived project's
  Unarchive stays there, the one button changing in place so focus stays on it (DL-186).
- **UI-FRM-15** **Buttons:** one primary button per form or dialog: a page with several forms
  that each save on their own (project settings' **Save settings** and **Save restriction**)
  gives each form's submit the primary tone (DL-377). A section's actions follow the same rule:
  its next step is its one primary (the Approval section's Request approval, Re-request, or an
  approver's Approve), an exceptional path is a `secondary` (outlined) button after a divider
  (Approve by hand, DL-469), and a blocked action comes after the ones that can be taken, its reason on the line below the buttons (F14).
  A submit button is
  `type="submit"` and Enter submits; every other button is `type="button"`. Navigation is a
  link, an action is a button. Don't disable a submit button because the form is invalid: users
  can't tell why, so let them submit and show the errors. **Exception:** an export-control
  confirmation checkbox. Its confirm button is `aria-disabled` with the visible reason "Check
  the box to continue." until the box is checked (UI-TOK-10), because submitting without it is
  never valid and the reason is shown.
- **UI-FRM-16** **Layout:** one column, label above control, control width suggests the expected
  input. No autofocus on page load; focus moves only in a dialog, on a failed submit, or on a
  route change (UI-SHL-9). The one load that moves focus is a guide page (`/docs/<page>`) with a
  section's hash, to that section's heading (DL-311, DL-340).
- **UI-FRM-17** **Field hint** (for an optional nicety, and for naming an icon-only control such
  as the row-remove X): a short text that appears on pointer hover **and** on keyboard focus, stays
  visible while the pointer is over it, and is dismissed with Esc. A hint is never the only copy:
  the same text is in `aria-describedby` or the accessible name. Hard rules use visible help
  text (UI-FRM-3), not a hint. The side panel's icon buttons, the Actions menu's, and the ⋯ menus' show their
  names in our own tooltip, `v-tip` (`app/tip.ts`), with no `title` beside it, and a blocked Save its
  reason (UI-TOK-10): one element in the
  browser's top layer, so it shows above a modal dialog, and its Esc closes nothing else (S5-C0e,
  TD-156). The other icon buttons still have a `title`, on hover only (TD-174).

---

## 6. Feedback

### 6.1 Where does a message go?

| Situation | Mechanism | Where | Focus and announcement |
|---|---|---|---|
| Field validation (422) | Inline error under the field (UI-FRM-5) | Under the field | Focus to the first invalid field; polite "N fields need attention" |
| Form-level failure (403, 409, network, 500) | `Alert`, dismissible | Top of the form | `role="alert"`; focus moves to it; typed values kept |
| An action from a list, row, or menu fails | `Alert`, dismissible; refetch | Above the list | `role="alert"`; focus stays on the control |
| An action succeeds and the view shows it | Nothing extra | The changed view | Polite live region for the change |
| An action succeeds but leaves no visible trace (row removed, value copied, settings saved) | Toast | Toast region (§6.2) | Polite live region; never takes focus |
| 401, session ended | Redirect to `/sign-in?next=…` | Sign-in page says "Your session ended. Sign in again." | Standard route-change focus |
| 403 `password_change_required` | Redirect to the change-password screen | That screen | Standard route-change focus |
| 403 on a page the user may not use (an admin page) | `ForbiddenView` inside the shell (UI-FBK-14) | Content area | Focus to the `h1` |
| 404, whether the page does not exist or the user can't see it | `NotFoundView`, **identical for both** (UI-FBK-14); no redirect | Content area | Focus to the `h1` |
| Signed in with no memberships left | `NoAccessView` (design-doc §4) | Full page | Focus to the `h1` |
| A region or page fails to load | `ErrorState` with a Try again button; the rest of the page stays usable (UI-FBK-15) | Where the content would be | Focus unchanged; after a successful retry, to the `h1` |
| An error no view handled | `Alert`, dismissible, with Reload (UI-FBK-18) | Top of the window, or in the open dialog | `role="alert"`; focus unchanged |
| Loading | Skeleton (§6.3) | Where the content will be | `aria-busy="true"` |
| Nothing to show | `EmptyState` (UI-FBK-8) | Where the content would be | None |

- **UI-FBK-1** An error is never only in a toast. Toasts confirm; they never report failure and
  never hold information the page does not also show.
- **UI-FBK-2** `role="alert"` is used only for a message that appears because of something the
  user just did: a submit, a row action, or a load or retry the user asked for. A message already
  on the page when it loads is plain text in a labelled region, so a screen reader doesn't read
  it out on arrival. An alert reporting a new event is a new element, keyed on a counter in the
  shared code (`useFormErrors`' `alertKey`), so a repeat with the same text is announced again;
  the role is never added to an element already on the page (DL-93).
- **UI-FBK-3** Messages say what happened and what to do next, in plain language, with no codes in
  the headline or body. Use the server's `message` for field errors (it is written for users) and
  our own copy for 403, 404, 409, and network errors. A small "Error 404" label above an error
  page's heading is allowed (it helps support) but never in the heading. The 404 copy must not
  reveal whether the thing exists.
- **UI-FBK-4** A state-based denial (archived project, last owner, last system admin, nothing
  selected) is explained in text beside the disabled action (UI-TOK-10), from data the screen
  already has (build plan, "Web screens"). Actions the user may not take at all are hidden
  (`allowed_actions`).
- **UI-FBK-5** **Status is never color alone.** A badge is an icon, text, and a tone;
  one with no meaning beyond its text, as a project's key on My work, is neutral with no icon. Stored
  values map to `{label, tone, icon}` in the single display-mapping module that
  `frontend/CLAUDE.md` already requires for labels. Every badge also has a 1 px border in its
  `-edge` color, which survives forced-colors mode. Mappings (later enums are mapped as each
  first appears). The Slice 1 project status:

  | Value | Tone | Label |
  |---|---|---|
  | `planning` | neutral | Planning |
  | `active` | success | Active |
  | `on_hold` | warning | On hold |
  | `completed` | info | Completed |
  | `cancelled` | neutral | Cancelled |

  An archived project on the org's project list, shown with **Show archived**, carries
  **Archived** (neutral, the pause icon) beside its status (DL-475). An archived workstream, listed with **Show archived** on the
  Workstreams page, carries the same badge beside its name (DL-444, S3-C27a).

  A phase whose end date is later than its baseline end carries **<n> days late** ("1 day late";
  warning, the warning icon) after the date in its Timeline End cell, a space between them so they
  read apart (S4-C19).

  The requirement status (DL-148), with "Approved · modified" for an approved requirement
  edited since (design-doc §6.1):

  | Value | Tone | Label |
  |---|---|---|
  | `draft` | neutral | Draft |
  | `approved` | success | Approved |
  | (approved, modified) | warning | Approved · modified |
  | `in_progress` | info | In progress |
  | `done` | success, with a check icon | Done |
  | `rejected` | danger | Rejected |
  | `deferred` | neutral, with a pause icon | Deferred |

  An approval request's status, and one approver's decision (design-doc §6.2; S2-C20):

  | Value | Tone | Label |
  |---|---|---|
  | request `pending` | info | Awaiting approval (as the requirement's own badge while it waits, DL-386) |
  | request `approved` | success | Approved |
  | request `rejected` | danger | Rejected |
  | request `cancelled` | neutral, with an x icon | Cancelled |
  | decision `pending` | neutral | Not decided |
  | decision `approved` | success | Approved |
  | decision `rejected` | danger | Rejected |
  | decision `replaced` | neutral, with a pause icon | Replaced |

  The task status, and a task's priority and severity (owner, S3-C18). Every priority has a badge
  (S4-C18, R18.4); a severity reads "Severity S1" (a visually hidden "Severity ").

  | Value | Tone | Label |
  |---|---|---|
  | `todo` | neutral | To do |
  | `in_progress` | info | In progress |
  | `blocked` | danger, with an alert icon | Blocked |
  | `in_review` | info, with an eye icon | In review |
  | `done` | success, with a check icon | Done |
  | `cancelled` | neutral, with an x icon | Cancelled |
  | priority `critical` | danger, with an alert icon | Critical |
  | priority `high` | warning | High |
  | priority `medium` | neutral, with a minus icon | Medium |
  | priority `low` | neutral, with an arrow-down icon | Low |
  | severity `s1` | danger, with an alert icon | S1 |
  | severity `s2` | warning | S2 |
  | severity `s3`, `s4` | neutral | S3, S4 |
  | no requirement (a task's detail, S3-C23) | warning, with an alert icon | No requirement |

  A phase's status on the Timeline, as the project's (DL-445, S3-C27):

  | Value | Tone | Label |
  |---|---|---|
  | `planned` | neutral | Planned |
  | `active` | success, with a check icon | Active |
  | `completed` | info, with a check icon | Completed |

- **UI-FBK-6** **Persistent banners** sit at the top of `main` and are text plus icon plus
  tone: the archived project (info tone, "This project is archived. It is read-only."). **They
  are not dismissible**: they state what the page is, not that something happened. A project's
  **restriction** is a badge in the project header, not a banner (DL-137; from S2-C0d): the level
  and each category as text, with the tone's icon (Internal info, Confidential warning;
  categories with no level show "No restriction level" in Internal's tone; a project with no
  level and no categories has none), never color alone. From S5-C0k the badge leaves out every
  category but `export_controlled`, and there is none for the others alone (DL-485). The badge starts with a visually hidden
  "Restriction: ", so read alone it says what it is (DL-179; from S2-C0g). A content item's
  badge (a requirement's, from S2-C18) shows its effective restriction, its own with the
  project's (design-doc §3.1, DL-265). A "Deactivated" neutral badge follows a deactivated
  user's name everywhere it appears, except in a people list (a roster, an access review), where
  the row's text is muted and "· Deactivated" follows the name (`PersonName`; owner, S3-C0k), and
  the workspace users list, where the row's text is muted and the Status column reads "Deactivated"
  as plain text, no badge (DL-137, from S2-C0g; DL-476, from S4-C14a), and whose Role column shows the workspace role and system
  admin as text ("Owner, System admin", "System admin", "Admin"), or "User" for neither, with
  system admins who have no workspace role listed last (DL-183, DL-188; from S2-C0j); the
  per-person access review shows system admin as text too (DL-189, from S2-C0j). **Deactivated
  users are left out** of every picker and of the member and user lists (org members, project
  members, workspace staff and users); that scope's admins get a "Show deactivated" toggle, in
  those lists' List settings menu (UI-TBL-10, DL-419, S4-C15), in the URL like any list filter (UI-TBL-2), which mixes deactivated people in
  (with only deactivated people, the "nothing yet" empty state, and for those admins one
  sentence pointing to the checkbox, DL-297), and the badge and Status column apply there (DL-200, DL-295, DL-297; the built Slice 1
  lists change in S2-C21a, DL-238). The lead field keeps a current lead who has been
  deactivated until replaced, and its help text says they are (DL-493); the access reviews keep
  listing deactivated people (DL-296). Items still assigned to them are highlighted.
- **UI-FBK-7** **Confirmations** for destructive or irreversible actions use a dialog
  (UI-FRM-14), never `window.confirm`, `alert`, or `prompt`.
- **UI-FBK-8** **Empty states** distinguish two cases. *Nothing exists yet:* a heading ("No members
  yet"), one sentence, and the primary action only if `allowed_actions` allows it (a user who
  can't add sees the same page with no button and a sentence naming who can). *No results match:*
  the heading names the filter ("No members match “zzz”"), one sentence, and a "Clear filters"
  button that returns focus to the filter field and announces the restored count.
- **UI-FBK-13** **Alerts** (the `Alert` component: tone, icon, text, optional actions) that report
  an event, meaning a failed submit or a failed row action, carry a **dismiss button at the top
  right**, named "Dismiss alert", at least 32×32. Dismissing removes the alert, announces "Alert
  dismissed", and, if focus was inside the alert, returns it to the control that caused the alert
  (or the `h1` if that control is gone); a row or menu action's alert does it through
  `useActionFailure`'s `dismiss(returnTo)`, whose `said` the view's polite live region shows
  (DL-448, DL-451). An alert that reports a **state** is not dismissible: a
  persistent banner (UI-FBK-6) and a region's `ErrorState` (UI-FBK-15).
- **UI-FBK-14** **Full-page errors** render inside the shell, so the person is never stranded, with
  a small "Error 404" or "Error 403" label, an `h1`, one plain sentence, a primary link to a useful
  page (Projects, or My work), and a quieter second link. The title is set to the page's name
  ("Page not found · Waterline", "No access · Waterline") and focus moves to the `h1`. **404** is
  used for a missing page, a mistyped address, and a thing the user cannot see, with identical
  words and behavior, so a non-member cannot learn that a project exists. **403** is used only
  where the page's existence is public and the action is not (an admin page for a non-admin), and
  says who to ask. A more custom ("fancier") error page is a planned content change; the
  structure here stays.
- **UI-FBK-15** **A region that fails to load** shows `ErrorState` in place of the content: a
  danger `Alert` with a "Couldn't load <thing>" title, one sentence, and a **Try again** button; no
  dismiss button. The sentence is "Something went wrong on the server. Try again in a moment." when
  the error has a reference (UI-FBK-17), else "Check your connection, then try again.". Try again shows a pending state on the
  button; if it fails again focus stays on it; when it succeeds focus goes to the `h1` (the button
  that had focus is gone).
- **UI-FBK-16** **Undo** (DL-448, DL-451; Workstreams' Archive only): the success message
  (`SuccessStatus`) carries an **Undo** button after its text, named for what it undoes ("Undo
  archiving Finance", its visible word first; while pending, "Undoing…" alone, its control kept
  until the list has reloaded), with no time limit (WCAG 2.2.1);
  it goes at the next action or reload. Undo runs the opposite action, whose own message ("Finance
  unarchived.") replaces it without an Undo, and focus goes to the row's ⋯ More actions, or as
  after any action when the row isn't listed. A failed Undo is a row action's failure (UI-FBK-13).
- **UI-FBK-17** **Error references.** A server error (a status of 500 or more, or an error response
  the app can't read) shows "Reference: <id>", the request's ID, under the message, small and muted,
  the ID in the mono font and selected whole by a click, so the owner can find the request in the
  logs (`wl logs api | grep <id>`). A 4xx or a network failure shows none: its message already says
  what to do; nor does a success whose body can't be read, whose ID the app doesn't have.
  `referenceFor(error)` (`src/api/client.ts`) decides; `Alert`'s `reference` draws it. A region
  passes its error to `ErrorState` (`:error`; `errorReferences.spec.ts` fails on one that doesn't), a
  form has it from `useFormErrors`, and a row or menu action passes its error to
  `useActionFailure`'s `show`, `undefined` when there's none. A failure said as text at a field or in
  a menu, with no `Alert` (a person search, the project selector, the saved filters), shows none.
- **UI-FBK-18** **An error no view handled** (a bug; `src/app/unhandledErrors.ts`) is one live,
  dismissible alert on either layout: "Something went wrong. Reload the page if it keeps
  happening.", with Reload and no reference. It's sticky at the top of the window, above the header,
  its height added to the sticky layers under it (`--sticky-top`) and to the focus clearance; while a
  modal dialog is open it's at the bottom of that dialog instead, the page behind being inert, and
  moves out when the dialog closes (one opened over an alert already showing leaves it behind, until
  it closes). Focus doesn't move to it, and what has focus scrolls clear of it; Dismiss returns focus where it was when
  the error came, or to the `h1` (a dialog's title) when that has gone. Opening another page clears it (DL-474). It comes
  before the skip link and outside the landmarks: the exception to UI-SHL-1 and UI-SHL-2, only while
  it shows.

### 6.2 Toasts

- **UI-FBK-9** One viewport, always in the DOM from page load as `role="status"`
  (`aria-live="polite"`). A toast is text plus a dismiss button (32×32, named "Dismiss
  notification"), and never contains other actions. It stays 8 seconds, longer for long text; the
  timer pauses while the pointer is over it or focus is inside it, and resumes with the time
  that was left; the user can dismiss it. At most three show at once; when a fourth arrives the
  oldest is dropped. A toast never takes focus, and one raised while a modal dialog is open waits
  until the dialog closes. Dismissing a toast that had focus returns focus to the control that
  raised it.
- **UI-FBK-10** **A toast never covers the focused element.** The viewport sits at the **bottom
  right of the browser window** (full width at the bottom below 40 rem). While toasts show, the
  stack sets `--toast-clearance` to its height plus 2rem, which feeds the
  `scroll-padding-bottom` in §3.3. When a toast appears and the focused element sits under the
  viewport, the viewport flips to the bottom left for that toast. A `focusin` listener, active
  while toasts show, calls `scrollIntoView({ block: "nearest" })` on focus that lands behind a
  toast, which scroll-padding then keeps clear; focus inside a toast itself never triggers the
  flip. The same rule applies to the sticky header and a sticky selection toolbar (UI-SHL-3,
  UI-TBL-8). An end-to-end helper (§9) enforces it. *Demo lesson:* a toast positioned against the
  window is invisible in a preview whose frame is not the window; a demo of a toast must draw its
  own framed "window" and place the viewport in that frame's corner.

### 6.3 Loading

Decided in screen-inventory step 5; restated so the reviewer has one list.

- **UI-FBK-11** A page or panel that is loading shows a skeleton that mirrors the layout of the
  content it will hold (blocks where headings, rows, and cards go; the real heading, filter, and
  action stay). It appears only if loading takes more than about **300 ms**, so fast loads don't
  flash. Screen readers hear a polite "Loading <thing>…" and then the result; the skeleton
  itself is `aria-hidden`.
- **UI-FBK-12** The loading region has `aria-busy="true"`. The shimmer is off under
  `prefers-reduced-motion` (the global rule in §3.3 covers it; the skeleton keeps a flat fill).
  An error replaces the skeleton with `ErrorState` (UI-FBK-15). Loading does not move focus.
  Saving a form shows its pending state on the button (UI-FRM-8), never a skeleton.

---

## 7. Lists, tables, and boards

- **UI-TBL-1** A data table is a real `<table>` (or PrimeVue's DataTable, only if it meets every
  rule here, see §10; or the SVAR DataGrid where UI-SVR-2 says so, under the extra rules in
  §7.1) with an **accessible name** (`aria-labelledby` pointing at its visible heading, or
  `aria-label`; a `<caption>` also works and may be visually hidden), `<th scope>` cells, and no
  layout tables.
- **UI-TBL-2** A sortable column header contains a button; the `<th>` carries `aria-sort`.
  Sort, filter, and page state of an offset-paged table live in the URL through `useListQuery`
  (a cursor-paged feed: UI-TBL-9).
- **UI-TBL-3** After a sort, filter, or page change, focus stays on the control used (a choice in the filter
  bar's popover: on its chip, UI-TBL-10) and a
  polite live region announces the result count ("12 projects"). The requirement tree and the backlog also show it
  under the list, at its left, small and muted; the board, beside its filters (DL-494). An offset-paged table's pagination is a
  `nav aria-label="Pagination"` showing "Showing 1–50 of 132" with Previous and Next.
- **UI-TBL-4** **Row actions.** A row with several actions has one menu button named with the
  row's identity ("Actions for Jane Doe"). A row with one obvious action may use a **named icon
  button**: the remove X is 32×32, its accessible name is "Remove <name>", and it carries a hint
  ("Remove") on hover and focus (UI-FRM-17); the action still opens a confirm dialog. An icon
  control is never hover-only, never has a generic name, and never appears only on hover.
  A menu button's tooltip (`v-tip`, UI-FRM-17) is the short "Actions", its accessible name the
  longer one.
- **UI-TBL-5** Any drag has a single-pointer alternative in a menu ("Move to top", "Move
  up", "Move after…"; design-doc §6). No drag appears before Slice 2, so this is checked from
  then on.
- **UI-TBL-6** **Bulk selection.** A table that supports bulk actions has a checkbox column. The
  header checkbox is **tri-state** and named "Select all rows on this page": it selects **the
  current page only**, never "all results". Clicking a row does not toggle selection; only the
  checkbox does. A polite live region announces the count ("2 of 4 selected"). **Selection
  clears when the query state changes** (sort, filter, page), so an action never applies to
  rows the user can no longer see. The server decides what a bulk action may do (the allowed
  actions per row come from `allowed_actions`); the UI never infers it.
- **UI-TBL-7** A selected row is drawn per UI-TOK-9 (tint, leading bar, and, in a multi-select
  table, a checked box), with
  `aria-selected` where the table role supports it.
- **UI-TBL-8** **Selection toolbar.** The toolbar of bulk actions ("Export selected", …) sits
  inline above the table. **While rows are selected it becomes `position: sticky` just under the
  header**, so it follows the user down a long list, and only then. Requirements: its measured
  height (a `ResizeObserver`) feeds `--toolbar-clearance`, which `scroll-padding-top` in §3.3
  includes, so a focused row is never hidden behind it; it sits **outside** the table's
  horizontal scroll region and the card around it has no `overflow: hidden`, or sticky silently
  fails; and it **stops being sticky** when the window is short or narrow
  (`(max-height: 30rem), (max-width: 40rem)`). A bulk action with nothing selected stays visible
  and is `aria-disabled` with its reason as the status text ("No members selected") tied by
  `aria-describedby` (UI-TOK-10). The focus check in UI-SHL-3 covers the header plus the toolbar
  while rows are selected.
- **UI-TBL-9** **A cursor-paged feed** (an item's History, its revision list) shows its first
  page and, while there is a next cursor, a **"Show more"** button that appends the next page;
  focus moves to the first new entry (so the button's going after the last page never drops
  focus), and a polite live region announces how many were added ("20 more entries"). Its paging
  stays in the page, not the URL, and it shows no total, which a cursor feed doesn't have: UI-TBL-2's URL
  state and UI-TBL-3's pagination are for offset-paged tables (DL-273).
- **UI-TBL-10** **The filter bar** (`FilterBar`, DL-419) sits above its list, in this order: a
  search field with its visible label ("Search people"), applied once typing settles, where the
  list takes `q` (DL-441); **Add
  filter**, a menu of the list's declared filters not yet in use (absent when there are none); a
  chip per filter in use, whose button names its values ("Role: Admin, Member", "Assignee:
  None") and opens a popover of its values, with no operator: a filter is any of the values
  ticked (focus moves in, on the first value ticked or else the first; DL-442); where the value
  may be unset (a person, a reference), **None** comes first, set apart from the values by a
  divider, and ticking it unticks the others, as ticking a value unticks it (a filter may list
  None alone: the tree's Tasks, DL-443); a choice applies at once and closes
  the popover, focus going to the chip (DL-489): ticking or unticking, by a click, Enter or Space,
  and a sort, though not as the arrow keys move through the sorts; another value is added from the
  chip; past 10 values a **Find**
  field narrows the list to the chosen ones and the first 20 matches; a person filter lists Me and
  the people chosen, with **Add a person** (`PersonPicker`) for more; a date filter is a range,
  not values: its popover holds **From** and **To** date fields, each optional and inclusive, stays open as they
  change, and says the days are UTC, its chip naming the range ("Date: Dec 1 – Dec 7", "Date: from Dec 1";
  DL-446); and a 32×32 **Remove <filter> filter** button; **Clear**, only while a search or a filter is
  set, which leaves the toggle alone (DL-420); and the list's widening toggle ("Show
  deactivated") last, as a checkbox item (`menuitemcheckbox`) in a **List settings** menu (an icon
  button, `more`), not a chip (S4-C15), at the line's right end: after the page's own
  actions where it has them (the backlog). Add filter's groups each have a heading (**Filters**,
  **Sort by**, **Saved filters**; **Filters** only when another group follows), a divider before each after the
  first. On a project list, Add filter's menu ends with a **Saved
  filters** group after a separator: the list's saved filters (choosing one replaces the bar's
  setup), **Save current filters…** (a name dialog; disabled, with its reason, while nothing is
  set), and **Manage saved filters**, a link to Account settings (DL-450, S4-C15). A list with
  display sorts (the backlog) has a **Sort by** group before it, each item named "Sort by
  <field>" apart from the filter of the same name; the sort in use is a chip ("Sort: Priority,
  highest first") whose popover holds Sort by and Direction radios and whose remove button goes
  back to the manual order; Clear resets it, and a saved filter keeps it (S4-C15). Each of the
  backlog's column headers but the handle's is one sort button (UI-TBL-2): its name once and an
  icon always shown (both arrows, muted, unsorted; one arrow sorted), sorting one way, then the
  other, then back to the manual order, focus staying on it (S4-C15). Everything is in the URL
  (UI-TBL-2), and the count is announced (UI-TBL-3). Focus never drops when a control goes:
  Remove moves it to Add filter, Clear to the search field (Add filter without one), and closing a chip just added with
  no value, or whose last value was unticked, to Add filter; a chip being edited stays until its popover closes. A list narrowed to
  nothing shows UI-FBK-8's no-results state, its **Clear filters** the bar's Clear. While a
  chip's popover is open its values keep their order, so the focused checkbox never moves; a **Find** field announces its result in a polite live
  region outside the popover, only for text typed and never after the popover closes (DL-429).
- **UI-TBL-11** **A virtual-scrolled table** puts `aria-rowcount` on the table and
  `aria-rowindex` on each drawn row, the header row included (the header row 1), so a screen
  reader counts the whole list, not the drawn rows (DL-427).

### 7.1 SVAR widgets: Kanban, DataGrid, Gantt

PrimeVue has no board or Gantt, so these three come from SVAR Vue. A throwaway spike (a scratch
Vite app, not the repo) checked theming, keyboard, ARIA, and move/cancel behavior in a real
browser. What it found, in short: **the theme mapping works, but the widgets have real keyboard
and ARIA gaps, so every one of them is used through our own wrapper with our own non-drag
alternative.**

**Measured in the spike** (Chromium, light and dark):

| Check | Result |
|---|---|
| Colors outside our tokens (every element's text, background, border, outline) | **Mapped: 0** for all three widgets in both themes, at rest and with a card or cell focused, a row or task selected, a menu or editor open, and a popup showing. **Unmapped (SVAR's own Willow): 6 to 18** per widget |
| axe `color-contrast` | No violations, mapped, both themes |
| axe `target-size` | One failure: the Kanban card menu button is 22×22. Fixed by one rule in the mapping file |
| Server denies a move | Kanban `move-card` and Grid `move-item` cancel cleanly and the UI matches the data. **Gantt: the data is untouched but a dragged bar stays where it was dropped**; fixed by the revert in UI-SVR-5 |
| Non-drag moves through the store | `move-card`, `move-item` (up, down, before, after), `move-task`, and `update-task` all work and pass through the same intercept as a drag |
| Pointer drag | Kanban card and Gantt bar verified. Grid row drag was **not** exercised (the test could not start the drag; the same intercept path is verified through the store) |
| Willow's fonts | Loads web fonts from the network unless `<Willow :fonts="false">` |
| Gantt 2.8.0 | **Crashes on mount** (its UI package reads a store field its store package does not define). 2.7.4 is clean |

**Keyboard and ARIA, as found** (what we must work around, not what we hope for):

| Widget | Works | Gaps |
|---|---|---|
| Kanban | Each card is a Tab stop with a visible ring; Enter or Space selects a card (a `select-card` event) | No arrow-key navigation; no keyboard drag; **Enter and Space on anything inside a card, including its menu button, select the card instead**, so the built-in card menu cannot be opened from the keyboard; the menu popup has no `menu` or `menuitem` roles; a selected card shows no visible change and has no ARIA state; each card is `role="button"` with a focusable child (axe `nested-interactive`, serious) |
| DataGrid | One Tab stop, then arrows, Home, End, and F2 to edit; the editors (text, richselect) work; roles `grid`, `row`, `gridcell`, `columnheader` | Selected rows are a CSS class only (no `aria-selected`); **focus drops to `<body>` when an editor closes**; the text editor's input has no accessible name; the first row has `aria-rowindex="0"` (axe `aria-valid-attr-value`, critical); no keyboard row move |
| Gantt | The task table navigates and selects with arrows | Chart bars are `tabindex="-1"`, so the chart is pointer-only; the outer Tab stop had no focus ring (fixed by the mapping file); `aria-expanded` on `grid` rows (needs `treegrid`); `aria-label` on a `role="presentation"` grip; an empty column header; the same `aria-rowindex="0"` |

- **UI-SVR-1** **Scope and versions.** Kanban (`@svar-ui/vue-kanban`) and DataGrid
  (`@svar-ui/vue-grid`) are V1; Gantt (`@svar-ui/vue-gantt`) is V2. Only the MIT `@svar-ui/*`
  packages are used. The PRO packages (`@svar/*`, a separate license) are never added without a
  design change and an explicit licensing decision (UI-STY-5). Versions are pinned **exactly**
  (no `^`): kanban 2.6.0, grid 2.7.5, gantt 2.7.4; core comes with each widget at the version it
  pins (2.6.0 under kanban, 2.6.1 under grid), never added beside it. Any upgrade re-runs the checks in
  §9 first, because 2.8.0 of the Gantt is broken.
- **UI-SVR-2** **Which component for which list.** A list that is read, filtered, sorted,
  paged, and bulk-actioned uses a native `<table>` or PrimeVue's DataTable (UI-TBL-1 to 8). The
  SVAR DataGrid is for lists where **inline cell editing is the point** (DL-375). A list where
  manual row order is the point is PrimeVue's, through our own wrapper: the requirement tree is
  TreeTable (SVAR's free tree mode has no drag and no move of its own, DL-174), and the backlog
  DataTable with row reorder (DL-372). The tree still follows UI-SVR-5 (the server decides each move)
  and UI-SVR-6 (the move menu sits outside the widget). The task board is SVAR Kanban. The
  backlog is PrimeVue DataTable with row reorder and its virtual scroller, through our own
  wrapper, which follows UI-SVR-5 (the server decides each move) and UI-SVR-6 (the move menu
  outside the table), names the virtual scroller as the scroll region (UI-TBL-1), and keeps one
  tab stop in the rows (DL-372, after S3-C0i's spike). Its page fits the viewport under the
  header (the route's `fitsViewport`): the list fills what the header, tabs and filters leave, at
  least `min-h-80`, so only the list scrolls and its sticky header, whose column buttons take
  focus, never sits under the app's (S4-C15, the owner). A short ordered list with no virtual
  scroller (the Timeline's phases, the Workstreams page) is PrimeVue DataTable with `row-reorder`
  in the view itself, with the backlog's handle column (managers only) and the row's ⋯ menu as its
  single-pointer way; a drop sends the menu's request and leaves focus where it was (S4-C19). The choice for each Task and Requirements list is written in
  `screen-inventory.md` when that screen is specified, and **one list never ships with two
  implementations**. (The Oct 10 spike did not decide the per-list split; that is the owner's call
  per list.)
- **UI-SVR-3** **One mapping file, `src/app/theme/svar-theme.css`.** Rules: **Willow only,
  never WillowDark** (our tokens already switch with the theme); `<Willow :fonts="false">`
  (the default fetches web fonts from the network; our stack is system fonts, §3.2); the selector is
  `div.wx-willow-theme` (SVAR resolves its derived variables on that element, so overrides must
  sit on it and out-rank SVAR's own `.wx-willow-theme`). It maps **every color-valued `--wx-*`
  variable the widgets use**: the core set (about ten matter) **and each widget's own set**
  (Kanban's `--wx-kanban-*`, the grid's `--wx-table-*`, the Gantt's `--wx-gantt-*`). Mapping only
  the core set leaves Kanban's columns light in dark mode with invisible titles. It contains no
  hex. A color SVAR hard-codes instead of exposing as a variable (the Gantt baseline bar) is
  overridden by selector in the same file. It also carries the focus ring (our 2 px
  `--color-focus` on every focusable SVAR element; SVAR draws 1 px or nothing) and the 24 px
  minimum for the card menu button (UI-TOK-6), while a screen uses that menu (the board doesn't,
  UI-SVR-6). A wrapper imports its widget's own stylesheet
  (`@svar-ui/vue-kanban/all.css`, with Willow's base, which `style.css` leaves out) before this
  file, or the widget draws unstyled.
  `:fonts="false"` also leaves out Willow's icon font (from SVAR's CDN, which UI-STY-4 rules out),
  so every Willow icon draws blank: a wrapper draws its own or hides the control. The board hides
  the Kanban column's collapse toggle, an empty button without its icon, and gives the card a
  border for its edge, which SVAR draws only as a shadow, gone under forced colors (S3-C18). The reference file is `svar-theme.css`.
- **UI-SVR-4** **One wrapper per widget; nothing else imports `@svar-ui/*`.** The wrappers
  (`TaskBoard`, a DataGrid wrapper for any editable grid a screen specifies, later
  `ScheduleChart`) are the only place SVAR is used, and
  each one: gives the widget our accessible name and description (Kanban's default region name
  is the English "Kanban board"); passes props correctly (Kanban takes its card options as
  `card`, not `cardShape`); **returns focus to the cell** when an editor closes (the grid drops
  it to `<body>`); announces selection through the live region of UI-TBL-6 and draws a visible
  selected state itself (the widgets expose none); gives the grid editors accessible names;
  and supplies the non-drag alternative (UI-SVR-6).
- **UI-SVR-5** **The server decides every move and edit.** Wrap each mutating action
  (`move-card`, `update-task`, `move-task`; no DataGrid list orders rows, DL-375) with
  `api.intercept(action, handler)`.
  The handler returns `false` and asks the server, applying the confirmed result through
  `api.exec`, or returns `true` for an optimistic move and reverts on error. Calls the wrapper
  makes through `api.exec` re-enter the same handler, so the wrapper marks its own calls and the
  handler lets them through. A denied move must leave the screen equal to the data (UI-FBK-3 for
  the message). **Gantt needs one extra step:** after a denied bar drag, push the task's dates a
  day out and back through `api.exec` with `skipUndo: true`, which redraws the bar in its true
  place; this was verified in the spike and uses a public action, not an internal. Also note that
  **one Gantt drag fires `update-task` twice**, first for the parent summary row (recalculated
  from its children) and then for the task itself; the wrapper sends the server only the task's
  own change and treats the summary as derived.
- **UI-SVR-6** **The non-drag alternative is ours (UI-TBL-5, WCAG 2.5.7).** None of the three
  widgets has keyboard dragging, and Kanban's own card menu is unreachable by keyboard, so the
  alternative sits **outside** the widget and calls the store. Board: Enter or Space selects a
  card (`select-card`); the open task's **Change status** button (DL-489) changes its status (design-doc §6: the
  alternative to a cross-column drop), and the backlog's Move menu sets its place, the board's
  order within a column being the project's one order (DL-345; S4-C18, R18.6). From 80rem
  selecting a card opens it (DL-432); below, where the panel covers the board, **Open**, shown
  once a card is selected, opens it (DL-431). It sits on the filter bar's line, at its end
  (DL-433), and the board's columns share its width. SVAR's `readonly` also stops selecting, so the wrapper never sets it:
  for those who may not move tasks it refuses every move itself and stops a drag's `pointerdown`
  before SVAR sees it, and readers select and open cards as anyone does. An ordered list (the tree,
  the backlog, both PrimeVue, DL-375): our row-actions menu (UI-TBL-4) moves a row up, down, to
  the top or bottom, or after another, each through the server first; changing a requirement's
  parent stays the separate "Move to…" action of design-doc §6. Gantt: our edit dialog for dates and our
  "Move…" menu call `update-task` and `move-task`. SVAR's own card menu is not used for anything
  a keyboard user needs.
- **UI-SVR-7** **Known defects are listed, not hidden.** The defects in the table above that
  CSS cannot fix are kept in one file, `e2e/svar-known-issues.ts`, as the exact rule and
  element each axe run is allowed to ignore, each with a comment pointing to this section. A
  new violation still fails. The list only shrinks: when a wrapper fixes a defect or SVAR does,
  its line is deleted. Defects worth reporting upstream are reported.
- **UI-SVR-8** **Dates.** The Gantt and Grid use local-time `Date` objects, but the API uses
  date strings. The wrapper converts between them and never builds a date with `toISOString()`:
  in the spike a local midnight came out as `T04:00:00Z` and would shift the day.
- **UI-SVR-9** **A table always stands beside the chart.** The Gantt is pointer-only (its bars
  cannot be focused), so any screen that shows it also offers the same data as a table (task,
  start, end, duration, progress, depends on) behind a Chart / Table toggle, and every edit is
  possible from the table or our dialog without the chart (WCAG 2.1.1, 2.5.7).

### 7.2 Gantt plan (V2)

Not in V1. This is the plan so that V2 starts from decisions, not research.

1. **Entry checks**, run before any Gantt screen: re-check whether 2.8.x fixed the mount crash
   (otherwise stay on 2.7.4), then repeat the spike's theme audit, keyboard dump, and
   move/cancel checks against the real wrapper (§9).
2. **What it would draw** (from design-doc §6 and schema-doc): phases as summary rows, their
   tasks as children (`task.phase_id`, with `start_date` and `due_date`, both nullable, so an
   unscheduled task needs a place to show), milestones as diamonds, and dependencies (Slice 7).
   Phases and milestones already carry baseline dates (`baseline_start`/`baseline_end`,
   `baseline_date`), which is what a baseline bar needs; **tasks have no baseline**, so only
   phase and milestone rows can show one.
3. **Scope of the first screen:** tasks, dependencies, summary tasks, milestones, progress,
   and the table beside it (UI-SVR-9). Edits go through our dialog; pointer drag of a bar is a
   convenience on top, never the only way (UI-SVR-5, UI-SVR-6).
4. **Colors** (mapped in `svar-theme.css`, no new tokens; shown in the spike): task bar =
   accent with `--color-on-accent` text; summary = `--color-tone-neutral-fg` with
   `--color-tone-neutral-bg` text; milestone and marker = `--color-tone-info-edge`; baseline =
   `--color-tone-neutral-edge`; selection = `--color-selected`. Those pairs are already in
   `check_contrast.py`. **Critical-path highlighting** (mapped to `--color-danger`) was not
   rendered in the spike: the bar text keeps the task text color, so if it is used, the pair
   `--color-on-accent` on `--color-danger` must be checked and added (UI-TOK-3).
5. **Baselines** (the approved plan against the current dates) render in the MIT build, verified, **but** the Vue
   `baselines` prop is not honored in 2.7.4 (the store stayed `false`); turning it on needs
   `api.getStores().data.setState({ baselines: true })`, which is an internal API. **Decision
   before relying on it:** confirm against SVAR's own license and feature pages that baselines
   are meant to be in the MIT package, and decide whether an internal call is acceptable or
   whether baselines wait for the PRO decision (UI-SVR-1).
6. **Resource, critical-path, and other PRO features** are out of scope unless the PRO decision
   is made.
7. **Performance:** not tested (the spike used five tasks). Before V2 commits to a task count,
   test the wrapper at the largest project size we expect.

### 7.3 Rendered markdown and revision compare

Markdown is rendered in the browser (design-doc §3, "Markdown"; DL-140). Built in S2-C16, with
the revision compare in S2-C19a (DL-267).

- **UI-MD-1** **One renderer, `MarkdownView`:** `markdown-it` with raw HTML off, then DOMPurify
  on its output; never `v-html` on anything else. No remote images (image syntax renders as a
  link); links only `http`, `https`, and `mailto`, with `rel="noopener noreferrer"`, and in
  stored content an item's ID as a link to its page, opened in the app (design-doc §3, DL-144); headings
  shifted below the heading the content sits under (`level`, an `h1` by default): the content's
  highest heading becomes h(`level`+1) and deeper ones keep their distance from it, capped at
  `h6`, an author's own skips kept (DL-382), so a description never adds a second `h1` nor breaks
  the page's heading order (UI-SHL-8); `level` 0 (headings as written) only on a guide page, for the bundled guide, never for stored content (DL-310); code blocks in
  the monospace font, with no syntax highlighting. Headings get ids only in docs mode: the
  text's words joined by hyphens, `-2` on a repeat, so user content never sets an id (DL-311,
  DL-338). A task-list item's `[ ]` or `[x]` is a mark
  drawn in tokens and named "Not done" or "Done" (`role="img"`), not a disabled checkbox, whose
  look the tokens can't reach (DL-258). A table has one header row, its `th` cells
  `scope="col"` from the renderer (DL-366). A component test runs a corpus of known XSS
  payloads (the OWASP cheat sheet's) through it, and an end-to-end test (S2-C18, DL-245) proves a
  stored payload doesn't run; the Content-Security-Policy is the second layer (design-doc §4, DL-142).
  **Docs mode** (`docs`, the bundled guide only, from S3-C0g, DL-341; user content renders as
  above): heading ids; `> [!TIP]`, `> [!NOTE]`, `> [!WARNING]` as success, info, and danger tone
  boxes (DL-364) with an icon and a bold label (a `div`, not a quote); `++Key++` as `<kbd>`; links also to
  a path on our own origin (another guide page, opened in the app), never `//host`; and an image
  in `docs/user-guide/images/`, bundled through Vite, as itself, any other image a link; an
  image with a `-dark` sibling (`trash.webp`, `trash-dark.webp`) renders as both, and only the
  current theme's shows, the system's or the one chosen (DL-343). Each version is a link to it,
  opening in a new tab (its name ends "(opens in a new tab)", visually hidden), which the article's
  in-app link handling leaves to the browser, and loads lazily, so only the shown one is fetched
  (DL-363). A guide heading's id never matches one the shell or the docs views render, checked
  against a mounted app (`router.spec.ts`, DL-366). The build never inlines an asset
  (`assetsInlineLimit: 0`, DL-370), so a bundled image is never a `data:` URI. Bundled images are served from our own origin, so the CSP's `default-src 'self'` covers them without
  an `img-src`. The XSS corpus runs in docs mode too.
- **UI-MD-2** **The editor, `MarkdownEditor`,** is a labelled textarea with **Write** and
  **Preview** tabs (a tablist), previewing with `MarkdownView` (DL-141); every link in Preview
  opens in a new tab, named so for a screen reader, so a click never loses what was typed (owner,
  S3-C31 review). No WYSIWYG editor; a
  toolbar may come later if usability calls for it. Hints (such as a template's) sit beside the
  editor, never as comments in the text.
- **UI-MD-3** **Revision compare** (design-doc §6.1, DL-145): inline, never side by side (it
  can't reflow to 320 px); additions in `<ins>` (underlined) and removals in `<del>`
  (struck through), each with a visually hidden "Added:" or "Removed:", colored with the tone
  tokens, so meaning never rests on color (UI-FBK-5). Unchanged runs over three lines collapse
  behind a button ("Show 12 unchanged lines"); a title change is its own field; each side shows
  its change note and author. The From and To pickers keep the older revision as From.

---

## 8. Components to build with S1-C14 to C16b

Shared components live in `src/components/`; each has a spec that calls the axe helper (§9).

| Component | Notes |
|---|---|
| `AppShell`, `AuthLayout`, `SkipLink`, `PageHeader` | §4 |
| `Sidebar`, `ProjectSelector`, `OrgMenu`, `UserMenu` | Menu and popover from PrimeVue (UI-STY-3); the project selector is a disclosure popover of links |
| `Button` | Variants: primary, secondary (outline), danger, ghost. Pending state per UI-FRM-8, UI-TOK-10 |
| `IconButton`, `FieldHint` | `IconButton` requires an accessible-name prop; `--control-height-sm` minimum. `FieldHint` is UI-FRM-17 |
| `FormField` | Wires label, required asterisk, help, hint, and error ids and `aria-*` for every control inside it |
| `TextField`, `PasswordField`, `SelectField`, `CheckboxField`, `RadioGroup` | Built on `FormField`; `PasswordField` has the inside toggle (UI-FRM-10) |
| `DateField`, `NumberField` | Built on `FormField` over PrimeVue's `DatePicker` and `InputNumber` (DL-438): a date passed as the API's `YYYY-MM-DD` string, never through `toISOString()` (as UI-SVR-8), from S3-C23a |
| `PasswordRequirements` | The live requirements list under a new-password field (UI-FRM-10, DL-91), from S1-C14a |
| `PersonPicker` | The searchable people combobox (UI-FRM-12, DL-422), on the caller's server search; a failed search says so at the field (UI-FRM-7), from S3-C17 |
| `RequirementPicker` | `PersonPicker` over a form's own list of requirements, searched by key, number, or title (UI-FRM-12), from S4-C14a |
| `Alert` | Tone, icon, text, optional actions, optional dismiss (UI-FBK-13); `role="alert"` only per UI-FBK-2 |
| `Badge`, `Banner` | Driven by the mapping module (UI-FBK-5, UI-FBK-6); banners are not dismissible |
| `ModalDialog`, `ConfirmDialog` | Native `<dialog>`; UI-FRM-14. A confirmation is a `ModalDialog` whose Cancel is marked `data-autofocus`; `ConfirmDialog` is a promise-based one (S1-C16a) |
| `Toast` and `useToast` | §6.2 |
| `Skeleton` | §6.3 |
| `EmptyState`, `ErrorState`, `ForbiddenView`, `NotFoundView`, `NoAccessView` | §6.1, UI-FBK-8, UI-FBK-14, UI-FBK-15 |
| `DataTable`, `SelectionToolbar`, `Pagination` | §7 |
| `TaskBoard`, `TaskCard`, `MoveToMenu` | The SVAR Kanban wrapper, its card's content, and the non-drag "Move to…" menu of `RequirementsTree` and `TaskBacklog` (UI-SVR-4, UI-SVR-6); `TaskBoard` and any DataGrid wrapper are the only files that import `@svar-ui/*`, from S3-C18 |
| `StatusMenu` | A "Change status" menu, the current status listed and marked (DL-395), its check at the right end of that row only: a task's, a requirement's (DL-489), and `ProjectHomeView`'s |
| `ItemActionsMenu` | An item's one **Actions** menu (icon `menu`): Edit and ⋯'s actions, never the statuses (`StatusMenu`, DL-489), each group after a separator; the task's and the requirement's, in the panel and on the page (S4-C16, R16.8) |
| `RequirementsTree` | The PrimeVue TreeTable wrapper for the requirement tree, with `MoveToMenu` (DL-174; UI-SVR-5, UI-SVR-6); one Tab stop for the rows, and only the focused row's ID link after it (DL-266); **Expand requirement** and Move show once a row is selected (DL-466), Expand only with something under it (DL-494), and the count under the tree says how many rows show; Title takes 55% of the page, and beside the panel the spare width, "Open" and "Awaiting approval" going under the ID and the status (S5-C0i); filtered, a flat list whose rows carry their parent path under the title, set apart by a lead-in "Under" at `--text-xs`, muted, IDs in mono, under the row's title in medium weight (DL-442, DL-443) |
| `TaskBacklog` | The PrimeVue DataTable wrapper for the backlog, with row reorder, its virtual scroller, and `MoveToMenu` (DL-372; UI-SVR-2, UI-SVR-5, UI-SVR-6): the scroller a named scroll region, one Tab stop for the rows (the first drawn row once the focused one scrolls away), each row's place in the whole list (`aria-rowcount`, `aria-rowindex`), and the selection announced (from S3-C19) |
| `ScheduleChart`, `ScheduleTable` (V2) | SVAR Gantt wrapper and the table that always stands beside it (§7.2, UI-SVR-9) |

---

## 9. How the rules are checked

| Check | When | How |
|---|---|---|
| Token contrast | In `wl check` (a docs consistency test, TD-61) | `check_contrast.py` reads every `light-dark()` pair and checks it against §3.1's minimums in both themes (154 checks today); a new token pair is added to its list in the same change (UI-TOK-3) |
| axe in component tests | Every view and shared component spec | `vitest-axe` through one shared `expectNoA11yViolations()`. Use the tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`. axe-core's only WCAG 2.2 rule, `target-size` (tag `wcag22aa`), is **disabled by default** and must be opted into, so the shared setup proves it is running with a deliberately undersized-target fixture that must fail. axe does not automate Focus Not Obscured (2.4.11), which is why `expectFocusNotObscured()` below exists. jsdom has no layout, so contrast and target size are not really checked here: axe reports contrast as "incomplete" there, so treat `incomplete` as unchecked, not as a pass |
| axe in end-to-end tests | Every screen each flow visits, **once in light and once in dark** (`colorScheme` emulation) | `@axe-core/playwright` with the same tags. This is where contrast and target size are actually checked |
| Focus not obscured | A sticky-header fixture (S1-C14), then the shell pages (from S1-C14a), a page with a toast showing, and a table with rows selected | End-to-end helper `expectFocusNotObscured()`: press Tab through the page; after each press, `document.elementFromPoint` at the centre of the focused element's box must return that element or a descendant. With a sticky selection toolbar showing, scroll so a row sits at the top edge and Tab to it; it must not be under the toolbar. Proven able to fail on a test fixture with a sticky header (S1-C14, DL-89) |
| Toast timing and flip | One end-to-end test with a fake clock | The toast disappears after 8 s, pauses while hovered or focused, and flips to the left when it would cover the focused element |
| Reduced motion | One end-to-end test | Emulate `reducedMotion: "reduce"`; the skeleton's computed animation duration is effectively zero |
| SVAR theme audit | Each wrapped widget's end-to-end spec, in light and dark, at rest and with a focus, selection, open menu or editor, and popup showing; and after any SVAR upgrade (UI-SVR-1) | A helper walks every element's computed text, background, border, and outline color (the spike's check) and **fails on any color that is not one of our tokens**. Prove it can fail by disabling `svar-theme.css` in a throwaway run: the spike found 6 to 18 off-token colors per widget unmapped and 0 mapped |
| SVAR keyboard and move/cancel | Each wrapper's end-to-end spec; for `RequirementsTree` and `TaskBacklog`, their component specs (DL-243), and the backlog's scroll to a row not drawn in `e2e/backlog.spec.ts` (S3-C20) | Tab through the widget, use the arrow keys, F2, and Enter, check focus after an editor closes, and drive a move through the non-drag alternative with the server mocked to **allow** and to **deny**: after a denial the screen must equal the data (UI-SVR-5, UI-SVR-6) |
| Manual keyboard and screen-reader pass | Slice verification (S1-C17) | Appendix A |
| `ui-reviewer` agent | Every checkpoint whose diff touches `frontend/src/` or `frontend/e2e/` | Reads the diff against this guide and reports by rule ID |

---

## 10. Open items

1. **Exact brand colors:** replace the logo-sampled navy and ice blue (§3.1) with the website's
   hex values, and re-run `check_contrast.py`. The derived tokens (hover, selected, link hover)
   may need a nudge if the accent moves.
2. **PrimeVue checks not yet done:** (a) and (c) are done: our `Button` wrapper carries
   `aria-disabled` (UI-TOK-10), and the project selector is a disclosure popover on PrimeVue's
   Popover (S1-C14a). Still open: (b) the preset's placeholder mapping and the per-severity
   Button focus rings render as specified; (d) whether PrimeVue's DataTable meets
   UI-TBL-1 to 8 or the table stays native; (e) whether PrimeVue's Toast could replace ours; (f)
   that a password manager's icon doesn't collide with the in-field toggle on the real sign-in
   page; (g) that no PrimeIcons font is pulled in (UI-STY-4).
3. **Contrast test:** done in S2-C22 (TD-61): a docs consistency test runs `check_contrast.py`
   against the app's `tokens.css` in `wl check`, so UI-TOK-3 is enforced, not just checked once
   (one list of pairs, the script's, rather than a Vitest copy of it).
4. **Text darkness:** body text is a very dark `#0a1018` (light) and near-white `#f6f9fc` (dark),
   chosen to widen the gap to placeholders. If it looks too heavy across the full app once
   pages are populated, adjust `--color-text`.
5. **SVAR items.** (a) The per-list split between DataTable and DataGrid (UI-SVR-2): the
   backlog's is PrimeVue DataTable (DL-372); any other Task or Requirements list's as its
   screen is specified. (b) Wrapper work found by the spike and not
   yet built or tested: a visible and announced selected state for the board, focus return after
   a grid editor closes, names for the grid editors, and the `aria-rowindex="0"` and `treegrid`
   defects (patch in the wrapper or report upstream, UI-SVR-7). (c) Grid row drag with a
   pointer, exercised in S3-C0i (`docs/spikes/S3-C0i-backlog/results.md`). **Closed by DL-375**:
   no DataGrid list orders rows, so no wrapper builds row drag. (d) The Gantt baseline decision and the Gantt performance test
   (§7.2). (e) Whether to report the Gantt 2.8.0 mount crash upstream, and re-check it at V2.
   (f) The Kanban card shows no visible change when selected, so the wrapper needs its own
   selected style (UI-TOK-9). (g) **Tree rows:** the spike used a flat grid. Whether the
   DataGrid's parent and child (tree) mode is in the MIT package, and how it behaves with the
   keyboard, was not tested. **Closed by the S2-C0b spike** (DL-174): the tree mode is in the MIT
   package but turns off row drag and its own move, so the requirement tree is PrimeVue's
   TreeTable (`docs/spikes/S2-C0b-tree/results.md`).
6. **My work styling** (UI-SHL-5): revisit once pages are populated; a default the owner
   accepted for now. (The admin entry points, UI-SHL-10: the org menu for an org's pages, the user menu for the
   workspace's, and the section nav in the sidebar; DL-137.)
7. **Theme override** (UI-TOK-2): done in S1-C14a, in the user menu (DL-85); moved to account
   settings in S2-C0g (DL-137, DL-164).
8. **Enum mappings:** the requirement, approval, task, and phase statuses, priority, and severity
   are decided (UI-FBK-5, DL-148; the task's three at S3-C18; the phase's at S3-C27, DL-445); tone
   and icon for test statuses are decided as each first appears.
9. **Custom error page:** a more distinctive 404/403 design is planned (UI-FBK-14); content
   only.
10. **Reconcile with S0-C7:** done in S1-C14 and S1-C14a (DL-84).

---

## Appendix A — Manual keyboard and screen-reader pass

**The owner's sheet** (from Slice 3, DL-320): one setup command creates every state the pass
needs (`wl manual-pass`, developer guide, "Demo data"); the checks below are stated once, for the whole pass; each
screen's own checks are concrete actions with what should happen ("On My work, press Tab from
the header: focus goes to the first project's star, then its name"); and it's in plain
language, with no checkpoint IDs or rule numbers.

For each new screen at slice verification, in light and dark:

1. Tab through everything from the top: the order matches the visual order, nothing is skipped
   or trapped, and the focus ring is visible and never hidden by the header, a sticky selection
   toolbar, or a toast.
2. Every control works with the keyboard alone: Enter and Space on buttons, Esc closes dialogs,
   menus, popovers, and hints, arrow keys work inside menus and comboboxes.
3. Open and close each dialog: focus lands inside (Cancel for a confirmation, the first field
   for a form), the page behind is inert, and focus returns to the opener, or to the next row
   or the `h1` if the opener is gone.
4. Submit each form empty and with a server error: focus lands on the first invalid field, the
   screen reader reads "N fields need attention", and each field's error is read with its
   label. Trigger a form-level failure: the alert takes focus and its dismiss button works.
5. Navigate between pages: the title changes and focus lands on the `h1`, which is announced.
   Open a missing address and a project you can't see: they look and read the same.
6. Trigger a toast and a live availability check: each is announced once, politely, and the toast
   never covers the focused control.
7. Select rows in a table, scroll, and Tab: the selection count is announced, the toolbar stays
   in view, and no focused row hides behind it.
8. Zoom the browser to 200% and to 400% at 1280 px wide (about 320 px of content): no loss of
   content, no horizontal page scroll except inside a table's own region.
9. Apply a text-spacing override (line height 1.5, letter spacing 0.12 em, word spacing 0.16
   em, paragraph spacing 2 em): no clipped or overlapping text.
10. Turn on the operating system's forced-colors (high contrast) mode: focus rings, badge
    borders, selected-row bars, and form boundaries remain visible.
11. Screen reader (NVDA with Firefox or Chrome on Windows, or VoiceOver with Safari on macOS):
    headings, landmarks, button and link names, and badge text read sensibly out of context.
12. On a screen with a board or an editable grid (UI-SVR-4 to 6): move a card, a row, or a task
    **without a pointer**, using only the "Move to…" menu; the result is announced and focus
    stays on the moved item. Deny the move on the server: the item returns to where it was and
    the reason is shown. Open and close a grid editor: focus returns to the cell. Check the
    focus ring is the same 2 px ring as everywhere else.
