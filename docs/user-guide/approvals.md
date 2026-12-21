---
title: Approvals
group: Using Waterline
order: 5
description: Ask for a requirement's sign-off, and approve or reject one you've been asked to review.
---

An approval records that the people who own a requirement agree with it. Each request is for one
revision of the requirement, and every approver named must approve it.

![A requirement's Approval section: a pending request for revision 1, who requested it and when, and its approver not yet decided.](images/approval.webp)

## Request approval

Project admins request approval from a requirement's **Approval** section:

1. Select **Request approval**.
2. Under **Add an approver**, search for each approver by name or email and select them. Anyone
   added by mistake has a **Remove** button. Add a **Note** if it helps them.
3. Select **Request approval**.

If the description has no **Acceptance Criteria** heading, Waterline warns you before you request
approval or approve by hand. You can still go ahead.

A **Rejected** requirement can't be sent for approval or approved by hand until its status
changes, though a request already pending on it can still be decided or cancelled. Only one
request can be pending at a time. If the requirement changes while it's pending, the approvers
still decide on the revision you asked about; to have them review the latest, cancel and request
again.

## Approve or reject

When you're asked to approve, the request shows on [My work](/docs/my-work), whatever your role.
Open it to see the revision under approval and, if it was approved before, what changed since,
and the tasks that deliver it: open a task to see its subtasks.

Add a **Comment** if you like, then select **Approve** or **Reject**. Your decision is final, and the
requester and the other approvers see your comment. One rejection ends the whole request.

Once everyone has approved, the revision is recorded as approved, and a **Draft** requirement becomes
**Approved**.

## Other approval actions

| Action | Who can do this |
|---|---|
| Request approval, or re-open it on an approved requirement | Project admins |
| Cancel a pending request | Project admins |
| Approve by hand, to record a sign-off made outside Waterline | Project admins |
| Approve or reject | The approvers named |

> [!NOTE]
> If an approver loses access to the project, their place goes to the person who asked, when
> that person is still a project admin.
