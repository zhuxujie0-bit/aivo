# `.team/` — Shared scratchpad for the ENGINTEL agent team

This folder is how the agent team coordinates. It's not code — it's a low-tech
"neural map" of inter-agent state. Agents read from + write to it during a build.

## Folders

| Folder | Written by | Read by | Purpose |
|--------|-----------|---------|---------|
| `contracts/` | API Dev | Frontend Dev | API endpoint shape (URL, request body, response shape) for each feature being built. Frontend Dev reads this before wiring up calls. |
| `design-specs/` | Graphic Designer | Frontend Dev | Premium polish briefs + new asset descriptions. Always references the locked brand palette (`#0d0d1a`, `#6B4EFF`, `#1a1a2e`, Noto Sans SC). |
| `reviews/` | Code Reviewer | Frontend Dev + API Dev | Diff findings (`/code-review` + `/security-review`), pass/changes-requested verdict. **Gate before QA** — devs clear 🔴 findings here first. |
| `qa-reports/` | QA Tester | Frontend Dev + API Dev | Bug findings, pass/fail summaries, screenshots. Devs read this to fix issues. |
| `research/` | Flyelep-scraper | Winston + any agent | Competitor (Flyelep.cn) research reports — workflows, tools, prompt patterns, gap analysis. |
| `messages/` | Any agent | Any agent | Short direct messages addressed to `@frontend-dev`, `@api-dev`, `@code-reviewer`, etc. Optional — most work flows through contracts/specs/reviews/reports above. |

## File naming convention

```
contracts/<task-slug>.md       e.g. contracts/translate-tool.md
design-specs/<task-slug>.md    e.g. design-specs/translate-tool.md
reviews/<task-slug>.md         e.g. reviews/translate-tool.md
qa-reports/<task-slug>.md      e.g. qa-reports/translate-tool.md
qa-reports/audit-YYYY-MM-DD.md e.g. qa-reports/audit-2026-06-06.md
research/<name>.md             e.g. research/flyelep-research.md
messages/<from>-to-<to>.md     e.g. messages/qa-to-frontend.md
```

## Rules

- Agents only **write** to files in their own owned folder
- Agents may **read** any folder
- Old files (>30 days) can be archived but not deleted without Winston's approval
- `messages/` is the only folder safe to overwrite during a session
