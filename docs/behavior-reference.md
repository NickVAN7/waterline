# Behavior reference

What Waterline does that no test asserts: flows that cross screens, the reason behind a
behaviour, and anything a user must know that no screen states (DL-393). It's never shown in the
app; readers get the guide under `docs/user-guide/` (DL-335), which changes only when what a user
does or sees changes or is added. `user-guide-verifier` follows it literally (DL-336). Labels,
messages, layouts, and addresses are left to the screens and their tests (pruned at S3-C33).

## Signing in and sessions

- A link to a page opens that page once you've signed in; otherwise you land on **My work**.
- When your session ends elsewhere (you signed out in another tab, an administrator signed you
  out, your password or email was changed), the next thing the page loads from the server takes
  you to sign in, and signing in returns you to the page you were on.
- An account an administrator created, or whose password they reset, has a temporary password:
  after signing in with it, nothing else opens until it's changed, and changing it lands you on
  My work. Changing your own password signs you out everywhere else.
- Someone signed in who belongs to no organization or project sees **No access**; Account
  settings and Sign out still work.

## Getting around

- The organization in the header decides which projects the project selector offers; choosing
  another organization there switches it. Its owners and admins (and workspace owners and
  admins) reach the organization's own pages from the same menu.
- A project's pages appear in the sidebar once you're in it, each only if you may use it: its
  content pages (Requirements, Tasks, Timeline, Workstreams) need you to read its content.
  Settings is there for everyone on the project. Its tabs have their own rules: General needs you
  to be able to change a setting (without that, Settings opens on Members), and Activity and Trash
  need you to read the project's content. Trash also opens from the Requirements page's header,
  filtered to requirements, and from a deleted task's message, filtered to tasks.
- My work and Account's pages belong to no project, so opening one leaves the project you were in;
  the organization stays.
- An address with an organization's old slug, or a lowercase project key, goes to the project's
  own address. Something you can't see looks exactly like something that doesn't exist.

## Errors

- A failure the app can't explain (a server error) shows a **Reference**: give it to whoever runs
  Waterline, who finds that request in the server's logs with it. A refusal or a conflict shows
  none, since its message says what to do; nor does a lost connection, which the logs may not have.
- "Something went wrong. Reload the page if it keeps happening." means something failed that no
  screen handles itself. What was on the page stays, so copy anything typed before reloading: Reload
  loses it.

## My work

- Its counts and lists span every project you can open. Its
  organization sections list open projects only (one with none says "No open projects"); the
  completed, cancelled and archived ones are on the organization's project list, the archived
  ones with **Show archived**. An archived project's requests and tasks leave the counts and lists; a request or task on a project whose content you can no longer see isn't listed. The due counts use your
  browser's date.
- A requirement's approval request is listed under the approvals waiting for you while you're a
  named approver who hasn't decided, whatever your role on the project (viewers included).
- Favorites are yours alone; an archived project, or one you can no longer open, drops out of
  them.

## Projects

- Any member of an organization may create a project in it, and becomes its first admin and
  lead, unless an organization owner or admin names someone else. A project's key starts every
  item's number and never changes.
- A project's **type** changes labels and the modules it recommends, never data or the modules
  turned on. A module that isn't built yet can't be turned on, and until one is built there's no
  module choice at all (DL-402). Turning a module off hides its data; nothing is deleted, and
  turning it back on brings everything back.
- A project's **status** is for information only.
- **Archived** projects are read-only for everyone until unarchived; nothing is deleted. Only
  organization owners and admins archive and unarchive. An archived project leaves My work,
  and the project list unless **Show archived** is on (it's also under Archived projects on the
  organization's Overview); its Trash lists items without Restore.
- Each settings save sends only the fields you changed, so it never undoes someone else's change
  to another field made since you opened the page.

### Restriction and export control

- A project's and an item's restriction is a level (None, Internal, Confidential) and categories.
  What applies to an item is the stricter of its own level and its project's, with both sets of
  categories, so an item on a Confidential project is Confidential without a restriction of its
  own; an item's None means "same as the project".
- No screen shows the categories Financial, Proprietary, and Personal data (PII), since they
  restrict nothing. They're set only through the API; saving a restriction on a screen keeps them
  (but one added since the page was opened is lost, TD-182), and a change to them reads "changed
  the restriction" in History and Activity.
- An exported CSV's file name ends with the strictest level among the project and the rows in it
  (`-confidential`), then `-export-controlled` on such a project. On a project with no
  restriction, filtering the restricted rows out leaves it unmarked. The file itself has no added
  line, which would break a spreadsheet import.
- Members may raise an item's restriction; only the project's admins may lower it. None and
  Internal count as the same level, so a member may switch between them. It's never below the
  project's own.
- Export control is set only through the API; saving a project's settings keeps it. On an
  export-controlled project, system, workspace, and organization admins without a membership may
  manage the project but not see its content, and may only raise its restriction: lowering the
  level or removing a category needs one of its explicit project admins. Adding anyone to it
  first asks you to confirm they're authorized for export-controlled data.

### Members and access

- A project has no last-admin rule: its admins may change or remove any role, their own
  included. Removing the lead leaves the project with no lead, and clears them as lead of each
  workstream they led.
- **Approvals follow access.** Whenever a role change, removal, or deactivation leaves someone
  unable to see a project's content, their undecided approvals there pass to whoever requested
  each one, if that person is still a project admin (the request shows them as replaced).
  Otherwise the request can't complete, and its requester re-requests it.
- Adding someone from outside the organization by email adds them to the organization too, as a
  member, once you confirm it.

## Requirements

- A new requirement is a draft, at the bottom of its level, with the project's restriction. Its
  description starts from the project type's template; approval looks for an "Acceptance
  Criteria" heading, and warns (without blocking) when there's none.
- A requirement's or task's ID written in a description is a link under the page's
  organization; one in another organization's project lands on that project's own address, and
  one you can't see lands on not-found. An ID in backticks or inside a link stays as written. In
  Preview every link opens in a new tab, so following one never loses what you've typed.
- **Moves** change the requirement's place for everyone, its children moving with it. If the requirement
  isn't where your tree showed it any more (someone moved it, or what sat just before it), or
  its new place is gone, the move is refused and the tree reloads (DL-453). A filtered tree can't be
  moved: clearing the filters shows the tree again with the match you'd selected still selected.
- A project over 2,000 requirements shows the first 2,000 (with any parents they need); a
  requirement moved to the bottom of its level there can fall past the cut and leave the tree on
  the next load.
- **Edits and versions.** A changed title or description is saved as a new revision, with its
  change note; a priority change alone isn't. Someone else's save in between refuses yours, and
  reloading drops what you typed, so copy it first. While you edit, Change status, Actions,
  and the Approval section wait. Status can be set to anything but Approved, which only an approval sets.
- **Reporter.** A project admin can change a requirement's or task's reporter in Edit. The
  picker offers the people who may change the project's tasks: the same people who may create
  requirements there (one rule), and the save refuses anyone else. A reporter change alone
  makes no new revision.
- **Approved · modified** means the requirement is Approved and has changed since its approved
  revision.

### Approval

- Only a project admin requests approval, of the current revision, naming approvers among those
  who may read the project's requirements (deactivated people never); every approver must
  approve. One request may be pending at a time.
- Approvers decide on the revision requested, which may be older than the current one; a request
  on an outdated revision says so, and the requester cancels and requests again to have the latest
  reviewed. An approver who may read tasks sees the tasks that deliver it.
- A decision is final; a rejection ends the whole request. Once everyone approves, that revision
  is recorded as approved: a Draft requirement becomes Approved, one in another status keeps it.
  A rejected re-opened round (on an Approved requirement unchanged since) sends it back to Draft.
- **Approve by hand** records a sign-off made outside Waterline, with you as the approver, and
  cancels any pending request.
- A **Rejected** requirement takes no new approval until its status changes: Request approval
  and Approve by hand show blocked, the reason below them; a request pending when it was
  rejected can still be decided or cancelled, but not re-requested (R16.7).
- Cancelling a request, or archiving the project, ends it: decisions already made stay on
  record. After a rejection or a re-request, the next request starts from the same approvers,
  leaving out (and naming) anyone who can no longer be named.

### Delete, Trash, and restore

- A requirement's reporter may delete it while it has never been approved; project admins may
  delete any. Its children either move up to its parent or go with it (only moving up when you
  can't delete one of them). Pending approval requests on what's deleted are cancelled, and
  restoring doesn't bring them back.
- Linked tasks are either kept without a requirement (restoring doesn't link them again) or
  deleted too (they don't come back with the requirement; a task deleted with it is restored on
  its own and keeps its link, DL-413, DL-440).
- A task's reporter (as a member) and project admins may delete it, from its Actions menu, on the
  panel or its page; its subtasks stay with it, hidden, and come back with it. Deleted from its
  page, you land on the backlog, which says where the task went.
- Trash lists what you may restore: admins see everything, a member the never-approved
  requirements and the tasks they reported. Restoring brings back the children deleted with it, not those
  deleted on their own; a requirement whose parent is still in the Trash comes back at the bottom
  of the top level. Nothing leaves the Trash by itself.

### History and revisions

- History lists changes, not revisions: saved edits to the title or description are revisions.
  A person since deactivated keeps their name; a change an app command made reads System.
- An approval that changes the requirement shows the request's entry and "approved revision N",
  plus the status change when it approves a Draft; a re-open round's approval, which changes
  nothing, shows only the request's entry.
- A move made in the tree while the requirement is open in the panel shows in its History the
  next time it's opened.

## Tasks

- The backlog and the board share the project's one order and its search and filters; Status, the
  sort order, and the done toggle stay with the backlog. Done and
  Cancelled tasks are left out of the backlog unless shown, but a Status filter decides the
  statuses by itself. The board shows every task but cancelled ones, every Done task included,
  until sprints arrive (DL-346, DL-430).
- Only Manual order moves tasks; the other orders are for viewing. On a filtered list a moved task
  goes beside the shown task it's placed next to, in the project's one order. The server decides
  every move and status drop: a refused one snaps back with a message (a member can't move
  someone else's task to Done, design-doc §6). If the task isn't where your list showed it any
  more (its status changed, or a task shown beside it moved past it or was deleted), the move is
  refused and the list reloads, saying it changed (DL-456).
- From 80rem wide the selected task is the open one; narrower, the panel covers the list, so
  selecting only selects (DL-431, DL-432).
- A new task has no assignee (set it on the task, DL-434). Created, it opens on the tab it came
  from with the list's search and filters cleared, since it may not match them.
- Assignee and reviewer are people who may update the project's tasks (DL-347). Status moves are
  limited by role and by who the task names (design-doc §5).
- A task without a requirement is flagged, not blocked. A requirement, phase, or workstream
  chosen and deleted while you edit goes back to the task's own.
- Subtasks have no versions: the last change wins, none of it is in History, and a deleted
  subtask's number is never reused (design-doc §10). A task's title, description, type, and time
  taken aren't in its History (DL-439).

## Timeline and workstreams

- Phases may overlap, so several can be Active; their dates are optional, and only an end before
  its start is refused. The project home's current phase is the first Active one in the
  Timeline's order (DL-449). A phase that any task is in, one in the Trash included, can't be
  deleted; a task in the Trash has to be restored to change its phase.
- Giving a phase a date ticks the home's plan step. Hiding the Get started checklist hides it for
  every admin of the project, and Settings brings it back for them all; once every step is ticked
  it's gone for good.
- Archiving a workstream takes effect at once, undone from its message or by Unarchive; an
  archived workstream stays on its tasks but isn't offered for new ones. With archived ones
  hidden, a move places it beside the shown neighbor, so an archived one may sit between them.

## Activity

- An entry's names are read when the page loads, so a person removed or deactivated is still
  named; a deleted item isn't linked until it's restored.
- Not everything is logged: a task's title, description, type, time taken, and subtasks; a
  requirement's content (its revisions are on the requirement); workstreams; and membership
  changes, except that removing the project's lead logs the lead cleared.
- The date filter compares the change's day in UTC (DL-446), its From and To inclusive, so a
  change made on a Monday evening west of UTC may count as Tuesday. The person System is changes
  an app command made.
- An export-controlled project's inherited admins can't read its activity (design-doc §10,
  DL-416).

## Saved filters

- A saved filter is yours alone. It keeps the search, the filters, the sort, and the toggle,
  never the page or an open item. Applied, it replaces what the bar shows; a filter the list no longer
  offers is dropped, and a value the list no longer has is treated as in an old link.
- A saved filter on a project you can no longer open isn't listed, and comes back if you're
  added again.

## Account settings and appearance

- Your email is changed only by an administrator (which signs you out everywhere).
- Appearance follows your device until you choose Light or Dark; the choice is kept in this
  browser only. The guide's screenshots follow the theme in use.

## Documentation

- The guide is read inside Waterline; a section's link opens the page with focus on that
  section's heading. An old link to a section of the former single-page guide opens the landing
  page. Its Administration pages are open to everyone.

## Workspace and organization administration

- **The rank rule.** You can act on people at your level or below, everywhere they belong; each
  row offers only what you may do to that person. Only owners (and workspace owners and admins,
  and system admins) grant, change, or remove the owner and admin roles of an organization. The
  system-admin flag is granted outside the app.
- **Last owner.** The last owner of the workspace's staff or of an organization can't step down
  or leave until someone else is chosen to become owner first. The last active owner, or the last
  system admin, can't be deactivated.
- **Deactivating** signs someone out and stops their sign-in until reactivated; their work stays,
  and their undecided approvals follow the access rule above. Deactivated people leave the lists
  until Show deactivated is on, which is also how you find someone to reactivate.
- Removing someone from the staff or an organization removes them from its projects too, unless
  you keep them there.
- **Adding a person** goes email first: an existing account is confirmed (you see only its
  email), otherwise a new account gets a temporary password, shown once, which they change at
  first sign-in. An organization add can join chosen projects in the same step: all or nothing.
  It lists only projects they aren't on: someone removed from the organization may have kept some.
  The Users page adds no one itself, since an account always starts in the staff or an organization.
- An organization's slug change moves its pages to the new address; links to its own pages with
  the old slug stop working, while links to its projects still reach the project.
- A user's organization count of projects includes archived ones; an organization's project
  count doesn't.

## System status

`/status` shows, without signing in, whether the API and database are up. Signed out, an unknown
address goes to sign in, so the not-found page's link to it isn't there.
