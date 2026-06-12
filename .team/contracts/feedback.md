# Contract: feedback submission

Branch: `feat/assets-menu-i18n`

## Endpoint
- Method: `POST`
- Path: `/api/feedback`
- Auth: protected (requires `szyqai_auth=valid` cookie — registered in `src/proxy.ts` `PROTECTED_PREFIXES`). The feedback modal lives inside `/agent/*`, so the user is already logged in; the cookie rides along automatically. No extra header needed.
- Content-Type: `application/json`

## Request body
```json
{
  "message": "string (required, non-empty after trim, max 2000 chars)",
  "page": "string (optional context — e.g. the current route like '/agent/inspiration')"
}
```

## Responses

| Status | Body | When |
|--------|------|------|
| 200 | `{ "ok": true }` | Stored successfully |
| 400 | `{ "error": "反馈内容不能为空" }` | `message` missing / empty / whitespace-only |
| 400 | `{ "error": "反馈内容过长" }` | `message` > 2000 chars |
| 400 | `{ "error": "请求格式有误" }` | Body is not valid JSON |
| 500 | `{ "error": "反馈提交失败，请稍后再试" }` | Persistence failed (generic — no internal details leaked) |

Note: error messages are Chinese UI strings safe to surface to the user. Internal error detail is logged server-side via `console.error` only.

## Notes for Frontend
- Plain `fetch`, not SSE:
  ```ts
  const res = await fetch("/api/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, page: window.location.pathname }),
  });
  const data = await res.json();
  if (res.ok && data.ok) { /* show success */ }
  else { /* show data.error (already user-safe Chinese) */ }
  ```
- Disable the submit button while the request is in flight; re-enable on response.
- Client-side, also block empty submissions and cap the textarea at 2000 chars so the user gets instant feedback before the round-trip (server still enforces both).
- `page` is optional — recommend sending `window.location.pathname` for context.
- Fast endpoint (single DB insert) — no progress/streaming needed, expect < 1s.

## Persistence — chosen method
**Primary: Supabase `feedback` table.** Durable in production: ENGINTEL deploys on Vercel (Hobby), whose runtime filesystem is read-only, so a JSON-file store would not survive there. Supabase is the only durable option in prod, and Winston can read submissions directly from the Supabase dashboard. The existing anon-key client (`src/lib/supabase.ts`) already performs writes (`saveConversation` upsert), so anon writes work in this project.

**Fallback: gitignored atomic JSON file** (`src/lib/feedback.json`, same atomic-write pattern as `src/lib/api-keys.ts`). Used automatically if Supabase is unconfigured or the insert errors — guarantees nothing is lost in local dev or before the table/RLS is provisioned.

### Supabase setup required (one-time — run in the Supabase SQL editor before prod relies on it)
The `feedback` table does not exist yet. Default RLS denies anon inserts until a policy is added:
```sql
create table if not exists feedback (
  id uuid primary key default gen_random_uuid(),
  message text not null,
  page text,
  created_at timestamptz not null default now()
);
alter table feedback enable row level security;
create policy "anon can insert feedback"
  on feedback for insert to anon with check (true);
```
Until this runs, the endpoint still works (file-store fallback in dev). In prod on Vercel without the table, inserts fail and the read-only FS fallback also fails → the user sees the generic 500 message. **Action for Winston:** run the SQL above so production feedback is captured.

## Files
- `src/app/api/feedback/route.ts` — POST handler + validation
- `src/lib/feedback.ts` — `saveFeedback()` (Supabase primary, file fallback)
- `src/proxy.ts` — `/api/feedback` added to `PROTECTED_PREFIXES`
