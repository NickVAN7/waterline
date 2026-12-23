---
title: Trash
group: Using Waterline
order: 7
description: Delete a requirement, and bring a deleted requirement or task back.
---

Deleting a requirement or a task moves it to its project's Trash, where it can be restored.
Nothing is removed from the Trash automatically.

![A project's Trash, listing deleted requirements with who deleted them and when, each with a Restore button.](images/trash.webp)

## Delete a requirement

Open the requirement, then **Actions** and **Delete…**. If it has children, choose whether
they move up to its parent or go to the Trash with it. Any pending approval request on it is
cancelled.

## Restore a requirement

On the project's **Requirements** page, select **Trash** at the top, or open the **Trash** tab
under the project's **Settings**. It lists deleted requirements, and **Type** above the list
filters them by type. Find the requirement and select
**Restore**. The children deleted with it come back too.

| Who | Sees and restores |
|---|---|
| Project admins | Everything in the Trash |
| Members | The never-approved requirements they reported |

> [!NOTE]
> Restoring a requirement doesn't bring back an approval request that was cancelled when it was
> deleted. Request approval again if you need one.

## Restore a task

Open the **Trash** tab under the project's **Settings**, and choose **Task** in **Type** to list
deleted tasks. Project admins see them all, and members see the tasks they reported. Find the
task and select **Restore**.
