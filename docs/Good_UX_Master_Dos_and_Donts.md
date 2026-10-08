# Good UX --- Master Do's & Don'ts

> Consolidated UX rules learned from the 19 **Build for Good UX** videos
> (Parts 1--19).

------------------------------------------------------------------------

## 1. UX vs UI

### ✅ DO

-   Design for the **experience**, not only the appearance.
-   Ask what the user needs to understand, do, and know at every step.
-   Make the primary purpose of each screen obvious.
-   Make the next action clear.
-   Design the complete interaction: **before → during → after**.
-   Judge a design by how easily a real user can complete a task.

### ❌ DON'T

-   Don't assume a beautiful interface is automatically good UX.
-   Don't optimize a screen only for screenshots or visual appeal.
-   Don't make users figure out how the product works.
-   Don't force users through unnecessary steps.
-   Don't blame the user for confusing design.

------------------------------------------------------------------------

# 2. Design the Entire User Journey

### ✅ DO

-   Map the normal/happy path.
-   Map what happens when the user makes a mistake.
-   Map what happens when the network is slow.
-   Map what happens when an API fails.
-   Map loading, success, failure, and empty states.
-   Think about what the user sees immediately after every important
    action.
-   Always provide a logical next step.

### ❌ DON'T

-   Don't design only the perfect scenario.
-   Don't assume APIs always succeed.
-   Don't leave intermediate states undefined.
-   Don't leave users at dead ends.

------------------------------------------------------------------------

# 3. UI States

Every important feature should intentionally handle:

-   **Idle / Default**
-   **Loading**
-   **Success**
-   **Error**
-   **Empty**
-   **Invalid input**
-   **Disabled / unavailable**
-   **Retry / recovery**
-   **Interrupted / expired session**, when relevant

### ✅ DO

-   Design every meaningful state before implementation.
-   Make state changes understandable.
-   Keep state transitions consistent.
-   Give the user feedback when the state changes.

### ❌ DON'T

-   Don't build only the fully populated state.
-   Don't let missing data look like broken UI.
-   Don't leave the user guessing what state the application is in.

------------------------------------------------------------------------

# 4. Feedback After User Actions

### ✅ DO

-   Acknowledge important actions immediately.
-   Show that a click/tap has registered.
-   Change the control's state while an operation is processing.
-   Clearly communicate success.
-   Clearly communicate failure.
-   Prevent duplicate actions when they could cause problems.
-   Make feedback appropriate to the importance of the action.

### ❌ DON'T

-   Don't create **silent failures**.
-   Don't make users wonder whether their click worked.
-   Don't let a payment, booking, upload, save, or delete action appear
    to do nothing.
-   Don't make users click repeatedly because there is no feedback.

------------------------------------------------------------------------

# 5. Loading States

### Choose the loading pattern based on the situation.

  Situation                                  Prefer
  ------------------------------------------ --------------------------
  Very short operation                       Often no indicator
  Small/contained action                     Inline spinner
  Page or section content                    Skeleton
  Upload/download with measurable progress   Progress bar
  Long multi-stage operation                 Steps/progress + context

### ✅ DO

-   Tell users when something is taking time.
-   Show what is happening, not just that something is happening.
-   Use skeletons when the structure of incoming content is known.
-   Use real progress when progress can actually be measured.
-   Give additional context for longer waits.
-   Keep the interface useful whenever possible while content is
    loading.

### ❌ DON'T

-   Don't leave users staring at a blank screen.
-   Don't use a full-screen spinner for every tiny action.
-   Don't show fake progress percentages.
-   Don't show an unexplained spinner indefinitely.
-   Don't make users wonder whether the application has frozen.

------------------------------------------------------------------------

# 6. Skeleton Screens

### ✅ DO

-   Use skeletons for content-heavy pages and sections.
-   Make the skeleton roughly match the final content structure.
-   Reserve space for incoming content.
-   Replace the skeleton with the actual content smoothly.

### ❌ DON'T

-   Don't use skeletons simply because they look modern.
-   Don't show a skeleton when a tiny inline indicator is more
    appropriate.
-   Don't let content suddenly shift the layout when it loads.

------------------------------------------------------------------------

# 7. Progress Indicators

### ✅ DO

-   Use a progress bar when you know meaningful progress.
-   Show useful milestones for long operations.
-   Show stages when a task has several distinct steps.
-   Explain long-running operations.
-   Keep progress truthful.

### ❌ DON'T

-   Don't invent a percentage just to make the interface look active.
-   Don't use a progress bar when you have no meaningful progress
    information.
-   Don't make a 2-second task feel like a major process.

------------------------------------------------------------------------

# 8. Waiting & Perceived Performance

### ✅ DO

-   Make the application feel responsive.
-   Give immediate acknowledgement of user actions.
-   Show useful content as soon as it is available.
-   Progressively load content where appropriate.
-   Keep already-usable parts of the interface usable while other parts
    load.
-   Give users more context as waiting time increases.
-   Tell users what the system is doing during long waits.

### ❌ DON'T

-   Don't block the entire application while one section is loading if
    you don't need to.
-   Don't make the user wait for low-priority content before showing
    useful content.
-   Don't use animation as a substitute for real information.
-   Don't leave a long operation with only "Loading..." and no context.

------------------------------------------------------------------------

# 9. Progressive Loading

### ✅ DO

-   Load and display important/available content progressively.
-   Keep usable portions of a page interactive when possible.
-   Show the structure of content before slow media/data arrives.
-   Prioritize what the user can see and use first.
-   Prevent unnecessary full-page blocking.

### ❌ DON'T

-   Don't wait for every piece of content before rendering the whole
    page.
-   Don't make the user wait for something irrelevant to the task.
-   Don't let one slow resource make the entire experience appear
    broken.

------------------------------------------------------------------------

# 10. Error Messages

A useful error should answer:

1.  **What happened?**
2.  **Why did it happen?** --- when useful and safe to explain.
3.  **What can the user do next?**

### ✅ DO

-   Use plain, human language.
-   Be specific.
-   Put the error close to the problem.
-   Give a recovery action where possible.
-   Preserve the user's work.
-   Explain temporary failures in a reassuring way.
-   Keep technical diagnostics available to developers separately.

### ❌ DON'T

-   Don't show raw backend errors.
-   Don't show stack traces.
-   Don't expose database/internal implementation details.
-   Don't expose secrets or sensitive technical information.
-   Don't rely only on "Something went wrong" when a useful explanation
    is possible.
-   Don't blame the user unnecessarily.

------------------------------------------------------------------------

# 11. Error Placement

### ✅ DO

-   Put a field error near the field that caused it.
-   Put an action error near the action when possible.
-   Use a modal when the user must stop and respond to an important
    issue.
-   Use a toast for brief, non-blocking feedback when appropriate.
-   Make the recovery action obvious.

### ❌ DON'T

-   Don't put an important form error somewhere unrelated.
-   Don't force users to search the page for the cause of an error.
-   Don't use a modal for every minor problem.
-   Don't hide critical errors in easy-to-miss notifications.

------------------------------------------------------------------------

# 12. Forms & Validation

### ✅ DO

-   Tell users what fields are required.
-   Validate input clearly.
-   Give feedback close to the relevant field.
-   Show requirements before users are surprised by an error.
-   Preserve entered data when validation fails.
-   Use appropriate input types.
-   Format input automatically when it genuinely reduces effort.
-   Make successful completion obvious.
-   Consider accessibility when implementing validation and submission.

### ❌ DON'T

-   Don't make users discover requirements only after submission.
-   Don't erase their completed form after one error.
-   Don't use vague validation messages.
-   Don't force unnecessary information.
-   Don't make users repeatedly correct the same field without
    explaining why.

------------------------------------------------------------------------

# 13. Submit Buttons & Disabled Controls

### ✅ DO

-   Make the primary submit action obvious.
-   Clearly communicate why an action cannot currently be completed.
-   Ensure disabled states remain understandable and accessible.
-   Provide accessible information about missing or invalid
    requirements.
-   Consider whether users can reach the relevant explanation using
    keyboard/screen-reader interaction.
-   Use a processing state after submission.

### ❌ DON'T

-   Don't make a disabled button the user's only clue that something is
    wrong.
-   Don't create an inaccessible form where users cannot discover what
    is preventing submission.
-   Don't silently prevent an action.
-   Don't make a control appear broken without explaining the state.

------------------------------------------------------------------------

# 14. Empty States

### ✅ DO

-   Treat empty states as real product states.
-   Explain what the user is seeing.
-   Explain why it is empty when useful.
-   Provide a useful next action.
-   Use empty states to guide first-time users.
-   Handle "no results" as a valid outcome.

### Examples

-   **No projects yet** → "Create your first project." →
    `[ Create Project ]`
-   **No search results** → explain that nothing matched →
    `[ Clear filters ]`
-   **No tickets yet** → explain how to get the first ticket →
    `[ Browse Movies ]`

### ❌ DON'T

-   Don't leave an empty screen blank.
-   Don't make "no results" look like an application error.
-   Don't treat zero data as automatically meaning something is broken.

------------------------------------------------------------------------

# 15. Success States

### ✅ DO

-   Clearly confirm important completed actions.
-   Tell users what was completed.
-   Show important resulting information.
-   Provide the next logical action.

### Examples

-   `✓ Booking confirmed` → `[ View Ticket ]`
-   `✓ Changes saved` → continue working
-   `✓ Payment received` → show receipt/order information

### ❌ DON'T

-   Don't assume a redirect alone tells the user that an action
    succeeded.
-   Don't make important success feedback disappear before it can be
    understood.
-   Don't leave the user wondering whether the operation completed.

------------------------------------------------------------------------

# 16. Jakob's Law --- Use Familiar Patterns

> Users spend most of their time using other products, so they bring
> expectations from those products to yours.

### ✅ DO

-   Use familiar interaction patterns when appropriate.
-   Put common functions where users expect them.
-   Follow established conventions for common tasks.
-   Make your product behave in ways users already understand.
-   Use familiar e-commerce, navigation, search, cart, and form
    conventions where appropriate.

### ❌ DON'T

-   Don't reinvent common interactions just to be different.
-   Don't move familiar controls to unexpected places without a strong
    reason.
-   Don't make users relearn standard patterns.
-   Don't sacrifice familiarity for novelty.

------------------------------------------------------------------------

# 17. Consistency

### ✅ DO

-   Keep similar components behaving similarly.
-   Keep navigation patterns consistent.
-   Use consistent terminology.
-   Keep button behavior consistent.
-   Keep visual meaning consistent.
-   Make related screens feel like parts of the same product.
-   Maintain consistency with common platform conventions.

### ❌ DON'T

-   Don't make the same icon mean different things in different places.
-   Don't make similar buttons behave differently without a reason.
-   Don't randomly change interaction patterns.
-   Don't create unnecessary cognitive work.

------------------------------------------------------------------------

# 18. Hick's Law --- Reduce Unnecessary Choices

> The more choices a person has, the longer it generally takes to make a
> decision.

### ✅ DO

-   Reduce unnecessary choices.
-   Group related options.
-   Prioritize the most important choices.
-   Use sensible defaults.
-   Break complex decisions into manageable steps when appropriate.
-   Use progressive disclosure when many options exist.
-   Make the primary choice obvious.

### ❌ DON'T

-   Don't show every possible option at once when most users don't need
    them.
-   Don't overload users with dozens of equally prominent choices.
-   Don't make simple decisions feel complicated.
-   Don't confuse "more options" with "better UX."

------------------------------------------------------------------------

# 19. Progressive Disclosure

### ✅ DO

-   Show the most important information first.
-   Reveal advanced options when users need them.
-   Keep complex products powerful without making the initial interface
    overwhelming.
-   Use menus, command palettes, expandable sections, and contextual
    controls appropriately.
-   Let advanced functionality exist without constantly occupying the
    user's attention.
-   Keep the default interface clean and understandable.

### ❌ DON'T

-   Don't expose every advanced feature at once.
-   Don't overwhelm a simple task with expert-level controls.
-   Don't hide essential functionality behind excessive layers.
-   Don't make users hunt for frequently needed actions.

------------------------------------------------------------------------

# 20. Recognition Over Recall

### ✅ DO

-   Show available actions when users need them.
-   Use visible labels and familiar icons.
-   Provide searchable commands/options when there are many
    possibilities.
-   Let users recognize the correct action instead of forcing them to
    remember it.
-   Use contextual menus and suggestions where helpful.

### ❌ DON'T

-   Don't force users to remember hidden commands unnecessarily.
-   Don't make important functionality discoverable only through
    memorization.
-   Don't assume users know shortcuts unless the product communicates
    them.

------------------------------------------------------------------------

# 21. Reduce Complexity for the User

### ✅ DO

-   Absorb unnecessary complexity inside the product.
-   Automate repetitive work.
-   Use sensible defaults.
-   Make common tasks simple.
-   Optimize for the total effort across all users, not only the
    developer's implementation effort.
-   Ask whether a complicated workflow can be simplified before exposing
    it to users.

### ❌ DON'T

-   Don't make users do work merely because it is easier to implement.
-   Don't expose internal system complexity unnecessarily.
-   Don't add steps that provide no user value.
-   Don't confuse technical sophistication with good UX.

------------------------------------------------------------------------

# 22. Button States

Important buttons can have multiple states:

-   Default
-   Hover
-   Focus
-   Pressed/active
-   Loading
-   Disabled
-   Success
-   Error, when relevant

### ✅ DO

-   Give interactive controls clear visual feedback.
-   Make hover/focus/pressed states distinguishable.
-   Show a processing state for actions that take time.
-   Preserve the user's understanding of what the control is doing.
-   Make focus states accessible for keyboard users.

### ❌ DON'T

-   Don't leave interactive elements visually unchanged after
    interaction.
-   Don't remove focus indicators without providing an accessible
    replacement.
-   Don't make a button look clickable when it cannot be used.
-   Don't allow repeated clicks during a dangerous or duplicate-prone
    operation.

------------------------------------------------------------------------

# 23. Accessibility

### ✅ DO

-   Design for keyboard users.
-   Support screen readers where relevant.
-   Use semantic HTML and accessible controls.
-   Ensure interactive elements have understandable names.
-   Make validation errors discoverable.
-   Make disabled/unavailable states understandable.
-   Ensure focus is visible.
-   Use sufficient contrast.
-   Make touch targets usable.
-   Test important flows without relying only on a mouse or visual cues.

### ❌ DON'T

-   Don't treat accessibility as an optional finishing step.
-   Don't communicate important information using color alone.
-   Don't make disabled controls impossible to understand.
-   Don't hide the reason an action cannot be completed.
-   Don't assume every user interacts with the interface in the same
    way.

------------------------------------------------------------------------

# 24. Fitts's Law --- Make Targets Easy to Hit

> The time required to reach a target depends partly on the target's
> size and distance.

### ✅ DO

-   Make important touch/click targets large enough.
-   Keep frequently used actions easy to reach.
-   Put important controls in convenient locations.
-   Use generous clickable areas around small icons when appropriate.
-   Consider thumb reach on mobile.
-   Make the whole intended control area clickable, not just a tiny
    visual element.

### ❌ DON'T

-   Don't make important buttons tiny.
-   Don't place frequently used actions unnecessarily far away.
-   Don't make users precisely target tiny icons.
-   Don't assume a visually small icon must have a visually tiny hit
    area.

------------------------------------------------------------------------

# 25. Mobile Interaction

### ✅ DO

-   Design for thumb reach.
-   Use sufficiently large touch targets.
-   Keep frequently used navigation/actions accessible.
-   Consider where users naturally hold the phone.
-   Preserve familiar mobile conventions.
-   Make gestures discoverable when they are important.

### ❌ DON'T

-   Don't place critical controls where they are difficult to reach.
-   Don't use tiny touch targets.
-   Don't make users perform unnecessarily precise gestures.
-   Don't copy desktop layouts directly onto mobile.

------------------------------------------------------------------------

# 26. Search & No-Result Experiences

### ✅ DO

-   Show the search state clearly.
-   Explain when no results match.
-   Help users recover with filters, suggestions, or clearing the
    search.
-   Preserve the search query when appropriate.
-   Distinguish "no results" from "system error."

### ❌ DON'T

-   Don't display a blank results area.
-   Don't make users wonder whether search is broken.
-   Don't erase their query just because there are no matches.

------------------------------------------------------------------------

# 27. Notifications, Modals & Context

### ✅ DO

-   Use the least disruptive feedback that communicates the message
    effectively.
-   Keep users in context whenever possible.
-   Interrupt only when the user genuinely needs to respond.
-   Use modals for decisions/attention that require interruption.
-   Use inline feedback for local problems.
-   Use toasts for short, non-blocking updates.

### ❌ DON'T

-   Don't interrupt users unnecessarily.
-   Don't use modals for trivial information.
-   Don't move users away from the place where an error occurred without
    a reason.
-   Don't make feedback harder to understand than the original task.

------------------------------------------------------------------------

# 28. Preserve User Work

### ✅ DO

-   Preserve form values after errors.
-   Preserve progress when a task can safely resume.
-   Allow recovery from failed operations.
-   Avoid unnecessary resets.
-   Give users a way to retry.

### ❌ DON'T

-   Don't wipe a user's work because of a temporary failure.
-   Don't force users to restart a long process unnecessarily.
-   Don't make recovery more difficult than the original task.

------------------------------------------------------------------------

# 29. Master Do's

-   [ ] **DO** design states, not just screens.
-   [ ] **DO** design the happy path and failure paths.
-   [ ] **DO** acknowledge user actions.
-   [ ] **DO** make system status visible.
-   [ ] **DO** use the right loading pattern for the situation.
-   [ ] **DO** progressively reveal/load content when appropriate.
-   [ ] **DO** give users context during waits.
-   [ ] **DO** make errors human and actionable.
-   [ ] **DO** keep technical errors for developers/logging.
-   [ ] **DO** create intentional empty states.
-   [ ] **DO** confirm important success states.
-   [ ] **DO** use familiar patterns.
-   [ ] **DO** keep interactions consistent.
-   [ ] **DO** reduce unnecessary choices.
-   [ ] **DO** hide advanced complexity until it is needed.
-   [ ] **DO** make controls easy to hit.
-   [ ] **DO** consider keyboard, screen-reader, and touch users.
-   [ ] **DO** preserve user work.
-   [ ] **DO** make the next step obvious.
-   [ ] **DO** optimize the experience for the user, not merely the
    implementation.

------------------------------------------------------------------------

# 30. Master Don'ts

-   [ ] **DON'T** confuse attractive UI with good UX.
-   [ ] **DON'T** design only the perfect scenario.
-   [ ] **DON'T** leave users guessing.
-   [ ] **DON'T** create silent failures.
-   [ ] **DON'T** use unexplained loading.
-   [ ] **DON'T** use fake progress.
-   [ ] **DON'T** block the whole application unnecessarily.
-   [ ] **DON'T** expose raw technical errors.
-   [ ] **DON'T** wipe user input after an error.
-   [ ] **DON'T** leave empty screens unexplained.
-   [ ] **DON'T** overwhelm users with choices.
-   [ ] **DON'T** reinvent familiar patterns without a good reason.
-   [ ] **DON'T** make similar things behave differently.
-   [ ] **DON'T** expose every advanced feature immediately.
-   [ ] **DON'T** force users to remember hidden functionality.
-   [ ] **DON'T** make buttons tiny or hard to reach.
-   [ ] **DON'T** create inaccessible disabled/error states.
-   [ ] **DON'T** interrupt users unnecessarily.
-   [ ] **DON'T** make the user solve problems caused by the system.
-   [ ] **DON'T** optimize the developer's convenience at the user's
    expense.

------------------------------------------------------------------------

# 31. Final UX Test

Before shipping a feature, ask:

### Understanding

-   [ ] Does the user immediately understand what this screen is for?
-   [ ] Is the primary action obvious?
-   [ ] Are unfamiliar actions explained?

### Interaction

-   [ ] Does every important action give feedback?
-   [ ] Does the button have appropriate states?
-   [ ] Can duplicate actions be prevented?

### Loading

-   [ ] What does the user see while waiting?
-   [ ] Is a skeleton, spinner, progress bar, or step indicator
    appropriate?
-   [ ] Can useful parts of the interface remain usable?

### Success

-   [ ] Can the user clearly tell that it worked?
-   [ ] Is the next action obvious?

### Error

-   [ ] Can the user tell what went wrong?
-   [ ] Do they understand the reason when useful?
-   [ ] Do they know how to recover?
-   [ ] Is their work preserved?
-   [ ] Are technical details hidden from the user?

### Empty

-   [ ] What happens when there is no data?
-   [ ] What happens when search returns nothing?
-   [ ] Is the empty state useful?

### Choice & Complexity

-   [ ] Are there unnecessary choices?
-   [ ] Can complexity be hidden or simplified?
-   [ ] Are familiar patterns being used?

### Accessibility

-   [ ] Can keyboard users complete the flow?
-   [ ] Can assistive technology understand the controls and errors?
-   [ ] Are focus states visible?
-   [ ] Are touch targets sufficiently usable?

### Final question

> **At no point should the user have to wonder: "What just happened?",
> "Is this working?", "Why can't I continue?", or "What am I supposed to
> do now?"**
