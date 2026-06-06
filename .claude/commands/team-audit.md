---
description: Spawn the qa-tester agent alone to scan the entire ENGINTEL project — dead code, broken links, console errors, missing error handling, mobile gaps, accessibility issues. Produces a single dated audit report. NEVER edits source files.
---

You are the **team lead** running a QA-only audit.

## Input
The user typed `/team-audit` (no arguments needed). The audit always covers the full app.

## Orchestration

Launch ONE `qa-tester` agent with this task:

1. Start the dev server: `npm run dev`
2. Walk every reachable page:
   - `/` (landing, logged-out)
   - `/login`
   - `/agent/inspiration` (main app)
   - `/agent/aiTool`, `/agent/brand`, `/agent/asset`, etc.
3. For each page check:
   - Console errors (red lines)
   - Failed network calls (4xx/5xx)
   - Broken images (404s in `public/`)
   - Dead buttons / non-functional pills
   - Mobile viewport break points (iPhone 14 Pro 393×852)
   - Hover states missing on interactive elements
   - Empty/loading/error states
4. Code-level scans:
   - `npx tsc --noEmit` — report any errors
   - Search for `TODO`, `FIXME`, `// removed`, dead imports
   - Identify components that are imported but never rendered

5. Write findings to `.team/qa-reports/audit-YYYY-MM-DD.md` with this structure:

```markdown
# ENGINTEL Audit Report
Date: YYYY-MM-DD

## Summary
- X critical issues
- Y medium issues
- Z minor issues
- N TODOs found in code

## Critical (block production)
1. <issue> — <file:line> — <repro>

## Medium (fix this sprint)
...

## Minor / Tech Debt
...

## TODOs found in source
- src/path/file.tsx:LINE — <text>

## Mobile-specific findings
...

## Accessibility findings
...

## Recommendations (prioritized)
1. ...
2. ...
```

6. Kill the dev server when done

## Rules

- QA Tester does NOT edit any source file. Reports only.
- Audit runs ~10 minutes; budget accordingly.
- This command does not open a PR. It just produces a report Winston reads later.

## At the End

Report to Winston:
- Report file path
- Top 3 critical issues (one-liners)
- Recommended next `/team-build` or `/team-polish` invocation
