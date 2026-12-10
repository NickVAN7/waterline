# Manual keyboard and screen-reader pass: Slice 3 (S3-C33)

The owner's pass on Slice 3's new and reshaped screens. The automated checks (axe in component
and end-to-end tests, in both themes) find only part of the problems; this pass is the check for
the rest.

**How to record it:** tick each line that holds. For a problem, write it under "Problems found":
the screen, the step, and what happened. Each one is fixed before the slice closes, or logged as
tech debt with your agreement.

- **Who:**
- **Screen reader and browser:**
- **Date:**
- **Result:**

## Set up

One command builds everything below, on an empty database. It replaces what's in your dev
database:

```sh
uv run wl down -v
uv run wl up
uv run wl seed --manual-pass
```

Every password is `harbor-demo`; each email is `<name>@harbor.example`. Who to sign in as:

- `lena`: Customer Portal's lead and an admin there (most screens)
- `finn`: a Customer Portal member (tasks assigned to him, a saved filter)
- `ella`: a Customer Portal admin with an approval and a task review waiting
- `olivia`: owns Acme Manufacturing, which has eleven projects
- `hana`: a deactivated viewer (shows as Deactivated in lists)

Customer Portal has 60 tasks, three phases (Build is the active one), three workstreams (one
archived), and nested requirements with approvals and Trash items.

## Do these on every screen below, in light and in dark

1. **Tab through the page from the top.** Focus moves in the order things appear, skips nothing,
   never gets stuck, and the focus ring is always visible, never hidden under the header or a
   sticky bar.
2. **Use every control with the keyboard alone.** Enter and Space press buttons; Esc closes a
   dialog, menu, popover, or list; the arrow keys move inside menus and lists.
3. **Open and close each dialog.** Focus lands inside it, the page behind can't be reached, and
   closing it puts focus back on what opened it (or somewhere sensible if that's gone).
4. **Submit a form empty.** Focus goes to the first field with a problem, and the screen reader
   reads the problem with the field's name.
5. **Zoom the browser to 200% and then 400%** (at a 1280-pixel-wide window). Nothing is cut off,
   and the page doesn't scroll sideways (a table may scroll inside its own box).
6. **Turn on high-contrast mode** (Windows: Settings, Accessibility, Contrast themes). Focus
   rings, badge outlines, the selected row's bar, and field borders stay visible.
7. **With the screen reader on,** the headings, buttons, and links make sense when read on their
   own, and badges read their words, not just a color.

## Screen by screen

### The frame (as `olivia`)

- [ ] Open the project selector with the keyboard (focus it, press Enter). Acme's eleven projects
  show a **Filter** button: press it, focus goes into the filter field; type "ser", the list
  narrows; Esc closes it and focus goes back to the selector.
- [ ] Do the same with the organization menu in the header.
- [ ] On a requirement's page, Tab to a link in the trail above the title (a middle one, or the
  **…** when the window is narrow), then zoom in or out until the trail folds or unfolds. Focus
  should stay on something you can see, not vanish.

### Project home (as `lena`, Customer Portal's Home)

- [ ] The current phase shows Build. Tab through the Get started checklist and its Hide button.
- [ ] The page reads sensibly with the screen reader: the numbers say what they count.

### Requirements, with filters and the side panel (as `lena`)

- [ ] Add a filter (Status: Draft) with the keyboard. The tree becomes a flat list; each match
  reads its parents ("Under …"). Clear the filters: the tree comes back, and the match you'd
  selected is still selected.
- [ ] Open Sign-in in the side panel. The details read **Overview**, then **People**; the screen
  reader announces each group's heading.
- [ ] With the window 1280 pixels or wider, open **⋯ More actions** → **Change restriction…** in
  the panel. Then make the window narrower than 1280 (or zoom in) while the dialog is open. The
  dialog should still block the page behind, and Esc should close only the dialog.
- [ ] Save a filter: **Saved filters** → **Save current filters…**, name it, save. Choose it again
  from the same menu: the filters come back.

### Tasks: the backlog (as `lena`)

- [ ] Tab into the list and move with the arrow keys. Press **End**: does focus reach the last of
  the 60 tasks, or stop part way? Press **Home** to go back. (If it stops part way, say whether
  that's acceptable: moving a task uses the Move menu, not these keys.)
- [ ] Select a task and use **Move** to move it down one, then to the bottom. The move is
  announced and focus stays on the task.
- [ ] In high-contrast mode, drag a task by its handle: is the line showing where it will drop
  still visible?
- [ ] Open a task (its ID): it opens in the side panel. Close it with Esc: focus goes back to its
  row.

### Tasks: the board (as `lena`)

- [ ] Select a card with the keyboard, then use **Change status** to move it to another column:
  the change is announced and focus stays on the card.
- [ ] Sign in as `finn` and try to move someone else's task to Done: it's refused, with a
  message, and the card stays where it was.

### A task (as `finn`, Sign-in form)

- [ ] Open its full page. Edit it: each field is in the same group as its value was. Cancel with
  changes made: you're asked before they're dropped.
- [ ] In the checklist, tick off **Error states** with Space, add a subtask, and rename one from
  its **⋯** menu. Each change is announced.

- [ ] With the screen reader on, in the **Assignee** picker on the backlog's filter bar, then in
  the task's edit form: the first Esc closes the list; the second closes the filter popover
  (focus back on its chip), and in the edit form does nothing.

### New task (as `finn`)

- [ ] **New task** opens a dialog with focus in Title. Create one: it opens in the side panel,
  selected in the list.

### Timeline and workstreams (as `lena`)

- [ ] On Timeline, create a phase, then move it up with its **⋯** menu. Focus stays on it.
- [ ] On Workstreams, archive Mobile: the message offers **Undo**; press it, and Mobile is back.
- [ ] Turn on **Show archived**: Legacy integrations shows, marked archived.

### Activity (as `lena`)

- [ ] Filter by a date range with the keyboard: type a From date after the To date. You're told
  it isn't accepted. Then close the filter with Esc straight after typing: is the refusal still
  read out?

### My work (as `ella`)

- [ ] The summary tiles each move you to their section. **Waiting for your review** lists the
  lockout task, with who it's assigned to.

### Account settings (as `finn`)

- [ ] **Saved filters** lists "My urgent work". Rename it, then delete it (after confirming).
- [ ] As `admin`, Sessions lists a second session (Firefox on Windows). **Sign out other
  sessions** removes it, says so, and focus stays on the button.

### Organization members (as `olivia`)

- [ ] Change your own role to Admin. You're refused as the last owner and asked for a new owner:
  the list opens; Esc closes the list, and Esc again closes the dialog, focus back on your row's
  actions. Don't confirm a new owner.

## Problems found

(none yet)
