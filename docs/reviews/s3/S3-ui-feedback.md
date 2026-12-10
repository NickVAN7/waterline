# UI Feedback for Waterline

## General / User Account

### Overall things to address
- There needs to be more distinguishing between sections on pages - it appears as a wall of text. There could be a number of solutions to this - larger headers, more columns, horizontal sections, horizontal dividers, less space between headers and hint text, etc.
- This could be included with the above bullet, but there is too much space between header text and hint text, and there are instances of hint text that are absolutely not needed.
- Clicking on the "My work" button from another page should de-select the selected project from the sidebar.

### Sign In screen
- Still a lot of space beneath header/required note.

### Home/My Work
- I don't love the look of this page... The text in the 4 tiles at the top of the page looks jumbled. Let's make the number centered, and move the text to the top as kind of a 'title' of the box.
- I don't like the "Show 1 hidden project" that's below the "Showing 5 of 10". I think we can remove that from the "My work" page. The "All 10 projects" should move up to be next to "Showing 5 of 10", which should now be "Showing 5 of 10 projects".
- I feel like the project names should be highlighted more... what other ways could we do this?

### Account Dropdown
- None

### User Account settings
- Let's grey-out the "Save profile" button unless the Name/Username are changed.
- "Sessions" section can be moved to the bottom. Let's collapse it and allow the user to expand it if they desire.

### Documentation
- We need to run the Documentation pages through the humanizer. It reaks of AI slop.
- For the sections on the documentation sidebar, let's allow them to be minimized/collapsed, and add some more distinction betweeen the section name and the pages.
- For the "Previous" and "Next" links at the bottom of each page, let's update the next page link to look more like a button.


## Workspace

### Workspace Admin settings
- Let's grey-out the "Save settings" button unless the Name/Slug are changed.

### Workspace Organizations page
- Why is the 'Owners' column left-justified? It looks weird to be right up against the 'Members' column. At least center it to the space.

### Workspace Users page
- Way too much space below header and hint text.
- Remove the hint text. It's definitely not needed.
- I don't like the use of the "X Deactivated" tag. Let's mirror what the Org members deactivation does - make the whole row's text lighter, and the status "Deactivated"


## Organization

### Organization Overview
- It should be easier to get here. Maybe add a 'settings' icon next to the Organization on the My work or Whole org's projects page, or allow the Organization title to be clicked.
- We don't need the slug on a new line where it is on this page. If it needs to be included, put it in parenthesis next to the org name.

### Organization Settings
- Let's grey-out the "Save settings" button unless the Name/Slug are changed.

### Organization Members
- None

### Add a person form (organization)
- On the Second form, get rid of the "No account has this email yet. Create one:" line.
- "Also add to projects" should be "Add to projects"
- Instead of adding a line for the Role dropdown, Let's move the Role dropdown to the same line as the Project line.
- Instead of "Add person", it should be "Add member"


## Project

### Project overview screen (All Projects)
- Let's order by status of projects - "Active" > "Planning" > "On Hold" > "Completed" > "Canceled".

### Project Dropdown
- Could we include a section first that includes the user's favorites? The favorites from the "My work" page would just show up in a "Favorites" section.

### Project settings
- This was mentioned in the first item in "Overall things to address" above... but there needs to be more distinction between settings
- Do the Categories currently do anything to the project? If they're not used, let's hide them until they're important.
- Do we need a "Get started" section?

### Project members
- I think we can roll this up under project settings - I cant think of a direct need to have a Activity list in the Project's menu, and it doesn't align with the other items needed (Requirements, Tasks, Timeline, etc.)
- Let's move the "Access review" to the "..." menus. It doesn't need to live on the top bar.

### Add a member form (Projects)
- This should default to adding a new member (add by email), and on the bottom button bar, there should be an option to "Add current 'Org's slug' member".
- Main Form title should be "Add member" and not "Add a person" (when the first item is completed, there will be one main form that's updated depending on which option is chosen)

### Access review screen
- None


## Requirements

### Project's requirements
- Let's move the "Saved filters" dropdown within the "Add filter" dropdown. It can be a section at the bottom of that list.
- "Expand requirement" and "Move..." should be on the same line as the filter dropdown.

### Requirements pop out sidebar/full page
- The three small buttons (pop-out, link, close) should be at the very top of the side bar.
- A lot of space is taken up by the Info section at the top, this needs to be condensed. There's a correct way to do this, verify with me before selecting the method to do this.
- We should better distinguish the tabs on the bottom section.
- The "Approve by Hand" button should be outlined - it currently looks like the spacing is weird there.
- For "History" tab, Let's move the date/time to the same line, to try and condense the list.
- For "Revisions" tab, Let's not show compare revisions by default. I wouldn't show it in this list, but if a user wants to compare, there should be a button at the top of "revisions"
- Also for "Revisions" tab, let's move the date/time to the same line, to try and condense the list. "Compare revision x with revision y" needs to look better, and more condensed.
- The "Approval" section should be enabled/disabled based on the status of the Requirement. I.e. it shouldn't show "Request approval" for a "Rejected" requirement.


## Tasks

### Project's Task General
- Need to make Backlog/Board bigger and distinguish them better. At first glance, you look past them currently.

### Project's Task Backlog
- The 'move' hamburger icons on the left of each row should be larger and more pronouced.
- Task title should be next to ID. Assignee should then be next to the Title.
- Priority values/icons should be consistent - some should not be icons, while some are simple text.
- Let's move the "Saved filters" dropdown within the "Add filter" dropdown. It can be a section at the bottom of that list.
- Remove "select a task to move it" statement.
- Let's move the "show done and cancelled" into a 'additional'/'settings' menu dropdown. this could be useful to have in the future. It will also help clean up that bar.
- There is too much space on the page, between the 'Backlog' tab header and the table.
- The "Order" dropdown doesn't look great, how else can we do this? Could it be rolled into the filter in some way? Otherwise, the orders don't make a ton of sense... "Manual" is actually just a the 'manual' order... but what does that order represent? There should be a way to reset it? Kind of why i thought it could be rolled into the filter.
- We can get rid of the "Trash" button... how do you actually add something to the trash?

### Project's Task Board
- Remove "Select a task with Enter or Space to open it; change its status or move it with Change status and Move." statement.
- Priority visibility should be consistent - If we're showing priority on tiles, all priorities should be shown.
- Let's move the "Saved filters" dropdown within the "Add filter" dropdown. It can be a section at the bottom of that list.
- The "Move 'task_id'" or 'change status' button isn't applicable here...
- The Task title should be more visible - and maybe move the task_id to the bottom right of the tile.
- do we need a "Open" message on the task tile?
- The task tiles seem lacking information, what other information can be included on the tile? Phase would probably be useful to add?
- We can get rid of the "Trash" button... how do you actually add something to the trash?

### Task's pop out sidebar/full page
- The three small buttons (pop-out, link, close) should be at the very top of the side bar.
- A lot of space is taken up by the Info section at the top, this needs to be condensed. There's a correct way to do this, verify with me before selecting the method to do this.
- We should better distinguish the tabs on the bottom section.
- I don't love the Subtasks implementation here... what other ways could we do this?
- For "History" tab, Let's move the date/time to the same line, to try and condense the list.
- "Copy branch name" isn't needed currently, at least not until there is a connected GitHub repository.
- I think I want to move the "Edit", "Change status" buttons into a hamburger-type menu (which would include and replace the current "..." menu). This should be on the same line as the Task name.


## Timeline

### Project's Timeline General
- The "Timeline" page isn't actually a timeline... Confirming that we have plans to add a actual timeline (gannt chart) to this page?
- The order is just trivial... we should add the drag up/down capabilities to this list.
- "Move to bottom" is indented in the dropdown for some reason... why? Note: it's only when it's last and "(already last)" is there.
- There needs to be more distinguishing between Start/End and Baseline start/Baseline end... I don't think we need both in the UI. If we want to track the 'actual' start/end, that should be done on the backend.


## Workstreams

### Project's Workstreams General
- This page is kind of trivial and bare... confirming we have plans to add to this page?
- We need to distinguish between a Phase and a Workstream... cause it's not evident (in practice or in the application)


## Activity

### Project's activity page
- I think we can roll this up under project settings - I cant think of a direct need to have a Activity list in the Project's menu, and it doesn't align with the other items needed (Requirements, Tasks, Timeline, etc.)


## Trash page
- In general, this can get rolled up under project settings.
