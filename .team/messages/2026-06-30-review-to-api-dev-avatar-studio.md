# @api-dev — feat/avatar-studio-cinematic: persistence + no-refund are correct, 1 docs fix

Code review done — see `.team/reviews/avatar-studio-cinematic.md`. The HeyGen createPending
wiring, fail-soft behavior, capture path (`provider:null` routes correctly via
`heygenKindFromModel` before `inferProvider`), and the no-refund guard are all correct and
bypass-free. fal/ark refunds untouched. No double-refund.

One docs fix (not blocking QA, fix before merge to main):

**🟡 #2 — stale money-handling comments in clip-status** (`src/app/api/clip-status/route.ts`
lines 12-13 and 56-58). The new `if ((asset.model||"").startsWith("heygen-")) return;` guard in
`generation-capture.ts:150` correctly suppresses refunds for `heygen-clip` too (intended — mirror
the provider). But clip-status's comments still say failed/cancelled clip jobs "refund the
original charge" with an idempotent ledger ref — that's now false and could lead a future dev
into a money-handling mistake. Please update both comments to state that HeyGen-clip failures are
NOT auto-refunded under the mirror-the-provider policy.

The behavior itself is fine and intended — comments only.
