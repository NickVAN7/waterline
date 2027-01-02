---
title: Requirements
group: Using Waterline
order: 3
description: Write requirements, arrange them in a tree, edit them, and follow their history.
---

**Requirements** describe what a project has to deliver. Each one has an ID like
`PORTAL-RQ-7`, a status, a priority, and a description with its acceptance criteria. They sit in
a tree, so a large requirement can be broken into smaller ones under it.

## Browse the tree

Open **Requirements** in the project's sidebar. The tree starts with only the top-level
requirements showing: open a branch with its arrow. The count under the tree says how many there
are, and how many are showing. To open everything under one requirement at
once, select its row and choose **Expand requirement**, which shows when there is something under it. A requirement with a pending approval
request shows **Awaiting approval** with its status, in the tree and on the requirement itself.

> [!TIP]
> ++→++ opens a selected row's branch and ++←++ closes it.

## Filter and export the tree

Choose **Add filter** to narrow the tree by **Status**, **Priority**, **Workstream**,
**Reporter**, **Approval** (for example, **Awaiting approval**), or **Tasks**, then the value you
want. To add another value, select the filter beside **Add filter**. For **Workstream**, **None** finds the requirements without one, and **Tasks: None**
finds those no task covers yet.

The tree then becomes a list of the matching requirements only. Under each title, the
requirements above it are named in small text, so you can see where it sits. Moving and **Expand
requirement** are off while the tree is filtered. Select a requirement's ID to read it in the
panel while the list stays filtered. **Clear** brings back the whole tree, and a requirement whose
row you selected first stays selected, opened to where it sits, so you can move it.

**Export CSV** saves the requirements the tree shows, as filtered, as a file you can open in a
spreadsheet. Parents shown only for context are left out. When the project or a row in the file is restricted, the
file's name ends with the strictest level, such as **confidential**.

## Create a requirement

1. Select **New requirement** at the top of the page.
2. Give it a **Title**, then pick its **Priority** and **Parent**: type part of
   the parent's ID or title to find it.
3. Fill in the **Description**. It starts from your project type's template, which includes an
   **Acceptance Criteria** heading: write the criteria as a numbered list. **Preview** shows how
   it will read. A requirement's or task's ID in the text, like `PORTAL-RQ-7` or `PORTAL-TA-3`,
   becomes a link to it; to keep one as plain text, put it in backticks. Links in **Preview** open
   in a new tab, so what you've typed stays.
4. Select **Create requirement**.

New requirements start as **Draft**, at the bottom of their level.

## Open and edit a requirement

Select a requirement's ID in the tree to open it in a side panel. On a wide window you can keep
working in the tree while it's open, and open other requirements from it. The icons at the top
of the panel name themselves when you point at them: **Open full page** gives the requirement a
page of its own, and **Copy link** copies its address to share. Beside the title, **Change status**
sets where it stands, and **Actions** (≡) holds what else you can do with it. Its priority and
who reported it are on one line at the top; **More details** opens its parent and restriction.

![A project's requirements as a tree, with one requirement open in a panel beside it showing its status, details, and description.](images/requirement-panel.webp)

Select **Actions**, then **Edit**, to change the **Title**, **Description**, or **Priority**. Add
a **Change note** if it helps, and select **Save**. A project admin can also change the
**Reporter** to someone who can work on the project's requirements. A changed title or
description is saved as a new revision.

> [!WARNING]
> If someone else saved the requirement while you were editing, your save is refused. Copy what
> you typed before you reload, or it's lost.

**Add task** creates a task that delivers this requirement; see [Tasks](/docs/tasks).

## Change its status or restriction

**Change status** sets where the requirement stands, such as **In progress** or
**Deferred**. Its current status is marked **(current)**. It becomes **Approved** only through an
approval, as the menu says.

A requirement can be restricted more tightly than its project: under **Actions**, choose
**Change restriction…** and pick its level. Anyone who edits requirements can
raise a restriction; only the project's admins can lower it, and never below the project's own.

## Get it approved

Project admins ask the right people to sign off on the requirement from its **Approval** section.
See [Approvals](/docs/approvals) for how a request works and how to decide on one.

## See what changed

**History** lists changes such as the status, priority, and restriction, who made each, and
when, including each approval request: when approval was requested, approved, rejected, or
cancelled, and when an approver was replaced. Edits to the title or description are revisions.

**Revisions** lists the saved versions of the title and description; select **Compare
revisions** to see what changed between any two.

**Tasks** lists the tasks that deliver it, with their status and who's on each, and how many are
done. In the tree, the **Tasks** column shows the same count for each requirement, leaving out
cancelled tasks.

## Move or delete a requirement

Select a row and open its **Move** menu to move the requirement up or down among its neighbors, or
**Move to…** to give it a new parent. Its children move with it.

To delete a requirement, open it, then **Actions** and **Delete…**. It goes to the
project's [Trash](/docs/trash), where it can be restored. If tasks deliver it, choose whether to
keep them, without a requirement, or delete them too; restoring the requirement doesn't bring
deleted tasks back, or link kept ones again.

## Who can do this

| Action | Who can do this |
|---|---|
| See requirements | Anyone who can see the project's content |
| Create, edit, move, or change status | Project members and admins |
| Raise or lower a restriction | Members raise it; project admins raise or lower it |
| Request approval, or approve by hand | Project admins |
| Delete | Its reporter, until it's first approved, and project admins |
