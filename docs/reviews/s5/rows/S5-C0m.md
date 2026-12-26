# S5-C0m — Documentation text

Read `common.md` first.

- **Prerequisites:** S5-C0l, and **the owner's examples** (Q11): the passages that read as
  AI-written. Without them the row doesn't start; no other row waits for it, so C1 may go first.
- **Kind:** `docs(S5-C0m)`; **built by:** orchestrator
- **Owner's look:** three pages of their choice, then G2's review point

## The owner's examples

*(The owner's passages go here when they arrive, each with what is wrong with it in a few words. Each
becomes a rule the rewrite is checked against.)*

## What exists

16 pages in `docs/user-guide/`, shown in the app's Documentation: account, activity, approvals,
keyboard-and-accessibility, members-and-roles, my-work, organizations, requirements, system-status, tasks,
timeline, trash, welcome, working-with-projects, workspace, workstreams. S4-C20 ran the humanizer over
each; the owner still finds passages that read as generated. Tests read the pages' headings, links, images,
and field names (`docs_consistency`, `views/docs/`).

## Requirements

- **R0m.1** Every page reads as a person wrote it for a colleague, against the owner's examples. Steps,
  names, rules, links, and pictures are unchanged.

## Tasks

### T0m.1 (O) The rewrite
- **Files:** `docs/user-guide/*.md` only.
- **Change:** first turn the examples into a short list of rules at the top of this file. Rewrite `tasks.md`
  with them and show the owner that one page before the rest. Then each page: cut the sentences that say
  what the screen already shows, open with what the reader wants to do, keep one idea to a sentence.
- **Keeps:** every heading a link points at, every bold label exactly as on screen, every image, every
  statement of who may do what. A wrong statement found on the way is a finding, not a rewording.
- **Check:** after each page, a list of the facts it stated before and where each is now (in the review
  record). `docs-consistency` runs on the 16 pages against the behavior reference.
- **Tests:** the docs tests and `views/docs/` specs pass unedited. Proves R0m.1's second half.
- **Leaves alone:** the behavior reference, which isn't shown in the app.

## Docs

None beside the pages.

## Done when

The owner has read three pages of their choice and accepted them.
