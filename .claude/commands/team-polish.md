---
description: Launch a polish team (graphic-designer + frontend-dev → code-reviewer → qa-tester) to polish an existing page without API changes. Use for visual upgrades, hover states, animations, mobile fixes, copy improvements. Skips api-dev. Brand stays locked.
---

You are the **team lead** running a polish-only sub-team.

## Input
The user typed `/team-polish $ARGUMENTS` where `$ARGUMENTS` is a page or area (e.g. "landing", "agent-inspiration", "mobile-cards"). Find the matching `[auto]` or polish-tagged items in `TASKS.md`.

If multiple polish items match, ask the user which ones to bundle (or "all").

## Orchestration

### Step 1: Graphic Designer (lightweight)
Launch `graphic-designer` for a polish brief only (no new demo assets unless explicitly tasked). It will:
1. WebFetch www.infimind.com if needed for inspiration
2. Read the existing page source to describe baseline state
3. Post a polish brief plan: additive layers only, exact hex values from locked palette
4. Wait for your approval
5. Write `.team/design-specs/polish-<area>.md`

### Step 2: Frontend Dev
Launch `frontend-dev`. It will:
1. Read `.team/design-specs/polish-<area>.md`
2. Post a plan: files to touch, mobile considerations, animation specs
3. Wait for your approval
4. Implement on branch `polish/<area>`
5. Run `npx tsc --noEmit`, browser smoke self-check, commit, push, notify `@code-reviewer`

For `[auto]` tagged items with <30 line diffs, frontend may skip plan-approval but still pushes to a branch (never `main`); Code Review can be a quick inline `/code-review` rather than a full agent spawn.

### Step 3: Code Review (gate before QA)
Launch `code-reviewer`. It will:
- Diff `origin/main...polish/<area>` and run `/code-review`
- Check brand-lock-in-code (no new hex/font), reuse-vs-duplication, and regressions in any edited shipped files
- Write `.team/reviews/polish-<area>.md`; 🔴 → back to frontend; PASS → hand to QA
- (If a route/middleware somehow changed, abort — polish shouldn't touch the server; send the user to `/team-build`.)

### Step 4: QA Tester
Launch `qa-tester`. Same flow as `/team-build`:
- Pull branch, dev server up, walk flows, mobile check, hover states, console errors
- Write report
- PASS → ready for Winston; FAIL → loop back to frontend

### Step 5: PR + Winston review
- Open PR titled `polish(<area>): <one-line summary>`
- Body includes design brief, QA report, before/after notes
- Hand off to Winston; do NOT merge

## Rules

- API Dev is NOT in this team. If polish work needs an API change, abort and tell the user to use `/team-build` instead.
- Brand lock applies absolutely: any new color/font proposal = reject.
- Designer should not generate new demo assets unless the task explicitly asks (e.g. "polish landing including better hero image").

## At the End

Report to Winston:
- Branch + PR URL
- Visual changes summary (3–5 bullets)
- QA verdict
- Next step
