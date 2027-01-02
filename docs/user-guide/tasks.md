---
title: Tasks
group: Using Waterline
order: 4
description: See a project's tasks in its backlog and on its board, order them, and find the one you need.
---

**Tasks** are the work that delivers a project. Each one has an ID like `PORTAL-TA-12`, a type, a
status, a priority, and an assignee. A project's tasks have one order, the backlog's, which says
what comes next.

## Browse the backlog

Open **Tasks** in the project's sidebar. The **Backlog** lists the tasks that aren't done or
cancelled, in the project's order. To see those too, open **List settings** (**⋯**, at the right
of the filters) and choose **Show done and cancelled**.

Search by title, or choose **Add filter** to narrow the list by **Status**, **Type**,
**Priority**, **Assignee**, **Reviewer**, **Workstream**, **Phase**, or **Requirement**. For a
person, choose **Me** or add anyone on the project with **Add a person**. Select a
filter you've added to choose another value too: it shows the tasks that match any of them. **None**, first in the list, finds the tasks with no one
(or nothing) set, such as the unassigned ones.

To sort the list, choose **Add filter**, then a field under **Sort by**: priority, due date, ID,
last update, status, title, or assignee. The sort shows as a chip beside the filters: open it to
change the field or the direction, or remove it to go back to the project's order. You can also
select a column's heading: once to sort by it, again for the other direction, and a third time to
go back. **Clear** removes the sort with the search and the filters.

To use the same filters again, choose **Add filter**, then **Save current filters…** under
**Saved filters**, and give them a name; the sort is saved with them. Next time, pick that name
from the same group. The requirements, activity, and members lists have the same group; rename or
delete saved filters in your account settings.

Select a task to read it in a side panel beside the list. On a smaller screen, where the panel
covers the list, selecting a task only selects it: select its ID to read it.

## See the board

Choose **Board** above the list to see the tasks in a column for each status, To do to Done;
cancelled tasks are left off. Switching between the backlog and the board keeps your search and
filters; the backlog's own Status filter, order, and **Show done and cancelled** stay with the
backlog.

To change a task's status, drag its card to another column, or open it and choose the status
from **Change status**. Drag a card up or down its column to change its place. If you can't make that
change, for example moving someone else's task to Done, the card stays where it was and a message
says it couldn't be moved. If the board changed since you loaded it, it reloads and asks you to
move the task again. Selecting a card (click it, or press Enter or Space) opens it beside the
board; on a smaller screen, choose **Open** once it's selected.

## Read and change a task

Select a task to read it beside the list, or choose **Open full page** (an icon at the top of the
panel, like **Copy link**) to give it a page of its own. **Change status** and the **Actions** menu (≡)
are beside its title. Its type,
priority, assignee, and phase are on one line at the top. **More details** opens the rest, in
three groups:

- **Overview**: a defect's severity, the requirement it delivers or **No requirement** (one in
  the trash marked **Deleted**), and its restriction.
- **People**: who reviews it and who reported it.
- **Planning**: its workstream, dates, estimate, and time taken.

The description comes after them. A requirement's or task's ID in a description links to it.

Select **Actions**, then **Edit**, to change its **Title**, **Type**, **Priority**,
**Assignee**, **Reviewer**, **Requirement**, **Phase**, **Workstream**, **Start date**, **Due
date**, **Estimate**, **Time taken**, **Severity** (for a defect), or **Description**, then
**Save**. A project admin can change the **Reporter** too. Each field is in the group its value
was in. Type a date, or pick it from the calendar beside it; leave a field empty to clear it. The
assignee, the reviewer, and the reporter are people who can change the project's tasks.

To move the task along, select **Change status**, which lists only the statuses you can move it to. To
change who may see it as restricted, choose **Actions**, then **Change restriction…**. Members can
raise a task's restriction; only the project's admins can lower it, and never below the project's
own.

> [!WARNING]
> If someone else saved the task while you were editing, your save is refused. Copy what you
> typed before you reload, or it's lost.

## Break a task into subtasks

Under a task's description, **Subtasks** is its checklist, with how many are done. Type a title
in **New subtask** and press Enter (or **Add**); the field stays ready for the next one. Tick a
subtask's box when it's done. Its **⋯** menu renames it, adds or edits its description, moves it
up or down the list, or deletes it, for good.

A subtask's description shows its first line under the title. Select **Show more** to read the rest.

**History**, below the subtasks, lists who changed the task and when: its status, people,
dates, and the rest. Changes to its title, description, type, time taken, and subtasks aren't
listed.

## Add a task

Choose **New task** above the list or the board. Give it a **Title**, and choose its **Type**,
**Priority**, and the **Requirement** it delivers, if any: type part of its ID or title to find it.
Describe the task if that helps. **Open as a full page** gives you more room and keeps what you
typed. Select **Create task**, and it opens beside the list. Its assignee is set on the task once
it's created.

You can also add a task from a requirement: open the requirement and choose **Add task**. The
requirement is filled in for you, and the new task opens in the backlog.

## Delete a task

Open the task, then **Actions** and **Delete…**. It moves to the project's Trash with its
subtasks, where it can be restored.

## Put the tasks in order

In the project's order, with no sort, select a task's row and choose **Move**: to the top, up,
down, to the bottom, or after another task. You can also drag a row by its handle. While the list
is sorted, the order can't change: remove the sort first. If the list changed since you loaded
it, it reloads to show the latest: move the task again if you still need to.

> [!TIP]
> A filtered list still moves: a task goes next to the task you place it beside, in the project's
> one order.

## Export the list

**Export CSV** saves the list as it's searched, filtered, and sorted, as a file you can open in a
spreadsheet. When the project or a row in the file is restricted, the
file's name ends with the strictest level, such as **confidential**.

## Who can do this

| Who | Can |
|---|---|
| Viewers | See the backlog and the board |
| Project admins and members | See the backlog and the board, add and edit tasks and their subtasks, put them in order, change their status, raise a task's restriction, and delete the tasks they reported |
| Project admins | What members can, lower a task's restriction, and delete any task |
