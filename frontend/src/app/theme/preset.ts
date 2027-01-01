/**
 * The PrimeVue theme (docs/ui-design-guide.md §3.5): Aura, with every color role it uses pointed
 * at our tokens (`src/app/styles/tokens.css`). The tokens switch themselves with `light-dark()`,
 * so one mapping serves both themes. This is the only place PrimeVue's colors are set
 * (UI-TOK-12); a component adopted later gets its own mapping here first (UI-STY-6).
 */
import { definePreset } from '@primeuix/themes'
import Aura from '@primeuix/themes/aura'

const token = (name: string) => `var(--color-${name})`

// PrimeVue wants an 11-step primary scale; ours is the accent mixed toward the page.
const towardPage = (accentPercent: number) =>
  `color-mix(in srgb, ${token('accent')} ${accentPercent}%, ${token('bg')})`

const focusRing = {
  width: 'var(--focus-ring-width)',
  style: 'solid',
  color: token('focus'),
  offset: 'var(--focus-ring-offset)',
  shadow: 'none',
}

const textColors = { color: token('text'), focusColor: token('text') }
const mutedIcon = { color: token('text-muted'), focusColor: token('text-muted') }
const overlay = {
  background: token('surface-raised'),
  borderColor: token('border-subtle'),
  color: token('text'),
  shadow: 'var(--shadow-popover)',
}

function buttonSeverity(fill: string, hover: string, on: string) {
  return {
    background: token(fill),
    hoverBackground: token(hover),
    activeBackground: token(hover),
    borderColor: token(fill),
    hoverBorderColor: token(hover),
    activeBorderColor: token(hover),
    color: token(on),
    hoverColor: token(on),
    activeColor: token(on),
    focusRing: { color: token('focus'), shadow: 'none' },
  }
}

export const overrides = {
  semantic: {
    primary: {
      50: towardPage(6),
      100: towardPage(12),
      200: towardPage(24),
      300: towardPage(40),
      400: towardPage(70),
      500: token('accent'),
      600: token('accent-hover'),
      700: token('accent-hover'),
      800: token('accent-hover'),
      900: token('accent-hover'),
      950: token('accent-hover'),
      color: token('accent'),
      contrastColor: token('on-accent'),
      hoverColor: token('accent-hover'),
      activeColor: token('accent-hover'),
    },
    focusRing,
    formField: {
      // Aura's is 14px, beside our own fields' 16 (TD-171); the padding keeps them as high as ours,
      // and starts their text where ours does.
      fontSize: 'var(--text-base)',
      paddingX: 'calc(3 * var(--spacing))',
      paddingY: 'calc(1.25 * var(--spacing))',
      focusRing,
      background: token('bg'),
      disabledBackground: token('disabled-bg'),
      filledBackground: token('surface'),
      filledHoverBackground: token('surface'),
      filledFocusBackground: token('surface'),
      borderColor: token('border'),
      hoverBorderColor: token('border'),
      focusBorderColor: token('focus'),
      invalidBorderColor: token('tone-danger-edge'),
      color: token('text'),
      disabledColor: token('disabled-text'),
      placeholderColor: token('placeholder'),
      invalidPlaceholderColor: token('placeholder'),
      floatLabelColor: token('text-muted'),
      floatLabelFocusColor: token('text-muted'),
      floatLabelActiveColor: token('text-muted'),
      floatLabelInvalidColor: token('tone-danger-fg'),
      iconColor: token('text-muted'),
    },
    text: {
      color: token('text'),
      hoverColor: token('text'),
      mutedColor: token('text-muted'),
      hoverMutedColor: token('text-muted'),
    },
    content: {
      background: token('surface-raised'),
      hoverBackground: token('hover'),
      borderColor: token('border-subtle'),
      color: token('text'),
      hoverColor: token('text'),
    },
    overlay: {
      select: overlay,
      popover: overlay,
      navigation: overlay,
      modal: { ...overlay, shadow: 'var(--shadow-dialog)' },
    },
    list: {
      option: {
        ...textColors,
        fontSize: 'var(--text-base)',
        focusBackground: token('hover'),
        selectedBackground: token('selected'),
        selectedFocusBackground: token('selected'),
        selectedColor: token('text'),
        selectedFocusColor: token('text'),
        icon: mutedIcon,
      },
      optionGroup: { color: token('text-muted') },
    },
    navigation: {
      item: {
        ...textColors,
        focusBackground: token('hover'),
        activeBackground: token('selected'),
        activeColor: token('text'),
        icon: { ...mutedIcon, activeColor: token('text-muted') },
      },
      submenuLabel: { color: token('text-muted') },
      submenuIcon: { ...mutedIcon, activeColor: token('text-muted') },
    },
    highlight: {
      background: token('selected'),
      focusBackground: token('selected'),
      color: token('text'),
      focusColor: token('text'),
    },
  },
  // AutoComplete (the member picker, S1-C16b) takes its field, overlay, and option colors from the
  // semantic `formField`, `overlay.select`, and `list.option` above. Its `dropdown` and `chip`
  // tokens are still Aura's: map them here before using `dropdown` or `multiple` (UI-STY-6).
  components: {
    // The requirement tree (S2-C15): Aura's border is `{surface.800}` in dark, off our tokens.
    // Tabs and the tree sit on the page or the side pane, never above it: Aura fills them with
    // `content.background` (`surface-raised`, which only floating layers use, as the popup menu
    // still does), so they'd read as raised cards in dark and as white blocks on the pane in
    // light. They take the surface they sit on (S3-C0n trial). Neither scrolls under a sticky
    // part, so nothing shows through.
    treetable: {
      root: { borderColor: token('border-subtle') },
      header: { background: 'transparent' },
      headerCell: { background: 'transparent' },
      row: { background: 'transparent' },
      footer: { background: 'transparent' },
      footerCell: { background: 'transparent' },
    },
    // The backlog (S3-C19): Aura's `{surface.800}` border off our tokens in dark (S3-C0i's theme
    // audit), its `{primary.100}` line around the selected row in light (S3-C19's), and the
    // page's surface, where it sits. Unlike the tree, its header is sticky over the rows it
    // scrolls, so the header is filled, not transparent.
    datatable: {
      root: { borderColor: token('border-subtle') },
      bodyCell: { selectedBorderColor: token('border-subtle') },
      headerCell: { background: token('bg') },
      row: { background: 'transparent' },
    },
    // MarkdownEditor's Write and Preview (S2-C16): Aura marks the selected tab with accent text
    // and a 1 px bar; 3 px makes the bar a cue of its own (base.css keeps it in forced colors).
    // The tab's focus ring stays inset, as the menu item's does: the tab list clips overflow.
    tabs: {
      tablist: { background: 'transparent' },
      tabpanel: { background: 'transparent' },
      activeBar: { height: '3px' },
    },
    // The breadcrumb trail (S3-C0e, DL-327): flush with the h1 below it, on the page's own
    // background; its crumbs' colors are `Breadcrumbs`' (muted links, the current one in text).
    breadcrumb: { root: { padding: '0', background: 'transparent' } },
    // The date fields (S3-C23a, DL-438): Aura's today mark and icon button are its surface
    // scale, its selected day the primary pair; ours are the hover fill, the outlined button's
    // look, and the accent pair (the e2e's theme check on the open calendar).
    datepicker: {
      today: { background: token('hover'), color: token('text') },
      date: { selectedBackground: token('accent'), selectedColor: token('on-accent') },
      dropdown: {
        background: 'transparent',
        hoverBackground: token('hover'),
        activeBackground: token('hover'),
        borderColor: token('border'),
        hoverBorderColor: token('border'),
        activeBorderColor: token('border'),
        color: token('text'),
        hoverColor: token('text'),
        activeColor: token('text'),
        focusRing: { color: token('focus'), shadow: 'none' },
      },
    },
    button: {
      root: {
        primary: buttonSeverity('accent', 'accent-hover', 'on-accent'),
        danger: buttonSeverity('danger', 'danger-hover', 'on-danger'),
        // Secondary is the outlined button: no fill until hovered (UI-TOK-8).
        secondary: {
          background: 'transparent',
          hoverBackground: token('hover'),
          activeBackground: token('hover'),
          borderColor: token('border'),
          hoverBorderColor: token('border'),
          activeBorderColor: token('border'),
          color: token('text'),
          hoverColor: token('text'),
          activeColor: token('text'),
          focusRing: { color: token('focus'), shadow: 'none' },
        },
      },
      // PrimeVue's own icon buttons inside its widgets (the calendar's month arrows, S3-C23a):
      // our ghost button's look, not Aura's surface grey. `Button` doesn't use PrimeVue's.
      text: {
        secondary: {
          color: token('text'),
          hoverBackground: token('hover'),
          activeBackground: token('hover'),
        },
      },
    },
  },
}

export const preset = definePreset(Aura, overrides)

/** PrimeVue's theme options: our preset, our dark selector, and the CSS layer order. */
export const theme = {
  preset,
  options: {
    darkModeSelector: '[data-theme="dark"]',
    cssLayer: { name: 'primevue', order: 'theme, base, primevue, components, utilities' },
  },
}
