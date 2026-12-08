# Behavior reference

What Waterline does that no test asserts: flows that cross screens, the reason behind a
behaviour, and anything a user must know that no screen states (DL-393). It's never shown in the
app; readers get the guide under `docs/user-guide/` (DL-335), which changes only when what a user
does or sees changes or is added. `user-guide-verifier` follows it literally (DL-336). The content
below predates that scope and is pruned to it at the Slice 3 slice-end (S3-C33).

## Signing in

Open Waterline and you're asked to sign in with your email and password. If you opened a link
to a particular page, you land on that page once you're signed in; otherwise you land on
**My work**.

- A wrong email or password shows "The email or password is incorrect." The email you typed
  stays, so you only retype the password.
- Leaving a field empty marks it "This is required." and puts the cursor in it.
- The eye button in the password field shows or hides what you've typed. You can paste a
  password, and password managers fill it in.
- If your session ends (you signed out in another tab, or an administrator signed you out),
  the next time a page loads something from the server you're taken back to sign in, with
  "Your session ended. Sign in again." Sign in and you return to the page you were on. Reloading
  the page also asks you to sign in.

To sign out, open the menu with your name at the top right and choose **Sign out** (in red, with
an icon). If the server
can't be reached, a message says so and you stay signed in.

## Getting around

Every page after sign-in has the same frame:

- **The header**, at the top: Waterline's name (a link to My work) followed by your
  organization's name, and, at the right, the menu with your name. The organization's name is a
  menu if you belong to more than one organization or may administer it: open it to choose
  another organization (to see its projects), or, if you're one of its owners or admins, its
  **Overview**, **Members**, or **Settings**. Otherwise it's just its name.
- **The sidebar**, on the left, stays where it is while the page scrolls: **My work**, then, under
  the caption **Project**, the **project selector**. Open the selector to see the current
  organization's projects, under its name, and choose one, or choose **All projects** (below the
  list) for the organization's project list. It shows the first 50; with more than eight,
  **Filter projects** shows a field that searches all of the organization's projects as you
  type, and when more match than it shows, it says how many ("Showing 50 of 312").
  Closing it clears the filter.
  Once you're in a project, its pages are listed below the selector: **Home**, **Requirements**
  and **Tasks** (if you may read its content), **Members**, and **Settings** (if you may change
  any of its settings). Trash isn't listed: it's a link on the Requirements and Tasks pages.
- **The trail**, above a page's title on every page below the top ones: where the page is, each
  step a link back (for example **Acme Manufacturing › Customer Portal › Requirements ›
  PORTAL-RQ-3**, a nested requirement's parents included). On a narrow screen the middle steps
  fold into **…**: open it for the rest.
- On a narrow screen the sidebar is behind the **Menu** button in the header, and on a phone the
  header wraps onto more than one line and scrolls away with the page.
- **The browser tab** shows the page's name, shortest part first: a requirement's ID
  (`PORTAL-RQ-2 · Waterline`), a project page's key and page (`PORTAL members · Waterline`), or the
  page's title.
- **Skip to main content** is the first thing the Tab key reaches, and jumps past the header and
  sidebar.

## My work

My work is your home page (`/`). Four summary tiles open it: how many approvals are waiting for
you, how many open tasks are assigned to you, how many tasks are waiting for your review, and how
many of your assigned tasks are overdue or due within the next 7 days (with how many of those are
overdue), each counted by your own browser's date. Each tile is a link: it moves you, and the
focus, to its section (the overdue tile to **Assigned to you**); the address doesn't change. A
count that can't be loaded says so in its tile; its section has the **Try again**, except the due
counts', which have no section: their tile has its own **Try again**.

**Favorite projects**, first, lists the projects you've
starred, by name, each with its organization; archived ones, and any you can no longer open, are
left out. A project row has a star, **Favorite <project>**: select it to add the project to your
favorites, and again to take it off. Only you see your favorites. An archived project has no star.

Then each organization you can open a project in has its own section, under its name and how many
of its projects you can open (with one organization, the section is just **Projects**). Each row
shows the project's key, your access (your role on it, or "Admin (inherited)" if you administer it
through its organization or the workspace), and its status, on the right. The open projects come
first: Active, then Planning, then On hold, each by name, the first 5 of them ("Showing 5 of 12"
when there are more). **Show 3 hidden projects** reveals the completed, cancelled, and archived
ones (an archived one marked **Archived**), and **Hide** puts them away again. **All 14 projects**
opens the organization's project list, which has the rest (there's no such link when every project
of yours there is archived). If the projects can't be loaded,
**Try again** loads them again.

**Approvals waiting for you** lists the approval requests that name you and that you haven't
decided yet, across your projects, the longest-waiting first: each shows the requirement's title
(as in the revision under approval), its ID, the revision's number, its project, who asked and
when, and their note. Open one to review it and decide (see "Deciding", under
Requirements). A request on a project whose content you can no longer see isn't listed. A
decision you've made shows on its requirement's Approval section.

After the approvals, **Assigned to you** lists your tasks in any status but Done or Cancelled,
and **Waiting for your review** the tasks in review that name you as reviewer, both across your
projects, archived projects left out, the most urgent priority first, then the earliest due date
(undated last). Each row shows the title (opening the task's page), its ID, its project, its due
date, **Overdue** when that's before today, a **Critical** or **High** badge (Medium and Low have
none), and its status.

Favorites shows every favorite. Approvals and the two task sections show their first 10; past
that, they say how many ("Showing 10 of 14 tasks.") and **Show all 14 tasks** shows every one in
the same section, focus on the first one it added, and a screen reader is told how many it now shows
(past 200, **Show more tasks** adds the next 200). If that fails, an alert says so; dismissing it returns you to the button. Starring a
project keeps what you've shown; reloading the page shows the first 10 again. If one section can't be
loaded, it shows **Try again** and the others still show; if the whole page can't be loaded, one
**Try again** loads it again.

## Projects

An organization's project list (`/<organization>/projects`) shows its projects that you can
see, each with its key, type, and status, 25 to a page (archived projects are left out:
organization owners and admins find them in the Overview's **Archived projects** list), with **Previous page** and **Next page** links when there are more. **Status**
and **Type** narrow the list; when no project matches, **Clear filters** shows them all again. The page you're on and the
filters are in the address, so a link or a reload opens the same list.

**New project**, in the project selector, is there if you may create projects in the organization
(any member may). Give it a name and a key: 3 to 6 letters or digits, starting with a letter,
that starts every item's number (`PMT-TA-45`) and can't be changed later; you're told as you type
if it's taken. Pick its type (Software, ERP implementation, or General). Once a module is built,
the type also suggests its modules: each is described, and a module that isn't built yet can't
be turned on: its box is greyed out, with "Not available yet"; until then there's no module
choice (DL-402). You become its first admin and lead, unless you're an
organization owner or admin, who may choose **Someone else** instead of **Me** and search for
any active member of the organization, or of the workspace's staff. You can also set its restriction: a level (None,
Internal, or Confidential, each described) and its **Categories**, why it's sensitive (Financial,
Proprietary, Personal data (PII)). Once created, the project opens.

A project's home (`/<organization>/projects/<KEY>`) shows its name, its key, its status, its
restriction as a badge if it has one ("Confidential · Financial"), and its lead's name
("Deactivated" after it if their account is), or "No lead" if it has none. An archived project
says "This project is archived. It is read-only." at
the top. An address with an organization's old slug (the part of the address that names it)
or a lowercase key takes you to the project's own address. A project you can't see shows "Page
not found", the same as one that doesn't exist.

**Requirements**, in the sidebar under the project (`/<organization>/projects/<KEY>/requirements`),
shows its requirements as a tree, each with its ID (`ERP-RQ-7`) and its status, and
**Awaiting approval** beside the status while an approval request on it is pending (a request
made, cancelled, or decided in the side panel shows there at once). **Expand requirement** and
**Move** sit at the right, above the tree; until you select a row, one line before them says
"Select a requirement to expand or move it." ("…to expand it." if you can't move requirements).
The tree is one Tab stop of its own before its rows: when it's wider than its room (beside the
side panel, or in a narrow window), the Left and Right arrow keys there scroll it sideways; its
status badges stay whole. It opens with only the top-level
requirements showing: open a branch with its arrow, or with the Right arrow key on its row
(Left closes it). To open a requirement's whole branch at once, select its row and choose
**Expand requirement**; the button says "Expanding…" until it's done. It opens up to 500 rows
under the requirement, level by level, and says how many it opened; past that it says that
deeper rows stay closed, and you open them with their arrows or the Right arrow key. A project with more than 2,000
requirements shows the first 2,000 (and any of their parents past them, so each still sits
under its parent), with a note saying so; there, a requirement you move to the
bottom of its level can fall past the first 2,000 and leave the tree the next time it loads.
The filter bar above the tree has no search: **Add filter** narrows it by **Status**,
**Priority**, **Workstream** (only for those who can read workstreams; archived ones too, and
**None**), **Reporter** (Me, or the project's members), **Approval** (Awaiting approval,
Approved, Not approved), and **Tasks**, whose only value is **None**: the requirements with no
task, cancelled ones not counted (DL-443). As on every list, a filter has no operator: it's any of the values
ticked (DL-442). Filtered, the tree is a flat list of the matches only, in the tree's order, each
with its parent path under its title, in smaller muted text led by "Under", the match's own
title in medium weight ("Under ERP-RQ-1 Ledger › ERP-RQ-2 Accounts"; a screen reader hears
"Under ERP-RQ-1 Ledger, then ERP-RQ-2 Accounts"), and no branches. A match's ID opens it in the panel over the filtered list,
whose filters stay in the address, as an ancestor's ID in the panel does. The number
of matches is announced (unfiltered, and after a Clear, the number of requirements). While
filtered, **Expand requirement** and **Move** are gone, and those who could move see "Moving is
off while the tree is filtered: clear the filters to move requirements."; clearing the filters
shows the tree with every branch closed, except that a match selected when you clear stays
selected, its branches open and focus on its row, ready to move, unless you've moved focus
elsewhere while the tree loaded (DL-443). With no match, the page says "No requirements match these filters", with **Clear
filters**. **New requirement** on a filtered tree first loads the whole tree, so the parent list
offers every requirement, not only the matches; if that fails, the page says so with **Try
again**, and no dialog opens. **Export CSV**, in the header, saves the tree's matches (without
their ancestors) as filtered, in the tree's order. The filters are in the address, so a link or a
reload shows the same tree; a value the tree doesn't know is dropped, and so are an old link's
"none of" and **Has tasks**. Anyone who can read the project's
content can open it; on an export-controlled project, that's only its members.

**New requirement** (members and admins), at the top of the page, opens a form: a **Title**
(required), a **Description**, a **Priority** (Critical, High, Medium, or Low; Medium to start),
and a **Parent** (the top level, or any requirement in the tree). The description starts from your
project type's template: **Context** and **Acceptance Criteria** for software and general
projects; **Business Process**, **Current State**, **Future State**, and **Acceptance Criteria**
for ERP implementations. Write the criteria as a numbered list. The description is markdown:
**Write** is the text, **Preview** shows how it will read (raw HTML shows as text, images as
links, and `- [ ]` and `- [x]` as "not done" and "done" marks). A requirement's or task's ID in
the text (`ERP-RQ-7`, `ERP-TA-3`, a subtask's `ERP-TA-3.1` to its task) is a link that opens it,
under this page's organization; one in another organization's project lands on that project's
own address, and one you can't see, or that doesn't exist, on the not-found page. An ID in
backticks, or inside a link, stays as written. In **Preview**, every link opens in a new tab, so
following one never loses what you've typed. **Open as a full page** moves the
form, with what you've typed, to a page of its own (`…/requirements/new`). **Create requirement**
adds it, numbered `ERP-RQ-<n>`, and opens its page. A new requirement is a draft, at the bottom of
its level, with the project's restriction.

If you may edit requirements (members and admins), select a row and use **Move** (named after
the requirement, "Move ERP-RQ-7") to reorder it among the requirements at its level: **Move to
top**, **Move up**, **Move down**, **Move to bottom**, or **Move after…**, which asks which one
to place it after. **Move to…** gives it a new parent, or takes it to the top level; its own
children move with it. A move that doesn't apply says why in the menu ("already first").
If a requirement's place changed since you opened the page, the move is refused and the tree
reloads to show where things are now.

A requirement's ID in the tree opens it in a side panel (clicking elsewhere on the row only
selects it). On a window 1280 pixels wide or wider the panel runs down the right side of the
window, and the page beside it narrows; you can still scroll the tree, select in it, and open other requirements from it. On
a narrower window the panel covers the tree. Its row is marked
**Open**, in bold. To make the panel wider or narrower, drag the bar between the tree and the
panel, click the bar to step between narrow, medium, and wide, or focus it and press the Left or
Right arrow; the width is kept for next time. Until you choose one, the panel opens 560 pixels
wide, or narrower (down to 400) so the tree keeps room beside it. Another
requirement's ID shows that one in the panel instead. The panel has its own address
(`…/requirements?open=RQ-<n>`), so the browser's Back closes it, as do **Close** (the ✕ at its top)
and Esc; a change you make there shows in the tree. At the top of the panel are the ID and
status, with **Awaiting approval** beside them while an approval request is pending. On the
title's row, after the title, **Open full page** goes to the requirement's page
(`…/requirements/<n>`) and **Copy link** copies that page's address, for sharing. Under the title are **Edit**, **Change status**, and
**⋯ More actions**, which holds **Change restriction…** and **Delete…**, as far as you may use them;
then the requirement's priority, reporter (with "Deactivated" after a deactivated reporter's name),
parent (its ID, a link, then its title; **None** at the top level; in the panel the link opens
the parent there), and restriction, and its description. The page shows the same, with the actions beside its title
and the ID and status (and Awaiting approval) under it. A status reads
**Approved · modified** when the requirement is Approved and has changed since its approved revision. If the
description has no "Acceptance Criteria" heading, a quiet note under it says so: "No acceptance criteria: the
description has no "Acceptance Criteria" heading.", or, with no description at all, "No
description: the requirement has no acceptance criteria." **Change status** (members and
admins) lists every status but Approved, its current one marked "(current)" with a check and
unavailable, and says under the list "Approved is set by an approval." If someone
changed the requirement since you opened it, the change is refused and the page shows the latest.
**Change restriction…** sets the requirement's restriction level and categories: members can raise
it, only the project's admins can lower it (None and Internal count as the same level, so a member
may switch between them), and it is never below the project's own. The badge
shows the restriction that applies, the stricter of the requirement's and the project's levels
with both sets of categories, so a requirement on a Confidential project reads Confidential
without one of its own; **None** in Change restriction means "same as the project".

**Edit** (members and admins) turns the requirement's title, description, and priority into a
form in place, with a **Change note**: the actions go, the heading reads **Editing <ID>**, and
the priority's field takes its place among the details. **Save** keeps your changes; a changed title or
description is saved as a new version, with the note, while a priority change alone isn't (and
keeps no note). **Cancel** drops them. If someone else saved the requirement while you were
editing, Save is refused: **Reload** shows the latest, and your changes are lost once you press
it, so copy anything you need first. While you edit, Change status waits until you save or
cancel. In the side panel, Esc doesn't close the panel while you edit. If you've changed
anything, **Close**, Back, another requirement's ID, or **Open full page** first asks **Discard
your changes?**: **Keep editing** returns you to the form with what you typed, and **Discard
changes** drops it and goes on.

Below the description, the **Approval** section shows the revision last approved ("Last approved:
revision 3") and the latest approval request: its status (Awaiting approval, Approved, Rejected,
or Cancelled), the revision it's for, who requested it and when, its note, and each approver with
their decision (**Not decided**, **Approved**, **Rejected**, or **Replaced**, for an approver who
lost access and whose place the requester took) and comment. With no request yet it says "No
approval has been requested." A project admin can:

- **Request approval:** add the approvers one at a time with **Add an approver**, which searches
  everyone the request may name: the project's members, viewers included, and the admins who
  reach it through the organization or workspace, unless it's export-controlled (deactivated
  people aren't offered; every approver must approve). Each is listed with **Remove**. A search
  lists a page of people at a time; its last row's "more matches" counts everyone else it
  matches, those already added too, so expanding can add fewer than it said. Add an
  optional **Note**, and press **Request approval**. The request is for the current revision. Only one request can be pending at a
  time: while one is, Request approval is unavailable, after the actions you can take, and says
  why. After a rejection, the dialog
  opens with the same approvers listed; anyone who can no longer be named is left out, and the
  dialog says who. On a requirement without an "Acceptance Criteria" heading, the dialog warns
  that it has no acceptance criteria; you can still send the request.
- **Re-open approval:** on an Approved requirement that hasn't changed since, the same dialog
  starts a new round. The requirement stays Approved while it's pending; if it's rejected, the
  requirement goes back to Draft.
- **Cancel request:** after you confirm, the approvers can no longer decide on it. Decisions
  already made stay on record. **Keep request** leaves it as it is.
- **Approve by hand:** after you confirm, the requirement is approved at its current revision
  without a request, with you as the approver (to record a sign-off made outside Waterline). A
  pending request is cancelled: the confirmation says so, names the approvers who haven't
  decided, each with their email, and asks in the danger tone. On a requirement without an
  "Acceptance Criteria" heading, the confirmation warns that it has no acceptance criteria; you
  can still approve.

If the requirement changed after approval was requested, a warning says approvers still decide
on the requested revision; cancel and request again to have them review the latest. If an
approver lost access and the requester is no longer a project admin to take their place, the
request can't complete: it says **An approver no longer has access**, and **Re-request** cancels
it and opens the dialog with its approvers listed, leaving out anyone who can no longer be named;
the dialog says the earlier request is cancelled, and closing it leaves it cancelled. If someone
you picked can no longer be named when you send the request, the dialog says so and lists only
those who can.

**Deciding.** When you're a named approver and haven't decided yet, whatever your role (viewers
included), the request is in **Approvals waiting for you** on My work, and the Approval section
shows it for you to decide on:

- **Revision N, under approval** shows the title and description you're approving, which may be
  older than the requirement's current one.
- On a requirement approved before, **Changes since approved revision N** compares the approved
  revision with the one under approval, as the Revisions tab's compare does.
- For an approver who may read tasks, **Tasks** lists the tasks that deliver it, as the Tasks tab
  does; each opens to its subtasks, done or not (DL-196, DL-440).
- Under **Your decision**, add an optional **Comment** (the requester and the other approvers
  see it), then press **Approve** or **Reject**. A decision is final. Rejecting ends the whole
  request; with no comment, Waterline asks first: **Reject without a comment** goes ahead, and
  **Add a comment** takes you back to the comment.
- Once everyone has approved, that revision is recorded as approved ("Last approved: revision
  N"): a Draft requirement becomes Approved; one in any other status keeps its status. If the request was
  cancelled or decided meanwhile, the section says it isn't pending any more and shows where it
  stands.

The Approval section waits while you edit, as Change status does.

Below the Approval section, the **History** tab lists every change to the requirement, a line
between entries, newest first,
with who made it and when: "Ben Ortiz changed the status from Draft to In progress". A person
since deactivated keeps their name, with "Deactivated" after it, and a change made by an app
command reads **System**. A move names the old and the new parent by their IDs ("changed the
parent from ERP-RQ-3 to the top level"), with "Deleted" after a parent that's in the Trash, and
an approval names the version approved ("approved revision 3"). The requirement's approval
requests show there too: "requested approval", "approved the approval request", "rejected the
approval request", "cancelled the approval request" (by its requester, or by approving by hand or
archiving the project), and "replaced approver Ann Lee with Ben Ortiz" when an approver lost
access. An approval that moves the requirement also shows as its own "approved revision" entry,
so it reads twice; a re-open round's approval, which changes nothing on the requirement, shows
only as the request's. Saved edits to the title or
description are versions, not History entries. History shows the latest entries first; **Show
more** adds the next ones. A move made in the tree while a requirement's side panel is open shows
in its History the next time you open it.

The **Revisions** tab beside it lists the saved versions of the title and description, newest
first: each one's number, who saved it and when, and its change note ("No change note." when
there's none), a line between them; **Show more** adds older ones. **Compare revisions**, in a box
above the list, shows what changed between
any two: pick them in **From** and **To** (the older one is always From). It opens on the current revision against the one before, or, when the
requirement is "Approved · modified", on the approved revision against the current one; a
revision's **Compare revision 3 with revision 2** picks it against the one before. The title
shows on its own, and the description as its markdown text, inline: added words are underlined
and removed ones struck through, and a screen reader says "Added:" or "Removed:" before each; a
removed or added blank line shows as "(blank line)", and a line break as "(line break)". Picking a From newer than To swaps the two,
and a screen reader says so.
Runs of more than three unchanged lines fold away behind **Show 12 unchanged lines**. With only
one revision there's nothing to compare yet.

**Delete…** (the requirement's reporter, while it has never been approved, and project admins), in
**⋯ More actions** on its page and in the side panel, asks first: **Delete ERP-RQ-7?**
says it moves to the project's Trash, where it can be restored. If it has children, choose what
happens to them: **Move them up to its parent** (the default; they take its place) or **Delete
them too**, with their own children. When you can't delete one of them yourself, only moving them
up is offered, and the dialog says why. Any pending approval request on it (and on its children,
when they go too) is cancelled; restoring doesn't bring the request back. When tasks are linked
to it (and to its children, when they go too), the dialog says how many and asks: **Keep them,
without a requirement** (the default; they're unlinked, and restoring doesn't link them again) or
**Delete them too**, which says they go to the Trash and don't come back with the requirement;
when you can't delete every task linked to it and its children yourself, it says they stay. A task
deleted with it is restored on its own, and keeps its link to the requirement (DL-413, DL-440).
**Delete requirement**
deletes it and opens the requirements tree, which says "ERP-RQ-7 moved to Trash." with **Open
Trash**. A link to a deleted requirement shows the page-not-found page.

**Trash**, a link at the top of the Requirements page beside **New requirement**
(`/<organization>/projects/<KEY>/trash?type=requirement`) and of the Tasks page
(`?type=task`), lists the deleted items you may restore, newest first, filtered to that page's
type: **Type** above the list shows the filter, and **Any type** removes it. When nothing
matches, the page says "No deleted items match Type: Requirement", with **Clear filter**. The
trail leads back to Requirements, or to Tasks when it's filtered to tasks. Each row shows the item's ID and title, who deleted it
("Deactivated" after someone since deactivated; **System** for an app command), and when.
Project admins see everything; a member sees the never-approved requirements they reported. One
that would bring back a child you couldn't restore yourself is listed without **Restore**.
**Restore ERP-RQ-7** brings it back with the children deleted with it, which leave the list too;
children deleted on their own stay in the Trash. A requirement whose parent is still in the
Trash comes back at the bottom of the top level. The page then says "Restored ERP-RQ-7." with
**Open ERP-RQ-7**; a restored task's **Open ERP-TA-4** opens it in the backlog's side panel
(tasks have no page of their own yet). An archived project's Trash lists the same items, with no Restore. Nothing
is removed from the Trash automatically.

**Tasks**, in the sidebar under the project, opens the **Backlog**
(`/<organization>/projects/<KEY>/tasks/backlog`), with the **Board** as its second tab
(`…/tasks/board`; both mark Tasks current in the sidebar): the project's tasks in its one order, each with its ID (`ERP-TA-7`), title, status,
priority, and assignee, up to 2,000 (above that, a note says it shows the first 2,000). Done and
Cancelled tasks are left out until **Show done and cancelled** is on; a **Status** filter decides
the statuses by itself, so "Status: Done" shows the done tasks with the switch off. The filter bar
searches titles and filters by **Status**, **Type** (a bug is "Defect" on an ERP project),
**Priority**, **Assignee** and **Reviewer** (Me, or the project's members: an inherited admin who
isn't a member can't be picked except as Me, and a removed or deactivated person in an old link is
named from the tasks they hold, else "Unknown person", and stays applied; a chip reads "…" until
its names load), and **Workstream** (archived ones too), **Phase**, and
**Requirement** (found by ID or title); those five also list **None** first, for tasks with no
one (or nothing) set: ticking it unticks the people or values chosen, and ticking one of them
unticks **None**, since the two can't be combined (DL-442). A filter is any of the values ticked,
with no operator; an old link's "none of" is dropped. While a task is open in the
panel, titles end in an ellipsis so Priority and Assignee stay in view; **Order** is **Manual** (the project's order) or a sort by priority, due date, ID,
or last update, for viewing only. In Manual order, members who may change tasks select a row and
move it with **Move** (top, up, down, bottom, or after another task), or drag it by its handle;
the server decides each move, so a refused one leaves the list as it was, with the reason. Sorted
any other way, nothing moves, and a note says to choose Manual order. A filtered list still moves:
a task goes before or after the task it's dropped next to, in the project's one order. A task's ID
opens it in a side panel, with **Open full page** (`…/tasks/<number>`) and **Copy link**, which
copies the backlog's address with the task open. A task shows its type, priority, severity (for a
bug), assignee, reviewer, reporter, the requirement it delivers (a link; one in the trash, as a
restored task keeps it, marked "Deleted", DL-438) or a "No requirement" flag (flagged, not
blocked), phase, workstream, start and due dates, estimate and time taken (plain
numbers: no unit is fixed), restriction, and description. Members who may change tasks choose
**Edit** to change its title, type, priority, assignee and reviewer (people who may update the
project's tasks, DL-347), requirement, phase, workstream (live ones, its own archived one kept),
dates, estimate and time taken, severity, and description together (someone else's save in
between is refused, with Reload; a requirement, phase, or workstream chosen and deleted meanwhile
goes back to the task's, the list reloaded; the reporter isn't changed there, TD-144), and
**⋯ More actions** → **Change restriction…** as on a requirement (DL-251), or **Change status**, which lists only the statuses they
may move it to (design-doc §5) and its own; **Copy branch name** copies `erp-ta-7-<title>` for git.
A change made in the panel shows in the list, and closing the panel over unsaved edits asks first
(DL-436). Below the description, **Subtasks** lists the task's checklist (`ERP-TA-7.1`, …) with
"1 of 3 done"; members who may change tasks tick one off, add one under the list, and rename,
move, or delete one (confirmed, for good; its number is never reused) from its **⋯** menu.
Subtasks have no versions: the last change wins, and none of it shows in History (design-doc
§10). Then **History**, the task's changes as on a requirement's: its title, description, type,
and time taken aren't logged (DL-439). **Export CSV** downloads the list as it's searched, filtered, and sorted. The search, the
filters, the switch, the order, and the open task are in the address.

The **Board** shows every task but the cancelled ones in five columns, To do, In progress,
Blocked, In review, and Done, each in the project's one order, with every Done task until sprints
arrive (DL-346, DL-430). Its filter bar is the backlog's without Status (the columns are the
statuses), and the two tabs share their filters, so switching keeps them; it has no Order and no
Show done and cancelled. Members who may change tasks drag a card to another column (the server
decides: a refused drop snaps back, with the reason, such as a member moving someone else's task
to Done, design-doc §6), or select a card (click, or Enter or Space) and use **Change status** or
**Move**, on the filter bar's line; its five columns share the page's width (DL-433). Anyone who
can see the board selects a card to read it in the side panel, its card then marked "Open";
viewers can't drag. On the backlog and the board the selected task is the open one from 80rem:
selecting another swaps it in, and closing the panel leaves it selected; below 80rem, where the
panel covers the list, selecting only selects, and the backlog's ID or the board's **Open
ERP-TA-7** opens it (DL-431, DL-432). **Export CSV** on the board downloads what it shows.

**New task**, in the Tasks header on both tabs for those who may create tasks (members and up),
opens the create dialog: Title (required), Type (the project type's types, a bug a "Defect" on an
ERP project), Description, Priority (Medium), and Requirement (none, or any in the project, for
those who may read requirements); no assignee, which is set on the task (DL-434). **Open as a full
page** carries what was typed to `…/tasks/new`, whose Cancel goes back to where the dialog was
opened. The form can be filled while the requirements load; a failed load says so at the
Requirement field, with Try again. Created, the task opens in the side panel on the tab it came
from, selected and scrolled to, the list reloaded with it and its search and filters cleared (a
new task may not match them); from the full page, Back goes to where the user was. A requirement's **Add task** (on its page and in the requirements side panel) opens the
same dialog with that requirement chosen and named under its title, and the task opens in the
backlog. A requirement deleted
meanwhile says so on the Requirement field, which goes back to none.

**Timeline**, in the sidebar under the project after Tasks (`/<organization>/projects/<KEY>/timeline`),
lists its phases in the project's order, for anyone who may read its content (DL-199, DL-444).
Members and admins get **New phase** and each phase's **⋯ More actions** (none in an archived
project). Phases may overlap, so several can be Active at once; their dates and baselines are
each optional, and only an end before its start is refused. Moving a phase changes its place for
everyone; there is no undo, but it can be moved back. A phase that any task is in, one in the
Trash included, can't be deleted: move those tasks to another phase (or none) from each task's
Edit first; a task in the Trash has to be restored to change it. Giving a phase a start or an end
date ticks the project's **Compile your plan** step (DL-354) on the project home's Get started
checklist. Hiding that checklist (**Hide checklist**, on the home) hides it for every admin of the project;
**Show Get started** in Settings, shown only while it's hidden, brings it back for them all. Once
every step is ticked it's gone for good, whether hidden or not. The home's **Current phase** is the
first phase marked Active in the Timeline's order: marking an earlier phase Active makes it the
current one (DL-449).

**Workstreams**, in the sidebar under the project after Timeline
(`/<organization>/projects/<KEY>/workstreams`), lists its active workstreams in the project's
order, for anyone who may read its content (DL-348, DL-444); **Show archived** adds the archived
ones and stays in the page's address. Members and admins get **New workstream** and each row's
**⋯ More actions** (none in an archived project). The lead picker offers the project's active
members; removing someone from the project clears them as lead of each workstream they led.
Archiving takes effect at once, with no confirm, since its message's **Undo** (until your next
action) or Unarchive undoes it; an archived workstream
stays on the tasks that have it but isn't offered in a task's Workstream field. With the archived
hidden, a move places the workstream beside the neighbor shown, so an archived one may sit between
them in the full order.

**Activity**, in the sidebar under the project after Workstreams
(`/<organization>/projects/<KEY>/activity`), lists every change logged in the project, newest
first, for anyone who may read its content (an export-controlled project's inherited admins may
not; design-doc §10, DL-416). An entry's names are read when the page loads, so a person removed
from the project, or deactivated, is still named. A requirement's or task's ID opens its page; a
deleted one isn't linked until it's restored from the Trash. An approval request's entries name
its requirement. Not everything is logged: a task's title, description, type, time taken, and
subtasks, a requirement's content (its revisions are on the requirement), workstreams, and
membership changes leave no entry, except that removing the project's lead from it logs the
project's lead cleared. The Date filter compares the change's day in UTC (DL-446): its
From and To are inclusive, so From and To on the same day show that day's changes, and a change
made on a Monday evening west of UTC may count as Tuesday. Person's System is the changes an app
command made, with no person behind them.

**Members**, in the sidebar under the project (`/<organization>/projects/<KEY>/members`), lists
its active members and their roles (Admin, Member, Viewer); anyone on the project can see it. The
project's admins (and organization owners and admins, workspace owners and admins, and system
admins) can also:

- **Show deactivated**, last in the filter bar (which also has **Search people** and the
  **Role** filter, as on the workspace's lists): deactivated members are listed too, each marked
  **Deactivated**. An archived project's list has no **Show deactivated**: it shows its active
  members only.

- **Add member**: the dialog starts on its title; the list of the organization's members and the
  workspace's staff opens as soon as you move into the field. Type a name, email, or username to
  narrow it, choose one, and give them a role (**Member** to start).
- **Add by email**: works as **Add person** does under workspace administration (the email
  first, then either an existing account or a new one with a temporary password, shown once),
  the role **Member** to start.
  An account from outside the organization is added only after you confirm adding them to the
  organization too, as a member.
- On an export-controlled project, every add first asks you to check that the person is
  authorized for export-controlled data.
- A row offers **Change role** and **Remove from project**. A project has no last-admin rule:
  its admins may change or remove any role, their own included. Removing the lead leaves the
  project with no lead. Removing someone who can then no longer see the project's content hands
  their undecided approvals to whoever requested each one, if that person is still a project
  admin.
- **Access review**, at the top beside the add buttons, opens the project's access review
  (`/<organization>/projects/<KEY>/access`): everyone who can open the project, with their
  **Project role** (**Admin (inherited)** for someone with none who administers it through a role
  above it), **Access through** (the role, or the admin role above it), and, on an
  export-controlled project, whether they reach its content or only its management. A
  deactivated person's row is muted, **· Deactivated** after the name.

**Settings**, in the sidebar under the project, is there if you may change any of its settings
(`/<organization>/projects/<KEY>/settings`). Each part shows only if you may use it:

- **Details** (project admins): name, description, type (it changes labels and recommended
  modules, never data or the modules on), status (for information only), lead, and modules,
  then **Save settings**. The lead is one of the project's active members, or **No lead**, which
  is flagged. A deactivated lead stays the lead, marked "Deactivated", until you name someone
  else. **Modules**, shown once a module is built (DL-402), is one line, the modules turned on
  ("None turned on" if none) and **Edit**, until you open it (it opens by itself to show an
  error); a module that isn't built yet is greyed out, with "Not available yet". Turning off
  a module that holds data, or one recommended for the type, warns you what will be hidden;
  nothing is deleted, and turning it back on brings everything back.
- **Restriction** (project admins): the level and categories, then **Save restriction** (a
  primary button, as **Save settings** is). Export
  control isn't offered here; a project is made export-controlled only through the API, and
  saving keeps it. On an export-controlled project, system, workspace, and organization admins without a membership
  can manage it but not see its content (Requirements and Tasks leave their sidebar, and they and
  Trash say they can't open them), and may only raise its restriction: lowering the level
  or removing a category needs one of its explicit project admins.
- **Danger zone** (organization owners and admins), set apart at the bottom: **Archive
  project**, once confirmed with the red **Archive project** button, makes it read-only for
  everyone until **Unarchive project**. Nothing is deleted.

Each save sends only what you changed, so it never undoes a change someone else made to another
field since you opened the page.

Anyone else who opens a project's **Settings** or **Access review** is told the page is for the
project's admins, and to ask one of them.

## Account settings

Open the menu with your name and choose **Account settings**.

- **Profile:** change your name or username, then **Save profile**. A username someone else has
  is refused with a message under the field. Your email is shown but can't be changed here; ask
  an administrator.
- **Appearance:** choose **System** (follow your device), **Light**, or **Dark**. It applies at
  once and is remembered in this browser.
- **Password:** **Change password** opens its own page (`/account/password`): enter your current
  password and a new one, then **Change password**. Changing it signs you out everywhere else.
- **Sessions:** every browser you're signed in on, by its browser and system ("Firefox on
  Windows", or "Unknown device" when it can't tell), with **This session** on the one you're
  using, when each signed in, and when it was last active (**Active now** for this one).
  **Sign out other sessions** signs out every one but this, and says "Your other sessions are
  signed out."; with no others, it says "You have no other sessions."
- **Saved filters:** your saved filters, by project, then list (Name, Project, List), each row's
  **⋯** with **Rename** (a name already used on that list is refused at the field) and **Delete**
  (after a confirmation, gone for good). With none, it says how to save one. A filter of a
  project you can no longer open isn't listed; it comes back if you're added again. The filter
  bar's **Manage saved filters** opens this page with focus on this section.

A project's **Requirements**, **Tasks** (the backlog and the board share one set), **Activity**,
and **Members** lists end their filter bar with **Saved filters** (the org's and workspace's people
lists don't have it). It lists the saved filters for that list; choosing one replaces the bar's
search, filters, and toggle with the saved ones. A filter the list no longer offers (a toggle
saved on the backlog, applied on the board) is dropped, and a saved value the list no longer has
(a workstream deleted since) is treated as in an old link to the list. **Save current filters…** asks for a name and saves the search, the filters, and
the toggle, never the page, the order, or an open item; while nothing is set it stays listed,
saying there is nothing set to save yet. Saved filters are yours alone.

## Documentation

Open the menu with your name and choose **Documentation** to read the guide inside Waterline
(`/docs`). The landing page has the heading **Documentation** and the line "How to plan, track,
and sign off on your projects in Waterline.", then **Start here**, three larger cards (**Welcome
to Waterline**, **Set up a project**, **Review and approve**), then a heading for each group of
pages (**Get started**, **Using Waterline**, **Administration**, **Reference**) with a card for
each page: its title and a line on what it covers, the whole card a link. **Administration** says
it's "For workspace and organization owners and admins."; everyone can read it.

While you're in Documentation, the sidebar shows **My work**, then **Documentation** (the landing
page), then each group's pages, the one you're reading marked.

A page (`/docs/<page>`, e.g. `/docs/requirements`) shows the trail **Documentation › <page>**,
the group's name above its title, and a line on what it covers. **On this page** lists its
sections and marks the one you're reading as you scroll; on a wide window it stays beside the
text, on a narrow one it's below it. A section's link (`/docs/requirements#create-a-requirement`)
opens the page at that section and puts the focus on its heading, so you can share it. Links in
the text to other pages open them in Waterline. A page's screenshot shows the screen in the
theme you're using, light or dark, whether it follows your device or you chose it; selecting
it opens it full size in a new tab. Callouts are a green **Tip**, a blue **Note**, and a red
**Warning**. At the bottom, **Previous** and **Next** go to the
pages before and after it in the sidebar's order (the first page has no Previous, the last no
Next). A page that doesn't exist shows "Page not found". An old link to a section of the former
single-page guide (`/docs#docs-account-settings`) opens the landing page.

## Choosing a password

Wherever you choose a new password, the requirements are listed under the field: at least 8
characters, and not your email, your username, or your current password. Each one is ticked as
you type. If the server refuses the password, the requirement it didn't meet is marked "Not
met:". A password longer than 256 characters is refused with a message under the field.

## Changing a temporary password

When an administrator creates your account or resets your password, the password they give you
is temporary. After signing in with it, you go straight to **Change your password**, and nothing
else opens until you've changed it. Enter the temporary password as your current password, then
a new one that meets the requirements listed under it. Once it's changed you land on **My work**.
**Sign out** on the same page leaves without changing it.

## No access

If you're signed in but no longer belong to any organization or project, you see **No access**,
with your email and a note to ask an administrator to add you. Account settings and **Sign out**
still work.

## Workspace administration

Workspace owners and admins (and system admins) find **Administration** in the account menu, at
the top right. Its pages are listed in the sidebar, under the caption **Workspace administration**, in place of the project selector: **Staff**, **Organizations**,
**Users**, and **Settings** (workspace admins see the settings; owners and system admins change
them). Anyone else who opens these pages is told to ask a workspace owner or admin. Each row's actions are in
its **Actions for …** menu, which lists only what you may do to that person; a list where you
may do nothing to anyone has no actions column. Above each list is its filter bar (DL-419):
**Search people** (or **Search users**) finds people by name, email, or username as you type;
**Add filter** offers **Role** (not on **Users**), which becomes a chip ("Role: Admin, Member")
whose button opens the roles, each applied as you tick it (someone with any of them is listed),
and whose **Remove Role filter** button takes it away; **Clear** undoes the search and the
filters, leaving **Show deactivated** as it is (DL-420). All of it is in the address, so a link or a reload opens the same
list. A search or filter that matches no one says so ("No people match “zed”", or "No people
match these filters"), with **Clear filters**, which does what **Clear** does and puts you back in
the search field. **Staff**,
**Users**, and an organization's **Members** list active people only: select **Show
deactivated**, last in the filter bar, to include deactivated people: on **Staff** and **Members** each
such row's text is muted and **· Deactivated** follows the name; on **Users** the **Status**
column says **Deactivated**. The columns keep their widths. That's
how you find someone to reactivate. A list with only deactivated people shows as empty ("No
staff yet"), with a pointer to **Show deactivated**.

- **Staff** lists the workspace's staff and their roles. **Add person** asks for the email and
  the role first, and, when you press **Continue**, tells you if it isn't an email address. If the email already has an account, you
  confirm adding that person (you're shown only the email). If not, you create the account: the
  email, which you can still correct there (a changed email is checked again, and if it turns out
  to have an account you're asked to confirm adding that person instead), name, username
  (suggested from the name; you're told if it's taken), and a temporary password, generated for
  you, which you can replace. Once it's
  saved, the password is shown once: copy it and give it to the person, who must change it when
  they first sign in. From a row you can **Change role** (stepping down yourself included) and
  **Remove from staff**, which by default also removes them from the workspace's projects; clear
  the box to let them keep those projects. The last owner can't step down or leave until you
  choose who becomes owner: Waterline asks for that person when it happens. A role change or
  removal that leaves someone unable to see a project's content hands their undecided approvals
  there to whoever requested each one, if that person is still a project admin.
- **Organizations** lists the workspace's organizations, each with its slug, its number of
  **Projects** (the archived left out), **Members** (active accounts), and **Owners** (**None**
  if it has none). **Create organization** asks for its
  name, its slug (used in its web addresses; you're told if it's taken), and its first owner: an
  existing person, searched among the workspace's active people, or a new account with a
  temporary password, shown once.
- **Users** lists everyone in the workspace. **Role** shows their workspace role (**Owner**,
  **Admin**, or **Member**) and **System admin** for system admins (**Owner, System admin**;
  granted outside the app, so you can read it but not change it), then each organization they
  belong to, with their role there and how many of its projects they're on, archived ones included (**Acme Manufacturing
  · Admin · 2 projects**, the role left out when they're on its projects alone); someone with
  none of these shows **User**. System admins with no workspace role are listed last. **Status** shows **Active** or
  **Deactivated**.
- **Settings** renames the workspace and changes its slug (workspace owners and system admins).

**Account actions.** Where your role covers someone (the rank rule: you can act on people at your
level or below, everywhere they belong), their row offers **Edit details** (email, name, and
username; changing the email signs them out everywhere), **Reset password** (a new temporary
password, shown once), **Sign out everywhere**, and **Deactivate** (they're signed out and can't
sign in until reactivated; their work stays, and their undecided approvals go to whoever
requested each one, if that person is still a project admin). Once deactivated, they leave the
list unless **Show deactivated** is selected, where they show **Deactivated** in the Status column and are
offered **Reactivate** instead. The last active owner, or the last system admin, can't be
deactivated.

**Access review.** A person's row offers **Access review** to those who may see it: their
**Role** as the users list shows it (**None** with neither), then every organization and
project they can reach, and **Access through** (their role, or a role above it), and, for each
export-controlled project, whether they reach its content or only its management (the **Access**
column shows only when one of their projects is export-controlled).

## Organization administration

Organization owners and admins (and workspace owners and admins, in every organization) find
the organization's pages in the organization menu, the organization's name in the header (switch
organizations first to administer another). They're listed in the sidebar, under the caption
**Organization** and the organization's name, in place of the project selector: **Overview**,
**Members**, and **Settings**. Anyone else who opens these pages
is told to ask the organization's owners or admins.

- **Overview** (`/<organization>/overview`) shows the organization's slug under its title, and
  its projects with their key, type, status, and lead ("No lead" if there's none); each
  project's name opens its settings. Archived projects are listed below, under **Archived
  projects**, each marked **Archived** in place of its status; open one's settings to unarchive
  it.

- **Members** lists the organization's members and their roles (Owner, Admin, Member). It works
  as **Staff** does under workspace administration: **Add person** asks for the email and the role first,
  then either confirms an existing account or creates one with a temporary password, shown once.
  That last step also offers **Also add to projects** (the confirm step's question says "You can
  also add them to some of the organization's projects, below."): the organization's projects that
  aren't archived (the first 200 by name), each a checkbox; a chosen one gets **Role on
  Payments** (Member to start) and, on an export-controlled project, its own box, "I confirm this
  person is authorized for Payments's export-controlled data.", without which **Add person** (or
  **Create account**) waits, saying "Confirm each export-controlled project to continue." Going
  **Back** keeps the projects chosen and clears their boxes. The add is all or nothing: the person
  joins the organization and every chosen project, or none of them, and the page says "… added to
  Acme Manufacturing and 2 projects." If the projects can't load, the step says so, with **Try
  again**; if a project changed since (archived, gone, or export control turned on), the add is
  refused and the list loads again, the step saying what changed ("Payments is no longer offered,
  so it was removed from your choices.", or "… is now export-controlled: confirm it in the list."; the note goes once you change the
  choices). After
  a new account, the step that shows its password says "… is added to Acme Manufacturing and 2
  projects." A row offers **Change role** and **Remove from organization**, which by default also removes the
  person from the organization's projects (a role change or removal that leaves someone unable
  to see a project's content hands their undecided approvals there to whoever requested each
  one, as for staff); and the last owner can't step down or leave until you choose who becomes
  owner. Only owners (and workspace owners and admins, and system admins)
  grant, change, or remove the owner and admin roles. Rows also offer the account actions and the
  access review your role covers (see "Account actions" and "Access review" above).
- **Settings** renames the organization and changes its slug, which is in its web addresses
  (organization owners and workspace admins; organization admins see the values). After a slug
  change the page moves to its new address; links to the organization's own pages with the old
  slug no longer open, while links to its projects still go to the project.

## System status

`/status` shows whether Waterline is working, without signing in: "The API and database are
up." when everything is fine, or what's wrong (the database is unavailable, or the server can't
be reached) with a **Check again** button.

Any address Waterline doesn't know shows a "Page not found" page with links to My work and to
the system status.

## Light and dark

Waterline follows your device's light or dark setting. To choose one yourself, open
**Account settings** and pick **Light** or **Dark** under **Appearance**; **System** goes back
to following your device. The choice is remembered in this browser.
