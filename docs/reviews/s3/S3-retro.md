# Slice 3 retro

Held Dec 10, 2026, after S3-C33 (`582a1a5`, fixes `25644dd` and `c6d6f14`). A conversation with
the owner about how the slice went as a way of working; the reviewers' findings are evidence,
not the agenda. Decisions: DL-454 (the retro's) and DL-455 (a new Slice 4). The Slice 4 work it
leads to is in `docs/reviews/s4/S4-plan-draft.md`.

## 1. Last retro's actions: did they work?

| Action (Slice 2 retro, the outside review) | Verdict | Evidence |
|---|---|---|
| The log records rule changes only (DL-312); docs-only design changes are light (DL-393 (5)) | Not working | About 110 entries (DL-344 to 453) and about 45 `docs:` commits for about 70 checkpoints; a re-cut before nearly every screen row from S3-C16 to C27 |
| The manual-pass sheet built by one command (DL-320) | Half | The pass went fine for the owner, but `--manual-pass` wipes the dev database |
| Impeccable for critique and audit in `vue-screen` (DL-381) | Weak | It, and `ui-reviewer`, passed most of what the owner's ~90 UI items later caught; its detector (part B) found nothing in 16 runs |
| The git guard as a small allow-list (DL-391) | Working | It blocks what it should; it blocked the implementing session three times during this retro (a git command inside a compound call), with no workaround taken |
| Reviewers at once, each on its own database (DL-392) | Working for speed | Review still missed bugs found only at slice end: the PersonPicker Esc bug (S3-C17 to C33), the move on an out-of-date tree, no screen to delete a task |
| Smaller `CLAUDE.md` files; a review's lesson becomes a lint rule or test (DL-393 (7)) | Mostly | The files stayed small; few review lessons became checks |
| The auto-continue trial (DL-393 (3)) | Never ran | No row was marked. Carried into Slice 4's workflow trial (DL-454 (4)) |

## 2. What went well

The owner: things generally ran smoother than in Slice 2.

## 3. What didn't go well

**Re-cutting each checkpoint (owner).** A lot of each checkpoint's time went into re-cutting its
work. Some is unavoidable, but the rows were planned too thinly: each was a sentence or two, and
the gaps and conflicts with the docs were found only when the row started, then settled one row
at a time, each with its own design change.

**Mistakes the implementing session made and didn't catch (owner: "why do you keep making
mistakes out of laziness?").** The owner had to point out, among others:
- Nov 13: the centred-column pages; guide screenshots opening a 404 in the same tab; the New
  Project form too narrow; the favorites endpoint gone without the owner being told.
- Dec 1: allow-listing a vulnerable dependency where pinning an older version was the fix.
- Dec 9: `--manual-pass` wiping the dev database; the retro presented as a findings list, twice.
- Nine `fix(...)` commits after their checkpoint (three for the split pane in S3-C0d).
- About 90 UI items at slice end: walls of text and hint text nobody needs; instruction
  sentences on screen; controls that do nothing or don't apply (Trash with no way in, Move and
  Change status on the board, Copy branch name with no GitHub, Categories, Request approval on a
  Rejected requirement); concepts never explained (Order: Manual, phase vs workstream, baseline);
  a "Timeline" that isn't one; inconsistent priority display.
- At S3-C33: the first Esc fix broke two screens; the TD-114 warning ignored, so CI went red; a
  guessed axe fix; a shared helper changed after its review; an ambiguous question.

The pattern, by the session's own account: it stops checking at the path it tested (the Esc fix
changed a shared picker and was checked in dialogs only); it takes the first plausible fix
without proof; it treats warnings as noise; and it trusts its own report. What no one catches
waits for the owner, or stays hidden: the Esc bug outlived 16 checkpoints' reviews, because each
review reads only its own diff and nothing but the owner uses a screen as a user does.

**Token use (owner).** Still heavy. One evening's session (S3-C33): the main session re-read
about 145M cached tokens and its nine subagents about 78M; every agent runs on Opus (none sets a
model), and the docs total 1.2 MB (the decision log 370 KB, the build plan 245 KB).

## 4. What we learned

- Rules in prose don't stop the session's slips; checks do (the git guard caught three in one
  hour). The retro's actions are checks, not more rules.
- The owner's look is the only reviewer of how a screen feels; one pass at slice end is too late
  and too big.
- A cheaper model only saves tokens if its work is specified well enough that it doesn't re-read
  the design docs, and if the orchestrating session stays small: better plans come first.
- "After Slice 3 the tool is usable for tracking its own build" needs work first: a database that
  survives, a way for agents to use it (API tokens, deferred until first need), and the plan's
  import.

## 5. Actions for Slice 4

Each is planned in S4-C0 and followed up at the Slice 4 retro.

| # | Action | Who | How we'll know it worked |
|---|---|---|---|
| A1 | Each row planned with a fixed template before the slice starts (what it touches, the docs it changes, its questions answered, what it leaves out, "Done when"); the re-cuts that remain batched at a group's start | Claude, owner approves | Re-cut design changes per row, against Slice 3's; no docs-only re-cut gets a log entry |
| A2 | A change to shared code lists every consumer and the test covering each; the reviewer checks the list | Claude; `checkpoint-reviewer` | No post-checkpoint `fix(...)` commit from a missed consumer |
| A3 | A `fix` shows its test failing before and passing after, outside `rules/` and `authz/` too | Claude | Each fix's record names its proof |
| A4 | Warnings are errors: `wl check` fails on an open tech-debt entry due at the checkpoint being closed | Claude (tooling) | No CI-only overdue failure |
| A5 | The owner's UI patterns become `ui-reviewer` checks (no instruction sentences, no hint text repeating the label, no control without a working path in an e2e) | Claude, owner approves the list | Fewer than a handful of such items in the Slice 4 UI pass |
| A6 | The owner looks at each group's screens at its review point, not only at slice end | Owner | The slice-end UI list is short |
| A7 | The orchestrator-and-subagent workflow, tried on one group, with the auto-continue trial | Claude designs, owner picks the models | Tokens, fix commits, and re-cuts against Slice 3 |
