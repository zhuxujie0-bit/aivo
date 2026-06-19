# Contract: projects-pg (项目存 PG,按账号跨设备同步)

Replaces the browser-localStorage project store (`src/lib/projects.ts`) with a
**server-side, per-`user_id`** store on the self-hosted PG. Frontend should call
these endpoints instead of reading/writing localStorage. Identity is the login
cookie (`engintel_uid` / `szyqai_user_id`); the frontend sends nothing extra —
the cookie is automatic on same-origin `fetch`. All ownership is enforced
server-side (a user can only read/write/delete **their own** projects).

`/api/projects` is in `PROTECTED_PREFIXES` (src/proxy.ts) — same login gate as
`/agent`. Fail-soft: when the DB is unconfigured/down the list endpoints return
empty and writes 200 no-op (frontend should treat a missing project as "not
saved yet", not an error).

## Types

```ts
// list item (card metadata — no heavy `data`)
interface ProjectMeta {
  id: string;          // client-generated, e.g. "p_xxx" (newProjectId())
  title: string;
  thumbnail: string;   // first generated image url (card cover); "" if none yet
  favorite: boolean;
  updatedAt: number;   // epoch ms
  createdAt: number;   // epoch ms
}

// full project (when opening one)
interface ProjectData {
  messages: unknown[];
  selectedImage: string | null;
  selectedVideo: string | null;
  canvas: { items: unknown[]; offset: { x: number; y: number }; zoom: number } | null;
}
```

## GET /api/projects — list current user's projects (newest first)

- Auth: login cookie. Not logged in / DB down → `{ projects: [] }` (200, never 401).
- Response: `{ projects: ProjectMeta[] }`, ordered by `updatedAt` desc.

```jsonc
// 200
{ "projects": [
  { "id": "p_abc", "title": "夏季连衣裙详情图", "thumbnail": "https://...jpg",
    "favorite": false, "updatedAt": 1718200000000, "createdAt": 1718100000000 }
] }
```

## GET /api/projects/[id] — open one project (owner-scoped)

- Auth: required → `401 { error }` if not logged in.
- Owner-scoped: another user's id (or unknown id) → `{ project: null }` (200), **not** their data.
- Response: `{ project: { data, title, thumbnail, favorite } | null }`.

```jsonc
// 200 (found & owned)
{ "project": {
  "title": "夏季连衣裙详情图",
  "thumbnail": "https://...jpg",
  "favorite": false,
  "data": { "messages": [], "selectedImage": null, "selectedVideo": null, "canvas": null }
} }
// 200 (not found / not owned)
{ "project": null }
```

## PUT /api/projects/[id] — create-or-update (partial upsert)

- Auth: required → `401 { error }` if not logged in.
- `id` comes from the client (`newProjectId()`); the same `id` upserts.
- Body — **all fields optional**; only the keys you send are written. First PUT
  for a new `id` creates the row (omitted fields take table defaults).

```jsonc
// request body
{
  "title": "夏季连衣裙详情图",     // optional
  "thumbnail": "https://...jpg",   // optional
  "data": {                        // optional — whole ProjectData blob
    "messages": [],
    "selectedImage": null,
    "selectedVideo": null,
    "canvas": null
  },
  "favorite": true                 // optional
}
```

- Response: `{ ok: true, project: ProjectMeta }` (the refreshed card metadata,
  so the UI can update the list without a re-fetch). DB down → `{ ok: false }`.
- Ownership: a PUT to an `id` already owned by **another** user does **not**
  overwrite it (the upsert's update is `WHERE projects.user_id = <you>`) → returns
  `{ ok: false }`. Use a fresh `newProjectId()` per new conversation.

```jsonc
// 200
{ "ok": true, "project": {
  "id": "p_abc", "title": "夏季连衣裙详情图", "thumbnail": "https://...jpg",
  "favorite": true, "updatedAt": 1718200000000, "createdAt": 1718100000000 } }
```

## DELETE /api/projects/[id] — delete one (owner-scoped)

- Auth: required → `401 { error }` if not logged in.
- Owner-scoped (only deletes if it's yours). Idempotent.
- Response: `{ ok: true }`.

## Notes for Frontend

- **Favorite toggle** (我的收藏): send `PUT /api/projects/[id] { favorite: true|false }`.
  No separate endpoint — it's just a partial upsert field. The list returns each
  project's `favorite`, so 我的收藏 = client-side filter on `favorite === true`.
- **Title / thumbnail are NOT auto-derived server-side.** The old localStorage
  store derived them from message content; the frontend should keep deriving them
  (first user message → title, first generated image → thumbnail) and send them on
  PUT. If you omit them, they keep their previous stored value (defaults `""` on
  first create).
- **Save cadence:** debounce PUTs (e.g. after each generation / on conversation
  change) rather than per keystroke — the whole `data` blob is replaced each PUT.
- No SSE here — all plain JSON.
