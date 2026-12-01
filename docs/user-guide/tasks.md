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
cancelled, in the project's order. To see those too, turn on **Show done and cancelled**.

Search by title, or choose **Add filter** to narrow the list by **Status**, **Type**,
**Priority**, **Assignee**, **Reviewer**, **Workstream**, **Phase**, or **Requirement**. For a
person, choose **Me** or add anyone on the project with **Add a person**; **Is empty** finds the
tasks with no one (or nothing) set, such as the unassigned ones, and **Is none of** keeps them. **Order** sorts the list by priority, due date, ID, or last update; choose
**Manual** to go back to the project's order.

Select a task to read it in a side panel beside the list. On a smaller screen, where the panel
covers the list, selecting a task only selects it: select its ID to read it.

## See the board

Choose **Board** above the list to see the tasks in a column for each status, To do to Done;
cancelled tasks are left off. Switching between the backlog and the board keeps your search and
filters; the backlog's own Status filter, order, and **Show done and cancelled** stay with the
backlog.

To change a task's status, drag its card to another column. You can also select a card (click
it, or press Enter or Space) and choose **Change status**, or **Move** to change its place in its
column. If you can't make that change, for example moving someone else's task to Done, the card
stays where it was and a message says why. Selecting a card also opens it beside the board; on a
smaller screen, choose **Open**.

## Read and change a task

Select a task to read it beside the list, or choose **Open full page** to give it a page of its
own. You see everything about it: its type, priority, who it's assigned to and who reviews it,
the requirement it delivers (or **No requirement**), its dates, its estimate and the time taken,
and its description.

Select **Edit** to change its **Title**, **Type**, **Priority**, **Severity** (for a defect), or
**Description**, then **Save**. To move it along, choose **Change status**: it lists only the
statuses you can move it to. **Copy branch name** copies a branch name for the task to paste into
git.

> [!WARNING]
> If someone else saved the task while you were editing, your save is refused. Copy what you
> typed before you reload, or it's lost.

## Add a task

Choose **New task** above the list or the board. Give it a **Title**, and choose its **Type**,
**Priority**, and the **Requirement** it delivers, if any; describe it if that helps. **Open as a
full page** gives you more room, keeping what you typed. Select **Create task**: it opens beside
the list. Its assignee is set on the task once it's created.

You can also add a task from a requirement: open the requirement and choose **Add task**. The
requirement is filled in for you, and the new task opens in the backlog.

## Put the tasks in order

In **Manual** order, select a task's row and choose **Move**: to the top, up, down, to the bottom,
or after another task. You can also drag a row by its handle. Sorted any other way, the order
can't change: choose **Manual** first.

> [!TIP]
> A filtered list still moves: a task goes next to the task you place it beside, in the project's
> one order.

## Export the list

**Export CSV** saves the list as it's searched, filtered, and sorted, as a file you can open in a
spreadsheet.

## Who can do this

| Who | Can |
|---|---|
| Project admins and members | See the backlog and the board, add and edit tasks, put them in order, and change their status |
| Viewers | See the backlog and the board |
