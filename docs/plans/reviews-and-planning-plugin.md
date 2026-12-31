# Todu Reviews and Planning

**Status:** Design draft. The direction is agreed; workflow details and implementation scope are not final.

**Related Todu task:** `task-ab2b29a3` — Research review workflows for the todu Electron app.

## Goal

Make reviews and planning guided features of Todu rather than recurring tasks that tell the user to run a separate process. Reviews and planning are built-in, always available features. There is no Planning plugin installation or feature toggle.

The walkthrough should help the user get started and finish without prescribing their answers. Capture the user’s own reflections before showing any AI interpretation. Then use AI to synthesize those reflections and evidence into a perspective that helps the user set goals; the person, not the AI, chooses the goals.

## Workflow scope

| Cadence | Starting point |
| --- | --- |
| Daily | New guided flow; there is no existing daily review/planning template. Decide whether review and planning are combined and what the flow should cover. |
| Weekly | Keep weekly review and planning. The existing templates run Sundays and the review compares the prior Sunday–Saturday week with its plan. |
| Monthly | The existing Monthly Review and Monthly Planning templates both run on the first. Review looks backward; planning looks forward. |
| Quarterly | Current design and prototype focus. Likely replacement for the monthly recurring workflows beginning in 2027; migration is not decided. |
| Yearly | Included in the period selector; the yearly workflow remains open. |

The monthly review is the clearest example. Today's template reviews the **previous** calendar month in America/Chicago, synthesizes journal entries, and groups meaningful work by project. It reads completed-task descriptions and comments for outcomes, decisions, and follow-ups instead of making a task inventory. The existing output is a Markdown recap in Vault. The template uses done tasks updated during the period as a proxy for completion; verify the right date semantics for the new workflow rather than assuming the proxy is exact. Habits are another potential input; decide which signals belong in each workflow.

### Period page and Focus Projects

Electron is the first client. The prototype has Day, Week, Quarter, and Year views with previous/next and Today controls. The selected period, not the time a walkthrough starts, determines which plan or review the user sees. Prefer one period page: show the plan first and add review results to that same plan without rewriting the original goals. Use **Plan** as the single sidebar entry for the period page. Do not add a separate Review entry.

- A **Focus Projects** list belongs to a specific Week or Quarter plan. It is not a global tag or a synonym for high priority. A project can be in focus for a quarter and not for a given week, or vice versa. Weekly planning can suggest the quarter’s projects and last week’s picks, but users choose the weekly list. Daily project focus is open.
- Desktop **Overview → Project Focus** shows the current Sunday–Saturday week’s saved Focus Projects in plan order, regardless of priority. Browsing another period or editing a draft does not change this list. If there is no saved plan or no selection, the section is hidden.
- When choosing projects for a new plan, show the chosen list alongside the browsable project list and reuse the Projects search input. Do not require checking a long inventory or automatically carry choices forward. Earlier period picks can be a source for future suggestions, but the list does not require a project to be high priority. **Continue planning** captures the selection and advances in one action; there is no separate confirmation button. Selecting a project never changes its priority.
- Review the Focus Projects saved on the plan for the period being reviewed, not today’s highest-priority projects or the incoming period’s choices. A historical plan needs to retain its focus list when priorities change. If the earlier plan is absent, say so and continue with the available reflection and evidence.

### Quarterly sequence

To plan quarter **Q**, first review **Q−1**, using its saved Focus Projects. Then choose Focus Projects for **Q** and set its goals. The lookback is the review; the goals are the plan. Do not label picking projects or setting goals as starting the new quarter’s review.

1. **Overall Impression.** One shared opening prompt: how did the earlier quarter feel from memory, before looking at notes, task history, or AI commentary? A few sentences are enough; it can be skipped.
2. **What went well** and **What could improve** are two separately launched and completed walkthroughs. Both use the same sections and take the user through them one at a time. Keep wins and repeatable successes in the first; use the second for obstacles and constructive changes, not another list of wins. Provide a short, section-specific prompt that explains what to write and why. Do not interleave AI suggestions into these human reflection steps.
3. **AI review.** After both walkthroughs, save the human review under the quarter being reviewed. For quarterly planning, one Continue button saves the human notes and advances to the AI stage before project selection and goal-setting. The prototype shows clearly labeled sample perspectives; a separate review of a completed quarter can save and return to the quarter. For each section, synthesize the user’s overall impression and reflections with relevant evidence from the reviewed quarter: the period’s plan and Focus Projects, project milestones, weekly plans and reviews, journal entries, tasks and comments, and other available authorized records. The user’s observations are evidence too: mention them where they help explain a conclusion, but don’t reprint the answers, recreate the positive and improvement lists, or show a side-by-side recap. Give **one AI perspective per section**, with a separate named write-up for each Focus Project in the reviewed quarter rather than one catchall Projects paragraph; distinguish conclusions from missing or ambiguous evidence, and make the takeaway useful for deciding what to keep, change, or drop next quarter. Do not set goals on the user’s behalf. How generation, retries, source references, and an unavailable/skip path should work is still open.
4. **Set quarter goals.** Start the forward-looking walkthrough only after the review stage. First choose the incoming quarter’s Focus Projects, then set goals. Keep projects from the reviewed quarter separate from the new selections. Show the preceding review’s relevant takeaway beside each goal prompt when available (match projects by identity, not list position). Ask what the user wants to be true by quarter-end and how they’ll know they got there. A section may stay blank; sustaining an existing outcome is valid. The finished plan is the goals and Focus Projects for that quarter. Choose and schedule individual tasks during weekly planning rather than here.

The initial sections are **Focus Projects, Music, Family, Work, Education, Health, and Finance**, adapted from the annual goals document. Ask about each focus project by name rather than dividing projects into “professional” and “personal.” Work can cover career, workload, or relationships not tied to a project. Keep these as defaults for the prototype and first persistence slice, not a permanent hard-coded list. Make the non-project categories configurable for future quarterly plans and reviews. Focus Projects is a built-in section populated from the relevant period plan, not part of the custom category list. Use the same categories for both reflection walkthroughs and for setting goals. Preserve the categories used by saved periods so future changes do not rewrite past plans or reviews. The settings UI is follow-up work.

The quarterly AI review addresses the user as “you,” distinguishing their reflections from recorded activity and the reviewer’s interpretation. It uses the weekly review’s single-column layout, with headings, paragraphs, and inline ratings instead of section cards. Saved reviews use this layout without rewriting their text. The voice guidance applies when generating or regenerating a review.

A quarterly draft follows the Life Categories in Settings, including changes made before resuming the wizard. The current step follows its category when the order changes. Use **Back** to reach categories added before it. The first successful **Finish plan** fixes category membership for that quarter. **Edit goals** and **Edit Focus Projects** keep those categories, even if they are later removed from Settings. Open plans still follow the preferred order; reviewed, locked quarters keep the saved order.

### Weekly direction

Keep the weekly cadence. Weekly planning starts with scheduled work and deadlines, then Focus Projects and their intentions. Walk through every Life Category in Settings order before defining the Minimum Successful Week, even with no projects or quarterly goals. Each category can have a weekly intention or be left blank. The previous review and matching quarterly goals provide context, not prerequisites. Saved plans retain the category names and intentions. Existing drafts already at the minimum or goal check resume at the first missing category without losing their minimum. The weekly review shows the outcome next to the original minimum, journal highlights, and project progress. Distinguish focus projects from other projects with activity. Drill down to affected tasks instead of repeating the entire task list in the review. The prototype’s task filter includes work scheduled within the week or currently done/canceled and last edited in the week; last edited is an intentional proxy, not a completion timestamp.

### Compare each review to the plan for the same period

When a plan exists, load it by the period it covers, not the date the review runs. Compare intentions against evidence: what got done, what changed deliberately, and what remains open. Missing evidence is not a confirmed miss. If there is no saved plan, say so and continue with a retrospective; do not invent a plan.

The existing Weekly Review is the reference. It already compares priorities, focus tasks, commitments, and the plan's “Minimum Successful Week” with actual activity. It reads journals, completed tasks, and task comments written during the week, including work not marked done. It can also incorporate reading notes, active habit streaks (as of review time), current goals, and a separate health review. Its current outputs are a Vault Markdown file and a Todu task comment. The existing Monthly Review does not look up the earlier plan; the guided flow should close that gap.

### Personalize the review without hard-coding personal rules

Use the current Todu user's authorized tasks, journals, and other enabled sources. Apply Todu's configured time zone to both the period boundaries and source queries, not a time zone embedded in the AI prompt. Todu already supports time zones on recurring templates; how the feature selects an effective zone remains a design detail.

Provide optional configurable review guidance so personal habits do not become everyone else's default. A useful starting design is a prompt per user and cadence, such as “Use my health review if available and include reading progress even if I didn't finish a book.” Guidance can steer emphasis and follow-up questions, but cannot expand data access, fabricate evidence, or turn examples and interests into commitments. Keep the default structure flexible and do not bake in personal file paths, labels, or a particular year's goals file.

### Save in Todu; export on request

Save reviews as Todu records users can reopen. Offer optional export or download, with Markdown as a natural first format. Do not require a Vault folder or a duplicate task comment. Use the daemon’s existing Automerge Repo for on-disk storage and sync. Keep the plan and review as distinct records for the period they describe; the next plan can link back to the review that informed it. Exact document schema, catalog registration, and draft/resume behavior remain open. Do not change the existing recurring schedules as part of this design.

## Architecture

| Component | Responsibility |
| --- | --- |
| **Todu AI backend** | Shared application using Pi Durable, **not a daemon plugin**. Runs conversations, keeps their state, and lets clients reconnect. Use one backend for many conversations, not a new process per review. |
| **Todu daemon** | Owns built-in planning and review rules, period data, and context gathering, in addition to tasks, journals, habits, and their access rules. The AI backend does not bypass the daemon by opening Todu's underlying data stores. |
| **Clients** | Electron presents the guided experience. The CLI and TUI can use the same backend later if explicitly wired in. They can open an existing conversation by ID or start a separate one. |

A monthly review started in Electron and a separate task discussion started in the TUI can run concurrently as distinct conversations. Reopening the same ID from a second client attaches to the same work, not a second run. Define how clients start, observe, and reopen conversations before adding multiple interfaces.

Today, Electron creates a `pi-agent-core` agent in its main process (`packages/electron/src/main/agent.ts`). Sharing a new backend with the existing assistant is a migration option, not an automatic part of adding reviews. Fit is a reference: its separate Pi Durable Node process uses SQLite and serves several Fit features, but its prompts and workflows are Fit-specific. Reuse the pattern, not the Fit logic. See [Pi Durable](https://earendil.com/posts/pi-durable/).

## Availability and recovery

Quarterly AI reviews normally use one model request. If the evidence is too large, Todu sends it in batches to the selected model and may condense the resulting summaries again. The final review uses those summaries alongside the original plan, reflections, counts, and evidence limits. Large quarters can take longer and use more model requests. If a batch fails or the summaries cannot fit, generation stops rather than saving a partial review. The saved reflections remain available for another attempt.

- Planning and human reflection remain available when the AI backend is unavailable; report that limitation explicitly. Do not present a sample or a repetition of the user’s notes as an actual AI analysis. Human-only reflection remains distinct from the AI stage.
- A review should not depend on an Electron window staying open. A separate AI process does not make Todu data available when the daemon is down. Work that needs new data should wait or fail visibly and be able to resume after recovery; uninterrupted operation through a daemon outage is not a requirement.
- Scope access to the requested records. For the first review slice, prefer read-only source access and a user-approved save, rather than allowing the model to change tasks, habits, or plans.

## Open decisions

1. Settle the weekly start and finish states, and define the daily and yearly workflows. Confirm how to enter and revisit planning or review from a completed period page.
2. What records should be included by default, and which references should the draft show so the user can verify it?
3. How should the daemon index and sync plan and review documents, and what draft state should survive restart? How are optional guidance and export configured?
4. Who runs the local AI backend, how does the daemon connect to it, and how are status, retries, and cancellation exposed?
5. When should the existing Electron assistant move to the shared backend, if at all? Which CLI or TUI workflows should follow?
6. When, and how, should users retire equivalent recurring templates?

**First implementation slice:** Save and reopen quarterly plans (`task-181bdffa`). Follow with saving and reopening quarterly review notes (`task-2fab4797`) and using quarterly goals to guide weekly planning (`task-c2dd9354`). Live AI generation is separate.

## Integration branch

Use `prototype/reviews-and-planning` as the integration branch. Create a separate branch from it for each implementation task and merge completed tasks back into it. Merge into `main` and release only when the overall feature is ready. Keep private review and plan samples out of Git.

## Prototype checkpoint

The first implementation slice removes the no-op worker and its navigation gate. Plan is always present. The daemon serves `planning.getQuarter` and `planning.saveQuarter`, with independent catalog keys by quarter; Electron opens a saved summary or the new-plan walkthrough. The Electron prototype shows the Q4 2026 planning flow: prior-quarter Overall Impression → two separate reflection walkthroughs → optional AI review preview → choose new Focus Projects → Set quarter goals → plan summary. The AI preview now shows sample perspectives per section only. Finished quarter plans are persisted, but the retrospective is still a preview: prior-quarter evidence retrieval, real AI generation, and weekly use of quarter goals are not wired in. The human review is stored under the reviewed quarter. Saved reflection text pre-fills the editable walkthrough. A saved review is shown below its own quarter’s full plan, with the overall impression visible and the two detail sections collapsed by default. An ended but unreviewed quarter offers a review action there. The preceding quarter’s review remains an optional reference, not the primary place to find it. Draft walkthrough inputs remain in the UI until finishing the plan. Local daemon and Electron restart behavior is tested; cross-device sync is not yet verified. No existing recurring templates were changed.
