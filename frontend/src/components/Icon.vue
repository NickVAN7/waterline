<script lang="ts">
// Inline SVG icons (UI-STY-4): decorative unless given a label, in which case the icon is named.
export type IconName =
  | 'alert'
  | 'info'
  | 'warning'
  | 'check'
  | 'circle'
  | 'eye'
  | 'eye-off'
  | 'x'
  | 'spinner'
  | 'chevron-down'
  | 'menu'
  | 'home'
  | 'more'
  | 'sign-out'
  | 'pause'
  | 'star'
  | 'external'
  | 'link'
  | 'panel'
  | 'building'
  | 'chevron-right'
  | 'search'
  | 'square'
  | 'square-check'
  | 'arrow-up'
  | 'arrow-down'
  | 'arrows-up-down'
  | 'grip-vertical'
  | 'minus'

// Exported for MarkdownView's callouts, which draw an icon inside rendered HTML (DL-341).
export const PATHS: Record<IconName, string[]> = {
  alert: ['M12 8v5', 'M12 16.5v.01', 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0'],
  info: ['M12 11v5', 'M12 7.5v.01', 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0'],
  warning: [
    'M12 9v4',
    'M12 16.5v.01',
    'M10.3 3.9 2.2 18a2 2 0 0 0 1.7 3h16.2a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  ],
  check: ['M8 12.5l2.5 2.5 5.5-5.5', 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0'],
  circle: ['M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0'],
  eye: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z', 'M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0'],
  'eye-off': [
    'M3 3l18 18',
    'M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1',
    'M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 5.4-1.6',
    'M9.9 9.9a3 3 0 0 0 4.2 4.2',
  ],
  x: ['M6 6l12 12', 'M18 6 6 18'],
  pause: ['M9 6v12', 'M15 6v12'],
  star: ['M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z'],
  spinner: ['M12 3a9 9 0 1 0 9 9'],
  'chevron-down': ['M6 9l6 6 6-6'],
  menu: ['M4 6h16', 'M4 12h16', 'M4 18h16'],
  home: ['M4 11l8-7 8 7', 'M6 9.5V20h12V9.5'],
  more: ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'],
  external: ['M14 4h6v6', 'M20 4l-9 9', 'M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5'],
  link: [
    'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1',
    'M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1',
  ],
  panel: ['M4 5h16v14H4z', 'M14 5v14'],
  building: ['M4 20h16', 'M6 20V4h9v16', 'M15 9h3v11', 'M9 8h3', 'M9 12h3', 'M9 16h3'],
  'chevron-right': ['M9 6l6 6-6 6'],
  search: ['M4 10a6 6 0 1 0 12 0a6 6 0 1 0 -12 0', 'M20 20l-5.6-5.6'],
  // A menu's checkbox item, unticked and ticked (`ListSettingsMenu`).
  square: ['M5 5h14v14H5z'],
  'square-check': ['M5 5h14v14H5z', 'M8.5 12.5l2.5 2.5 4.5-5'],
  // A sortable column's header: unsorted, ascending, descending (`SortHeader`).
  'arrow-up': ['M12 19V5', 'M6 11l6-6 6 6'],
  minus: ['M5 12h14'],
  'arrow-down': ['M12 5v14', 'M6 13l6 6 6-6'],
  'grip-vertical': ['M9 5h.01', 'M9 12h.01', 'M9 19h.01', 'M15 5h.01', 'M15 12h.01', 'M15 19h.01'],
  'arrows-up-down': ['M8 4v16', 'M4 8l4-4 4 4', 'M16 20V4', 'M12 16l4 4 4-4'],
  'sign-out': [
    'M14 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-2',
    'M9 12h12',
    'M18 9l3 3-3 3',
  ],
}
</script>

<script setup lang="ts">
import { computed } from 'vue'

// `filled`: drawn solid, for a control's on state (a starred project, DL-305).
const props = defineProps<{ name: IconName; label?: string; filled?: boolean }>()

const paths = computed(() => PATHS[props.name])
</script>

<template>
  <svg
    viewBox="0 0 24 24"
    width="1.25em"
    height="1.25em"
    :fill="filled ? 'currentColor' : 'none'"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    class="shrink-0"
    :aria-hidden="label ? undefined : 'true'"
    :role="label ? 'img' : undefined"
    :aria-label="label"
    focusable="false"
  >
    <path v-for="d in paths" :key="d" :d="d" />
  </svg>
</template>
