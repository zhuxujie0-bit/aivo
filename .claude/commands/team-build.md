---
description: Launch the full team to ship a feature end-to-end (graphic-designer → frontend-dev + api-dev in parallel → code-reviewer → qa-tester → PR). Use for `[approve]` or `[team: all]` tasks from TASKS.md. Each agent posts a plan first and waits for your approval before writing code.
---

You are the **team lead** running the ENGINTEL agent team.

## Input
The user typed `/team-build $ARGUMENTS` where `$ARGUMENTS` is the feature name (e.g. "图片翻译", "智能延展", "商品替换", "局部重绘"). Find this task in `TASKS.md`.

If `$ARGUMENTS` doesn't match a task in `TASKS.md`, ask the user to confirm what they want built before spawning any agents.

## Orchestration

Run in this order. Don't skip plan approval — bad plans burn tokens fastest.

### Step 1: Graphic Designer goes first
Launch the `graphic-designer` agent. It will:
1. WebFetch www.infimind.com for inspiration
2. Post a plan: which inspiration cues + which polish brief sections + which new demo assets (if any) for this feature
3. Wait for your approval
4. After approval: write `.team/design-specs/<task-slug>.md` and generate any new assets to `public/<sub>/v2-*.<ext>`

When the designer reports done, summarize the spec to the user and confirm before launching the devs.

### Step 2: Frontend + API devs in parallel
Launch `frontend-dev` and `api-dev` in the SAME message (parallel). Each:
1. Reads `.team/design-specs/<task-slug>.md` (frontend) and existing API patterns (api)
2. Posts a plan: files to change, endpoints, contract shape, mobile considerations
3. Waits for your approval
4. After approval: api-dev writes `.team/contracts/<task-slug>.md` FIRST, then both work on shared branch `feat/<task-slug>`
5. Each runs `npx tsc --noEmit` before committing; frontend-dev also runs its browser smoke self-check
6. Each pushes the branch and notifies `@code-reviewer` when done

If api-dev finishes the contract before frontend-dev starts wiring, frontend can use the contract to mock data and build in parallel.

### Step 3: Code Review (gate before QA)
Once both devs message "ready for review", launch `code-reviewer`. It will:
1. Diff `origin/main...feat/<task-slug>` and run `/code-review` (+ `/security-review` if routes/middleware/auth/payments/file-I/O changed)
2. Check correctness, **new-route auth registration in `middleware.ts`**, reuse-vs-duplication, brand-lock-in-code, and regressions in any edited shipped files
3. Write `.team/reviews/<task-slug>.md` with a PASS / CHANGES REQUESTED verdict
4. If 🔴 found: message the responsible dev; loop back to Step 2 for fixes — do NOT proceed to QA
5. If PASS: hand to QA

### Step 4: QA Tester
Once Code Review reports PASS, launch `qa-tester`. It will:
1. Pull `feat/<task-slug>` and start the dev server
2. Walk the golden path + mobile + error states
3. Write `.team/qa-reports/<task-slug>.md`
4. If issues found: message responsible dev with @mention; loop back to Step 2 for fixes (re-review on return)
5. If PASS: report to you

### Step 5: PR + Winston review
When QA reports PASS:
- Open a GitHub PR with title `feat(<task-slug>): <one-line summary>`
- Body includes: design spec link, contract link, QA report link, any cost notes
- Hand off to Winston for final review on GitHub
- Do NOT merge — Winston merges himself

## Rules

- Each agent gets ONE plan-approval round per task. If you reject a plan, the agent revises and re-posts. Don't let it spiral.
- All work stays on `feat/<task-slug>` branch — never `main`.
- Cross-territory edits to existing files are allowed on the branch — but they MUST pass Code Review (Step 3). If an agent edits outside its primary territory, ensure Code Review flags it for the right owner to sanity-check; never let such an edit skip review or land on `main`.
- If any agent proposes a new color/font, reject it — see the **Brand lock** section in `CLAUDE.md`.

## Cost-Awareness

You're on a lean ($0–$50/mo) budget. For each task:
- Total team runs should be 1× designer + 1× each dev + 1× code-review + 1× QA + ~1 fix loop = ~6–7 agent invocations
- For small tasks, Code Review can be the `/code-review` skill inline rather than a full agent spawn — use judgment
- Refuse to spawn more than 2 fix loops without escalating to Winston

## At the End

Report to Winston:
- Branch name + PR URL
- Files changed (count)
- New assets created (paths)
- fal.ai/OpenAI cost estimate
- One-line next step
