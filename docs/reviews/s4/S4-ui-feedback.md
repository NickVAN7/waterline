# UI Feedback for Waterline

## General / User Account

### Overall things to address
- Pages with tabs need to be more uniform and more distinguished - The tabs on "Tasks" looks better, but the tabs on Project settings don't. It should be obvious that there is a tab there and which one is selected. Let's make them uniform across the app - this should go forward as tabbed areas are added on other pages.

### Sign In screen
- None

### Home/My Work
- Let's make the entire project row clickable, not just the project name.
- this will need some more tweaking as the amount of information that's shown grows.

### Account Dropdown
- None

### Organization Dropdown
- In the organization menu dropdown, when "Acme Manufacturing" or "Globex Retail" are selected/highlighted, you cannot see the full highlight - it's cutoff.
- It's not clear which organization is selected. And it's also not clear that the "Overview", "Members", "Settings" belong to the selected org. It can be selected like the page is selected on the project sidebar.

### User Account settings
- I like the greyed-out the "Save profile". Can we make the "No changes to save" text only show when the "Save profile" button is hovered, and also for screen readers? Most users will be able to infer the reason why it's greyed out.
- When on the User Account settings page, the selected project should be de-selected.
- Let's make the user's email appear the same as the Name/Username. But editing the text box should be disabled.

### Documentation
- Was each Documentation page run through the humanizer? There are still some issues with the AI-slop on these pages. Do you need to know exacly what im talking about?
- For the sections on the documentation sidebar, let's set them to expanded by default. The new behavior is good, but it's hard to look ahead and see what other pages are there using the sidebar.


## Workspace

### Workspace Admin settings
- I like the greyed-out the "Save settings". Can we make the "No changes to save" text only show when the "Save settings" button is hovered, and also for screen readers? Most users will be able to infer the reason why it's greyed out.

### Workspace Organizations page
- Why is the 'Owners' column left-justified? It looks weird to be right up against the 'Members' column. At least center it to the space.

### Workspace Staff page
- Way too much space below header and search box filter.

### Workspace Users page
- Way too much space below header and search box.
- What happened to the Add member button? I see it on the Staff page, but there isn't a way to add a user/member from the Users page.


## Organization

### Organization Overview
- None

### Organization Settings
- I like the greyed-out the "Save settings". Can we make the "No changes to save" text only show when the "Save settings" button is hovered, and also for screen readers? Most users will be able to infer the reason why it's greyed out.

### Organization Members
- None

### Add a person form (organization)
- There is a bug with this new form workflow: When you enter a email on the first form that already has membership to this org, the second box pops up and you can select project to add them to, then when you click "Add member", it takes you back to the original form with an error that says "This person is already a member."
  - Sub question, does the list on the second pop up only show the projects that the person is NOT a member of?


## Project

### Project overview screen (All Projects)
- None

### Project Dropdown
- There needs to be more to distinguish between all projects and 'favorited' projects in the dropdown.

### Project settings
- Do the Categories currently do anything to the project? If they're not used, let's hide them until they're important.

### Project members
- There is way too much space between the Tabs and the filter search bar, and between the filter search bar and the table.

### Add a member form (Projects)
- When you click on the "Add a current acme member" button, there is no way to go back - is there a better way to do this workflow?

### Access review screen
- None


## Requirements

### Project's requirements
- Let's move the "Saved filters" dropdown within the "Add filter" dropdown. It can be a section at the bottom of that list.
- The hint "Select a requirement to expand or move it." takes up a lot of space on the page, is it needed?
- When an option of the filter is selected, it should close the filter menu instead of keeping it open. Until a better version for multiple selection is implemented, selecting one filter value should "submit" the filter, and then the user could go back to add another.
-

### Requirements pop out sidebar/full page
- The three small buttons (pop-out, link, close) should be at the very top of the side bar and in the same line as the ID/status.
- The hamburger menu button and the "Add task" button should be on the same line as the Requirement title.
- We should better distinguish the tabs on the bottom section - can make the title text a little bigger, and distinguish between the tabs.
- The hint text in the "Approval" section should show as a hint and be enabled/disabled based on the status of the Requirement.
- Within the hamburger menu, I don't like how the status' are indented to show the check mark. Is there a way to do this better? Maybe we can add a "Update status" field that would drop down or select another status?


## Tasks

### Project's Task General
- None

### Project's Task Backlog
- The 'move' hamburger icons on the left of each row should be larger and more pronouced.
- The '...' button on the filter bar should be all the way to the right.
- The options on the filter dropdown need to be better distinguished. Especially the "Sort by" section and "Saved filters" section.

### Project's Task Board
- None

### Task's pop out sidebar/full page
- The three small buttons (pop-out, link, close) should be at the very top of the side bar and in the same line as the ID/status.
- The hamburger menu button should be on the same line as the Task title.
- Let's still condense the spacing of the information within the "More details" section.
- I still don't love the Subtasks implementation here... what other ways could we do this?


## Timeline

### Project's Timeline General
- The "Timeline" page isn't actually a timeline... Confirming that we have plans to add a actual timeline (gannt chart) to this page?  Even a linear 'timeline' would be beneficial.
- The order is just trivial... we should add an alert if the order doesn't match with the dates - A lower phase shouldn't have a start date before one above it? End date is less imporant.


## Workstreams

### Project's Workstreams General
- This page is kind of trivial and bare... confirming we have plans to add to this page?


## Activity

### Project's activity page
- None


## Trash page
- None
