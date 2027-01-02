# S5-C0e — Our own focus tooltip

Read `common.md` first.

- **Prerequisites:** S5-C0b (the merged menu changes once)
- **Built by:** orchestrator (shared code)
- **Owner's look:** after this row (G1's review point): the tooltip on the panel's buttons, wide and
  narrow
- **Tech debt:** resolves TD-156

## What exists

Four components use PrimeVue's `v-tooltip.focus` beside a native `title` for hover: `ItemPanel`
(Open full page, Copy link, Close), `ItemActionsMenu`, and `MoreActionsMenu`. PrimeVue appends the
tooltip to `body`, so below 80rem it sits behind the panel's modal dialog; and its Esc also reaches
the panel, which closes.

## Requirements

- **R0e.1** An icon button's name shows in one tooltip of ours, on keyboard focus and on hover, above
  a modal dialog.
- **R0e.2** While it shows, Esc hides it and does nothing else; the next Esc closes the panel. It stays
  while the pointer is on it, and until the pointer or focus leaves (WCAG 1.4.13).
- **R0e.3** No PrimeVue tooltip and no `title` is left on those buttons.

## Tasks

### T0e.1 (O) (WTL-143) The `v-tip` directive
- **Files:** new `frontend/src/app/tip.ts` with its spec; `components/ItemPanel.vue`,
  `ItemActionsMenu.vue`, `MoreActionsMenu.vue`; `app/styles/base.css` (its look);
  `app/theme/preset.ts` (its `tooltip` block goes); their specs; `frontend/e2e/task-detail.spec.ts`.
- **Change:** a directive, imported where it's used as PrimeVue's was. One element for the whole
  page, made on first use: `<div role="tooltip" popover="manual">`, shown with `showPopover()`,
  which puts it in the browser's top layer, without any `z-index`. Before each show it is appended
  to the button's closest open `dialog`, else to `document.body`: outside an open modal dialog even
  the top layer is inert, so the pointer couldn't rest on it. `app/tip.ts` exports `vTip`; its value
  is the text. With no text it does nothing; text that changes while it shows is updated, and
  cleared, hides it.
  - **Shows** on `focus` at once when the button matches `:focus-visible` (not after a mouse press),
    and on `pointerenter` after 300 ms (not for touch).
  - **Hides** on `blur`, on a click (but on an `aria-disabled` button a click or a tap shows it: C0f's blocked
    Save), when the button is unmounted, and 100 ms after the pointer has
    left both the button and the tooltip. Showing it cancels a hide that is waiting (a tap's
    `pointerleave` comes before its click), and a `pointerdown` anywhere else hides it (a tapped button
    may not take focus, so no `blur` would).
  - **Esc** while it shows, wherever focus is (a capturing `keydown` listener on `document`, there
    only while it shows): hides it, with `preventDefault()` and `stopPropagation()`, so neither the
    dialog's `cancel` nor the split pane's `keydown` acts.
  - **Place:** centered under the button, 4 px below; above it when there's no room below; kept inside
    the window's sides. Set from `getBoundingClientRect()` when it shows; it hides on scroll.
  - Shown and hidden by its `hidden` attribute too, so it works without `showPopover` (the component
    tests' DOM): hidden, the element stays in the page with `hidden` set.
- **Visible text:** each button's tooltip is what its `v-tooltip` says today: "Open full page", "Copy
  link", "Close", "Actions", "More actions".
- **Look:** as the preset's: background `--color-text`, text `--color-bg`, `--text-xs`, `rounded-sm`,
  padding `--spacing` × 1 by × 2, no border, no arrow. The pair is the page's own text pair inverted,
  which `check_contrast.py` already has.
- **Accessibility:** the button keeps its `aria-label`. No `aria-describedby`: the words are the name,
  and would be read twice. In a row menu ("Actions for Jane Doe") the label stays the longer one.
- **Rules:** UI-TOK-5 (the focus ring isn't covered), UI-STY-6, WCAG 1.4.13.
- **Tests:**
  - `tip.spec.ts`: "shows the name on focus", "shows it on hover after a moment", "not for a touch",
    "hides on blur", "Esc hides it and nothing else hears it" (the event is default-prevented and
    doesn't reach a parent's listener; a second Esc does), "stays while the pointer is on it", "goes
    with its button", "nothing without a text", "a tap on a blocked button shows it, and
    it stays until a tap elsewhere", "Esc hides one shown by
    hover".
  - The three components' tooltip cases change to it; their `title` assertions go.
  - `e2e/task-detail.spec.ts` › "an icon button's name shows on focus in the narrow panel, and Esc
    hides only it": at 1000 px wide, focus Copy link, the tooltip is visible and on top
    (`document.elementFromPoint` at its center is it), Esc hides it with the panel still open, Esc
    again closes the panel. The existing wide check stays. Proves R0e.1, R0e.2, R0e.3.
- **Leaves alone:** every other native `title` in the app.

## Docs

UI guide: the panel header's rule (UI-SHL-11) says `v-tip`, not `title` and `v-tooltip.focus`; a line
under UI-TBL-4 for the row menus. Tech debt: TD-156 to Resolved.

## Done when

`grep -rn "primevue/tooltip" frontend/src` finds nothing.
