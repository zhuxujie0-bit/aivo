# @qa-tester: feat/heygen-ai-clipping — code-review PASS, ready for QA

Verdict: **PASS-WITH-FIXES** (0 Blocker, 2 Should-fix, both documented tradeoffs — no QA blocker).
Auth verified enforced (`/api/heygen` in active `proxy.ts` matcher), tsc clean, brand lock clean.

Worth exercising in QA:
- Upload path AND the 501 → paste-link fallback (set/unset `BLOB_READ_WRITE_TOKEN`).
- Insufficient-credits (402) inline banner on submit.
- Poll → completed → clips ranked by virality + auto-saved to 我的资产.
- Failed/cancelled job → retry button (note: a failed job does NOT refund the 150 credits — known, see review item 1).

Full review: `.team/reviews/heygen-ai-clipping.md`
