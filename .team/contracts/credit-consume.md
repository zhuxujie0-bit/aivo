# Contract: 算力扣费 (credit deduction)

Backend deducts real 算力 from the user's balance on every generation.
Policy: **charge BEFORE invoking fal/OpenAI; refund on failure.** A failed generation
costs nothing; concurrent generations can't overspend (DB row-lock in `consume_credits`).

Identity: `szyqai_user_id` cookie, with `DEV_USER_ID` env fallback for pre-login testing.
Graceful degradation: if Supabase isn't configured OR no userId resolves, charging is
skipped (dev/unconfigured envs and pre-login users keep generating).

---

## 402 — insufficient balance

When the balance is too low, the route returns **HTTP 402** instead of generating.

### JSON routes (`/api/generate-veo3`, `/api/generate-seeddance`, `/api/generate-video`, `/api/ai-tool/*`)
```http
HTTP/1.1 402 Payment Required
Content-Type: application/json
```
```json
{ "error": "insufficient_credits", "balance": 12, "needed": 40 }
```

### SSE routes (`/api/generate-stream`, `/api/generate-detail-page`)
The response status is **402** and the (single) SSE frame carries the same fields:
```
data: {"event":"error","code":"insufficient_credits","message":"算力不足","balance":12,"needed":40}
```
- `balance` — the user's current 算力 balance
- `needed` — the 算力 this generation would have cost

On any other failure (generation error after charge), the already-charged 算力 is
**refunded automatically** server-side; the frontend just sees the normal error event.

---

## Cost table (single source of truth: `src/lib/credit-costs.ts`)

| Generation | Route | 算力 cost |
|---|---|---|
| 图片生成（主图/场景/详情，每张） | `/api/generate-stream` | **20 × numImages** |
| 详情图（按 section 数：中文 8 / 海外 6，每 section 15） | `/api/generate-detail-page` | **120** (中文) / **90** (海外) |
| 视频 文生/图生（veo3） | `/api/generate-veo3` | **40** |
| 视频 参考图生（seeddance 种草） | `/api/generate-seeddance` | **50** |
| 视频 多模态（generate-video，按路径） | `/api/generate-video` | lipsync **45** · 口播 **55** · 首尾帧/kling **50** · 图生 **40** · 文生 **40** |
| AI抠图 | `/api/ai-tool/cutout` | **5** |
| AI超清 | `/api/ai-tool/enhance` | **5** |
| 图片翻译 | `/api/ai-tool/translate` | **5** |
| 无损放大 | `/api/ai-tool/upscale` | **10** |
| 局部重绘 | `/api/ai-tool/inpaint` | **10** |
| 智能延展 | `/api/ai-tool/outpaint` | **10** |
| 图文分离 | `/api/ai-tool/text-removal` | **10** |
| 换色 | `/api/ai-tool/recolor` | **10** |
| 换背景 | `/api/ai-tool/scene` | **10** |
| 重新生成 | `/api/ai-tool/regenerate` | **30** |
| 裁剪（本地 sharp，不调 AI） | `/api/ai-tool/crop` | **0**（不扣费） |

Numbers reconcile with the existing UI labels (`page.tsx` canvas menu `N算力`),
`workflow.ts` `deliverable.cost`, and `fal-media.ts` `COMPUTE_COST` — no new numbers invented.

---

## Notes for Frontend (separate follow-up — not wired yet)

When a generation request returns **402** (or, for SSE, an error frame with
`code: "insufficient_credits"`):

1. Don't show a generic error toast. Show **「算力不足 → 去充值」**.
2. Open the wallet/会员 overlay (the existing 算力包 + VIP overlay reachable from the
   sidebar 钱包 badge).
3. Optionally surface `balance` / `needed` (e.g. 「当前 12 算力，本次需要 40」).

Detecting 402:
- JSON `fetch`: check `res.status === 402`, then `await res.json()` → `{ balance, needed }`.
- SSE `getReader()`: parse each `data:` line; if `obj.code === "insufficient_credits"`
  (or `res.status === 402` on the response), trigger the same 充值 flow and stop reading.

The balance shown in the wallet should refresh from `/api/user/me` (or a balance endpoint)
after a successful generation, since the server has decremented `users.credits`.

---

## Migration

`supabase/migrations/0005_consume_credits.sql` adds:
- `credit_ledger.ref` column + partial unique index `uq_ledger_ref(ref) WHERE ref IS NOT NULL`
- `consume_credits(p_user_id, p_amount, p_reason, p_ref)` → row-locks the user, raises
  `insufficient_credits` if `credits < amount`, else decrements + writes a `-amount` ledger
  row, returns the new balance. Same-`p_ref` retry is a no-op (idempotent).
- `refund_credits(p_user_id, p_amount, p_reason, p_ref)` → increments + writes `+amount`
  ledger row, idempotent on its own ref. (Server uses `refund:<chargeRef>` so it never
  collides with the original charge's ref under the unique index.)

This migration is applied to the user's Supabase later, with the other migrations.
Full live e2e (充值 → 生成扣费 → 余额减少) requires `0005` applied. RPC logic verified
in-process via pglite (17/17 assertions: charge deducts + ledger row; insufficient raises
+ no deduct; refund restores; same-ref no-op).
