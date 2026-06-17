# Contract — Agent Mode (智能体模式) Phase 1 MVP build

**Branch:** `feat/agent-mode` (based on `origin/main`)
**Built by:** api-dev (loop + tools + routes + PG store) + frontend-dev (timeline + page wiring)
**Spec:** `.team/design-specs/agent-mode.md` §6 (Phase 1 — Plan-and-Execute over existing tools)
**Status:** built, tsc clean (only the 2 known pre-existing `.next/types` errors), `npm run build` OK, pushed for review. **Not deployed, not merged.**

> Phase 1 = **plan-and-execute over the existing generation routes**. Zero new generation logic — every tool is a thin wrapper around calls the shipped routes already make. Heuristic eval only (did the tool return ≥1 url?). The Phase 2 LLM-as-judge / evaluate→retry loop is **deferred** (see end).

---

## What shipped

### New files
| File | Role |
|---|---|
| `src/lib/agent/tools.ts` | Tool registry + dispatcher (spec §2.2). Thin wrappers around the same fal/OpenAI calls as `/api/expand-prompt`, `/api/generate-stream`, `/api/generate-detail-page`, `/api/generate-veo3`, `/api/generate-seeddance`. Video submits to the fal queue and returns a `requestId` for client-poll + observe. |
| `src/lib/agent/run-state.ts` | `AgentRun`/`AgentStep` types + **self-hosted PG** persistence via `getPool()` (mirrors `spokesperson-jobs.ts`). Create-on-use table bootstrap. |
| `src/lib/agent/planner.ts` | `buildPlannerSystemPrompt()` (CoT style) → calls **GPT-5.4** (`OPENAI_TEXT_MODEL`) → validated `{ plan, steps[] }`. |
| `src/lib/agent/loop.ts` | The controller: debit→dispatch→observe→append, server-side hard caps every turn, stop-flag check, heuristic eval, refund-on-no-asset. Transport-agnostic `AsyncGenerator<StepEvent>`. |
| `src/app/api/agent/run/route.ts` | SSE route running the loop (`maxDuration=300`, SSE_HEADERS like generate-detail-page). Plan-first with estimate gate; resumable via `?runId=`. |
| `src/app/api/agent/run/stop/route.ts` | Flips run `stop_requested=true` + `status='stopped'`. |
| `src/app/api/agent/run/observe/route.ts` | Records an externally-polled video result back into `steps[]` (refunds on poll-failure). |
| `src/components/Agent/AgentTimeline.tsx` | The 「智能体步骤」 panel (brand-locked via uiPrefs tokens). Live 算力 meter + prominent 停止. |
| `supabase/migrations/0010_agent_runs.sql` | `agent_runs` table (run header + jsonb steps). |

### Edited files (additive — manual flow fully intact)
| File | Change |
|---|---|
| `src/app/agent/inspiration/page.tsx` | Agent-Mode toggle in the prompt input (swaps 生成 → 启动智能体); `runAgent()` opens the SSE stream and switches on the event contract; `asset` events route into the **existing** `addImageToCanvas`; video submit→poll→observe→resume; renders `<AgentTimeline/>` from a canvas-toolbar 智能体 button. |
| `src/proxy.ts` | Added `'/api/agent'` to `PROTECTED_PREFIXES` (the `/api/generate` prefix does **not** cover `/api/agent/*`). Auth guard is `src/proxy.ts`, not `middleware.ts`. |

---

## How to toggle it (user-facing)

1. On `/agent/inspiration`, click the **智能体模式** pill (next to the **AI 优化** toggle in the prompt input). The 生成 button becomes **启动智能体** and the 智能体步骤 panel opens.
2. Type a high-level goal (e.g. `给这款香水做一套小红书种草套图 + 一条 15s 视频`) and click **启动智能体**.
3. The planner (GPT-5.4) emits a plan + a **预计消耗 N 算力** banner. If the estimate exceeds your balance you get a **继续 / 取消** gate.
4. Steps run top-to-bottom; images/detail sections land on the canvas live; the 算力 meter ticks; **停止** halts mid-run.

Toggling the pill off restores the untouched manual one-shot flow.

---

## SSE event contract (`POST /api/agent/run`)

Single long-lived SSE stream, `data: {...}\n\n` (same machinery the page already parses). `event` field switch:

| `event` | payload | UI effect |
|---|---|---|
| `run_started` | `{ runId, goal }` | open the 智能体步骤 panel |
| `planning` | `{}` | "正在规划…" shimmer |
| `plan` | `{ plan[], estimatedCredits, maxCredits, balance, needsConfirm }` | render steps as pending; show 预计消耗 banner + 继续/取消 gate if `needsConfirm` |
| `step_started` | `{ id, index, tool, title }` | row → running spinner |
| `step_progress` | `{ id, elapsed?, note?, sectionIndex?, sectionTitle? }` | row sub-progress (per-second tick / section label) |
| `asset` | `{ stepId, kind:'image'\|'video'\|'detail', url?, urls?, meta }` | **drop on canvas** via `addImageToCanvas` (detail = column by `meta.sectionIndex`) |
| `step_done` | `{ id, cost }` | row → done + 算力 chip |
| `step_retry` | `{ id, reason }` | row shows "未达标，正在重试" |
| `budget` | `{ spentCredits, stepCount, remaining }` | live 算力 meter |
| `paused` | `{ reason, stepId?, pending?{requestId,model} }` | `video_polling` → client polls `/api/video-status` then `/api/agent/run/observe`, re-opens stream with `?runId=`. `insufficient_credits` → top-up gate. |
| `stopped` | `{ reason }` | freeze timeline, keep partial results |
| `done` | `{ summary, totalCredits, assets[] }` | run-complete footer |
| `error` | `{ message, stepId? }` | row → failed; loop continues past non-critical failures |

**Resume / confirm:** re-POST `{ runId }` (resume on reconnect) or `{ runId, confirmed:true }` (after the estimate gate). `GET /api/agent/run?runId=` returns the run JSON (non-streaming, for rehydration/debug).

**Stop:** `POST /api/agent/run/stop { runId }`.
**Observe (video):** `POST /api/agent/run/observe { runId, stepId, videoUrl }` on success, or `{ runId, stepId, failed:true }` on poll-failure/timeout (refunds the video 算力 server-side).

---

## PG schema (`agent_runs`)

`supabase/migrations/0010_agent_runs.sql` (also create-on-use in `run-state.ts`):

```
agent_runs(
  id UUID PK default gen_random_uuid(),
  user_id TEXT NOT NULL,                 -- aligned with engintel_uid / credits (TEXT, like spokesperson_jobs)
  goal TEXT NOT NULL,
  status TEXT default 'planning',        -- planning|running|paused|stopped|done|failed
  plan JSONB default '[]',               -- human-readable string[]
  steps JSONB default '[]',              -- append-only AgentStep[] (incl. each step's produced asset)
  budget JSONB default '{}',             -- { maxSteps, maxCredits, spentCredits, stepCount }
  stop_requested BOOLEAN default false,  -- 停止 → loop re-reads fresh each turn
  error TEXT,
  created_at/updated_at TIMESTAMPTZ
)
idx_agent_runs_user (user_id, created_at DESC)
```

Data layer mirrors `spokesperson-jobs.ts`: parameterised queries, jsonb written as `$n::jsonb` stringified, BIGINT→`Number()`, fail-soft `null/[]` when the pool is null. **Every** query is owner-scoped (`id = $ AND user_id = $`).

---

## Budget / safety (spec §4) — what's enforced

- **Debit-before-invoke** via `chargeForGeneration` (credit-guard, PG `consume_credits`). **Refund on no-asset** (heuristic: 0 urls) and on any thrown error — a failed gen never burns 算力. Idempotent ref `agent:<runId>:<stepId>:<attempt>`.
- **Hard caps enforced server-side at the top of every turn** (the model/client never controls them): `maxSteps=12`, `maxCredits=min(estimate×1.5, balance)`, `maxRetriesPerStep=1` (blind retry on hard error only), `wallClockBudget=5min`. A billable step is also pre-checked so `spent + estCost` can't exceed `maxCredits`.
- **Estimate gate:** plan shows `预计消耗 N 算力`; pauses for 继续/取消 when `estimate > balance`.
- **停止** flips the PG flag; the loop re-reads the fresh run each turn and halts gracefully (in-flight tool finishes, no new gen starts). The client also cancels its SSE reader.
- **Video** doesn't block the request: it bills at submit, persists the `requestId`, and the client polls + `/observe` (keeps each request under the Vercel 60s cap; `maxDuration=300` for headroom).

---

## Deferred to Phase 2 (NOT built)

- `POST /api/agent/evaluate` LLM-as-judge (score 3 axes) + `src/lib/agent/evaluate.ts` + `judge-prompt.ts`.
- The ReAct **evaluate→refine→regenerate** inner loop + re-planner turn; `maxRetriesPerStep` raised to 2.
- Optional evaluator sub-agent.
- Phase-1 uses **heuristic eval only** (tool returned ≥1 url) and **no per-asset quality judging**.

### Known Phase-1 limitations (acceptable for MVP)
- A video step that completes via `/observe` is surfaced client-side (`setSelectedVideo`) but, on a **cold reconnect from a different session**, the already-`done` video won't re-emit an `asset` event (the loop skips done steps). Resume is primarily for the 60s cap mid-run on the same client.
- `upload_reference` is a no-op placeholder — image upload happens client-side (File → fal CDN) **before** the run; the planner just references `imageUrl`.
