# Agent Clip Count Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a usable `/agent/clip` flow in this branch with a `1-10` clip picker, `30s+` recommendation, automatic sub-30-second source preparation, current clip API mapping, and clip-pack result/history handling.

**Architecture:** First restore the clip surface into this branch, because the current checkout does not contain `/agent/clip`, `/api/clip`, or `/api/clip-status`. Then add a focused short-video preparation helper and update the HeyGen client to the current `/v3/clips` contract. Persist clip-pack metadata in `generated_assets.meta` and surface both the current job result and recent clip jobs from `/agent/clip`.

**Tech Stack:** Next.js App Router, React, TypeScript, node:test, PostgreSQL `generated_assets`, `ffmpeg`/`ffprobe`, `@fal-ai/client`, HeyGen REST API.

---

## File Structure

- Create: `src/app/agent/clip/page.tsx`
  - Dedicated clip wizard UI and recent clip-job history.
- Create: `src/app/api/clip/route.ts`
  - Authenticated clip submit route with credit charge, duration probe, and optional preprocessing.
- Create: `src/app/api/clip-status/route.ts`
  - Clip polling route that persists clip-pack completion/failure.
- Create: `src/lib/clip-source.ts`
  - Server-side duration probing and `<30s` freeze-frame-plus-silence preparation.
- Create: `src/lib/url-guard.ts`
  - Public-HTTPS SSRF guard for caller-supplied clip input URLs.
- Create: `supabase/migrations/0017_generated_assets_clip_meta.sql`
  - Adds `meta jsonb` to `generated_assets` for clip request/result metadata.
- Create: `tests/clip-regression.test.mjs`
  - String-level regression coverage for clip UI, API mapping, preprocessing, and persistence.
- Modify: `src/lib/heygen.ts`
  - Replace legacy `/v3/ai-clipping` helpers with current `/v3/clips`.
- Modify: `src/lib/generated-assets.ts`
  - Persist `meta`, expose full clip-pack URLs, and keep first-video compatibility.
- Modify: `src/lib/generations.ts`
  - Extend the history contract with `video_urls` and `meta`.
- Modify: `src/app/api/generations/route.ts`
  - Return the extended generation contract unchanged to callers.
- Modify: `src/proxy.ts`
  - Protect `/api/clip` and `/api/clip-status`.

### Task 1: Restore The Clip Surface In This Branch

**Files:**
- Create: `tests/clip-regression.test.mjs`
- Create: `src/app/agent/clip/page.tsx`
- Create: `src/app/api/clip/route.ts`
- Create: `src/app/api/clip-status/route.ts`
- Modify: `src/proxy.ts`

- [ ] **Step 1: Write the failing regression test for the missing clip surface**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function read(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

test("clip surface exists and is auth-protected", async () => {
  const proxySrc = await read("src/proxy.ts");
  assert.match(proxySrc, /\/api\/clip/, "proxy must protect /api/clip");
  assert.match(proxySrc, /\/api\/clip-status/, "proxy must protect /api/clip-status");

  const pageSrc = await read("src/app/agent/clip/page.tsx");
  assert.match(pageSrc, /How many clips do you want\\?/, "clip page must render the clip-count prompt");
  assert.match(pageSrc, /Recommended: 30s\\+ source video/, "clip page must show the 30s recommendation");

  const routeSrc = await read("src/app/api/clip/route.ts");
  assert.match(routeSrc, /clipCount|maxClips/, "clip submit route must accept clip count");

  const statusSrc = await read("src/app/api/clip-status/route.ts");
  assert.match(statusSrc, /Generated .* of up to|returnedClipCount|clips:/, "clip status route must handle clip-pack completion");
});
```

- [ ] **Step 2: Run the targeted test to verify it fails**

Run: `node --test tests/clip-regression.test.mjs`

Expected: FAIL with `ENOENT` for `src/app/agent/clip/page.tsx` and missing `/api/clip` assertions in `src/proxy.ts`.

- [ ] **Step 3: Create the baseline clip page and routes**

```tsx
// src/app/agent/clip/page.tsx
"use client";

import { useMemo, useState } from "react";

const CLIP_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export default function ClipStudioPage() {
  const [clipCount, setClipCount] = useState(5);
  const helper = useMemo(
    () => `We'll generate up to ${clipCount} clips. Shorter videos may produce fewer usable highlights.`,
    [clipCount],
  );

  return (
    <section>
      <h2>How many clips do you want?</h2>
      <p>Recommended: 30s+ source video</p>
      <div>{CLIP_OPTIONS.map((n) => <button key={n} onClick={() => setClipCount(n)}>{n}</button>)}</div>
      <p>{helper}</p>
    </section>
  );
}
```

```ts
// src/proxy.ts
const PROTECTED_PREFIXES = [
  "/agent",
  "/api/agent",
  "/api/clip",
  "/api/clip-status",
  // existing prefixes...
];
```

```ts
// src/app/api/clip/route.ts
import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json({ clipJobId: "stub" });
}
```

```ts
// src/app/api/clip-status/route.ts
import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({ status: "pending", progress: 0, clips: [] });
}
```

- [ ] **Step 4: Run the targeted test to verify the surface exists**

Run: `node --test tests/clip-regression.test.mjs`

Expected: PASS for the surface-exists assertions, with later tests still failing once they are added in Tasks 2-4.

- [ ] **Step 5: Commit the baseline clip surface**

```bash
git add tests/clip-regression.test.mjs src/app/agent/clip/page.tsx src/app/api/clip/route.ts src/app/api/clip-status/route.ts src/proxy.ts
git commit -m "feat: restore clip surface in branch"
```

### Task 2: Add Current Clip API Mapping And Short-Video Preparation

**Files:**
- Modify: `tests/clip-regression.test.mjs`
- Create: `src/lib/url-guard.ts`
- Create: `src/lib/clip-source.ts`
- Modify: `src/lib/heygen.ts`

- [ ] **Step 1: Extend the regression test for current clip API mapping and ffmpeg preparation**

```js
test("clip backend uses current clip api and short-video preparation", async () => {
  const heygenSrc = await read("src/lib/heygen.ts");
  assert.match(heygenSrc, /\/v3\/clips/, "HeyGen client must use /v3/clips");
  assert.match(heygenSrc, /max_clips/, "HeyGen client must map clip count to max_clips");
  assert.doesNotMatch(heygenSrc, /duration_types/, "legacy duration_types must be removed");

  const sourceSrc = await read("src/lib/clip-source.ts");
  assert.match(sourceSrc, /ffprobe/, "clip source helper must probe duration with ffprobe");
  assert.match(sourceSrc, /tpad=stop_mode=clone/, "short-video prep must freeze-frame extend video");
  assert.match(sourceSrc, /apad/, "short-video prep must pad audio with silence");

  const guardSrc = await read("src/lib/url-guard.ts");
  assert.match(guardSrc, /isSafePublicHttpsUrl/, "clip routes need a public https SSRF guard");
});
```

- [ ] **Step 2: Run the targeted test to verify it fails**

Run: `node --test tests/clip-regression.test.mjs`

Expected: FAIL because `src/lib/clip-source.ts` and `src/lib/url-guard.ts` do not exist yet, and `src/lib/heygen.ts` still contains `/v3/ai-clipping` / `duration_types`.

- [ ] **Step 3: Implement the URL guard, duration probe, source preparation, and new HeyGen clip helpers**

```ts
// src/lib/url-guard.ts
export function isSafePublicHttpsUrl(raw: string): boolean {
  let url: URL;
  try { url = new URL(raw); } catch { return false; }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost")) return false;
  if (host.startsWith("[") || /^127\./.test(host) || /^10\./.test(host)) return false;
  if (/^192\.168\./.test(host) || /^169\.254\./.test(host)) return false;
  if (/^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host)) return false;
  if (host === "metadata" || host.endsWith(".internal") || host.endsWith(".local")) return false;
  return true;
}
```

```ts
// src/lib/clip-source.ts
export interface PreparedClipSource {
  sourceUrl: string;
  originalDurationSeconds: number;
  preparedDurationSeconds: number;
  prepared: boolean;
}

export async function prepareClipSource(videoUrl: string): Promise<PreparedClipSource> {
  const originalDurationSeconds = await probeDurationSeconds(videoUrl);
  if (originalDurationSeconds >= 30) {
    return {
      sourceUrl: videoUrl,
      originalDurationSeconds,
      preparedDurationSeconds: originalDurationSeconds,
      prepared: false,
    };
  }

  const padSeconds = Math.max(0, 30 - originalDurationSeconds);
  const out = await runFfmpegPad(videoUrl, padSeconds);
  const sourceUrl = await fal.storage.upload(new Blob([new Uint8Array(out)], { type: "video/mp4" }));
  return { sourceUrl, originalDurationSeconds, preparedDurationSeconds: 30, prepared: true };
}

// ffmpeg args must include:
// -vf tpad=stop_mode=clone:stop_duration=<padSeconds>
// -af apad=pad_dur=<padSeconds>
```

```ts
// src/lib/heygen.ts
export interface SubmitClipJobArgs {
  videoUrl: string;
  maxClips: number;
  instruction?: string;
  aspectRatio?: "9:16" | "1:1" | "16:9";
  enableCaption?: boolean;
  title?: string;
}

export async function submitClipJob(args: SubmitClipJobArgs): Promise<string> {
  const json = await heygenFetch("/v3/clips", {
    method: "POST",
    body: JSON.stringify({
      video: { type: "url", url: args.videoUrl },
      max_clips: Math.min(10, Math.max(1, Math.trunc(args.maxClips))),
      instruction: args.instruction,
      aspect_ratio: args.aspectRatio ?? "9:16",
      enable_caption: args.enableCaption !== false,
      title: args.title?.slice(0, 255),
    }),
  });
  return String(json?.data?.clip_job_id ?? json?.clip_job_id ?? "");
}

export async function getClipJobStatus(id: string): Promise<AiClippingStatus> {
  const json = await heygenFetch(`/v3/clips/${id}`, { method: "GET" });
  const d = json?.data ?? {};
  // normalize d.clips[] to ClipResult[]
  return { status, progress, clips };
}
```

- [ ] **Step 4: Run the targeted test to verify the new contract and prep helper**

Run: `node --test tests/clip-regression.test.mjs`

Expected: PASS for `/v3/clips`, `max_clips`, `ffprobe`, `tpad=stop_mode=clone`, and `apad` assertions.

- [ ] **Step 5: Commit the provider-mapping and preprocessing helpers**

```bash
git add tests/clip-regression.test.mjs src/lib/url-guard.ts src/lib/clip-source.ts src/lib/heygen.ts
git commit -m "feat: add clip source preparation and current clip api mapping"
```

### Task 3: Persist Clip-Pack Metadata And Wire Submit/Status Routes

**Files:**
- Modify: `tests/clip-regression.test.mjs`
- Create: `supabase/migrations/0017_generated_assets_clip_meta.sql`
- Modify: `src/lib/generated-assets.ts`
- Modify: `src/lib/generations.ts`
- Modify: `src/app/api/generations/route.ts`
- Modify: `src/app/api/clip/route.ts`
- Modify: `src/app/api/clip-status/route.ts`

- [ ] **Step 1: Extend the regression test for clip metadata persistence**

```js
test("clip jobs persist full clip-pack metadata", async () => {
  const migrationSrc = await read("supabase/migrations/0017_generated_assets_clip_meta.sql");
  assert.match(migrationSrc, /ADD COLUMN IF NOT EXISTS meta JSONB/i, "generated_assets must gain a meta jsonb column");

  const assetsSrc = await read("src/lib/generated-assets.ts");
  assert.match(assetsSrc, /meta:/, "generated assets type must include meta");
  assert.match(assetsSrc, /video_urls|a\.urls/, "generated assets mapper must preserve all clip urls");

  const routeSrc = await read("src/app/api/clip/route.ts");
  assert.match(routeSrc, /prepareClipSource/, "clip submit route must prepare short sources");
  assert.match(routeSrc, /requestedClipCount/, "clip submit route must persist requested clip count");

  const statusSrc = await read("src/app/api/clip-status/route.ts");
  assert.match(statusSrc, /returnedClipCount/, "clip status route must persist returned clip count");
  assert.match(statusSrc, /markDone/, "clip status route must persist all returned clip urls");
});
```

- [ ] **Step 2: Run the targeted test to verify it fails**

Run: `node --test tests/clip-regression.test.mjs`

Expected: FAIL because `generated_assets` has no `meta` column and the clip routes are still stubs.

- [ ] **Step 3: Implement metadata storage and real submit/status wiring**

```sql
-- supabase/migrations/0017_generated_assets_clip_meta.sql
ALTER TABLE generated_assets
  ADD COLUMN IF NOT EXISTS meta JSONB NOT NULL DEFAULT '{}'::jsonb;
```

```ts
// src/lib/generated-assets.ts
export interface GeneratedAsset {
  // existing fields...
  meta: Record<string, unknown> | null;
}

export async function createPending(args: CreatePendingArgs): Promise<GeneratedAsset | null> {
  // INSERT ... meta
}

export async function markDone(
  id: string,
  urls: string[],
  opts?: { thumbnailUrl?: string; meta?: Record<string, unknown> },
): Promise<GeneratedAsset | null> {
  // SET urls = $2::jsonb, thumbnail_url = $3, meta = COALESCE(meta, '{}'::jsonb) || $4::jsonb
}

function toGeneration(a: GeneratedAsset): Generation {
  return {
    id: a.id,
    thumbnail_url: a.thumbnail_url ?? a.urls[0] ?? "",
    media_type: a.kind === "video" ? "video" : "image",
    images: a.kind === "video" ? [] : a.urls,
    video_url: a.kind === "video" ? a.urls[0] ?? null : null,
    video_urls: a.kind === "video" ? a.urls : [],
    meta: a.meta ?? null,
    prompt_preview: a.prompt_preview ?? "",
    context: a.context ?? "",
    created_at: a.created_at,
  };
}
```

```ts
// src/app/api/clip/route.ts
const prepared = await prepareClipSource(videoUrl.trim());
const clipJobId = await submitClipJob({
  videoUrl: prepared.sourceUrl,
  maxClips: clipCount,
  instruction: typeof prompt === "string" ? prompt : undefined,
  aspectRatio,
  enableCaption: captions,
  title: typeof title === "string" ? title : undefined,
});

await createPending({
  userId,
  kind: "video",
  provider: "heygen",
  requestId: clipJobId,
  model: HEYGEN_CLIP_MODEL,
  cost: HEYGEN_CLIP_COST,
  chargeRef,
  chargeReason: "heygen-clip",
  promptPreview: (titleStr || "AI 视频剪辑").slice(0, 280),
  context: "heygen-clip",
  meta: {
    requestedClipCount: clipCount,
    originalDurationSeconds: prepared.originalDurationSeconds,
    preparedDurationSeconds: prepared.preparedDurationSeconds,
    sourcePrepared: prepared.prepared,
  },
});
```

```ts
// src/app/api/clip-status/route.ts
const completed = result.clips.filter((c) => c.status === "completed" && c.videoUrl);
await markDone(jobRow.id, completed.map((c) => c.videoUrl), {
  thumbnailUrl: completed[0]?.thumbnailUrl,
  meta: {
    returnedClipCount: completed.length,
    clipIds: completed.map((c) => c.id),
  },
});
```

- [ ] **Step 4: Run the targeted test to verify metadata persistence wiring**

Run: `node --test tests/clip-regression.test.mjs`

Expected: PASS for `meta jsonb`, `prepareClipSource`, `requestedClipCount`, `returnedClipCount`, and full-URL persistence assertions.

- [ ] **Step 5: Commit the persistence and route wiring**

```bash
git add tests/clip-regression.test.mjs supabase/migrations/0017_generated_assets_clip_meta.sql src/lib/generated-assets.ts src/lib/generations.ts src/app/api/generations/route.ts src/app/api/clip/route.ts src/app/api/clip-status/route.ts
git commit -m "feat: persist clip pack metadata"
```

### Task 4: Finish The Clip UX, Results Copy, And Recent History

**Files:**
- Modify: `tests/clip-regression.test.mjs`
- Modify: `src/app/agent/clip/page.tsx`

- [ ] **Step 1: Extend the regression test for the final UX and recent-history rendering**

```js
test("clip page uses 1-10 picker, short-source messaging, and recent clip history", async () => {
  const pageSrc = await read("src/app/agent/clip/page.tsx");
  assert.match(pageSrc, /\\[1, 2, 3, 4, 5, 6, 7, 8, 9, 10\\]/, "clip page must expose a literal 1-10 picker");
  assert.match(pageSrc, /Short source, we'll prep it automatically/, "clip page must show the short-source helper state");
  assert.match(pageSrc, /Generated .* of up to/, "clip page must show partial-success copy");
  assert.match(pageSrc, /fetch\\(\"\\/api\\/generations\"/, "clip page must load recent clip history");
  assert.match(pageSrc, /video_urls/, "clip page must render all clip urls from recent jobs");
  assert.doesNotMatch(pageSrc, /durationTypes/, "clip page must not use the legacy duration selector");
});
```

- [ ] **Step 2: Run the targeted test to verify it fails**

Run: `node --test tests/clip-regression.test.mjs`

Expected: FAIL because the page still lacks duration probing, result copy, and recent-history rendering.

- [ ] **Step 3: Implement the final page behavior**

```tsx
// src/app/agent/clip/page.tsx
const CLIP_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

const [clipCount, setClipCount] = useState(5);
const [sourceDurationSeconds, setSourceDurationSeconds] = useState<number | null>(null);
const [recentClips, setRecentClips] = useState<Generation[]>([]);

const sourceState =
  sourceDurationSeconds == null
    ? "Recommended: 30s+ source video"
    : sourceDurationSeconds >= 30
      ? "30s+ recommended"
      : "Short source, we'll prep it automatically";

const resultHeadline =
  jobStatus === "completed"
    ? `Generated ${clips.length} of up to ${clipCount} clips`
    : "Generating clips";

useEffect(() => {
  fetch("/api/generations")
    .then((r) => r.json())
    .then((data) => {
      const rows = Array.isArray(data?.generations) ? data.generations : [];
      setRecentClips(rows.filter((g) => g.context === "heygen-clip"));
    })
    .catch(() => {});
}, []);

// render each recent job with:
// const urls = g.video_urls?.length ? g.video_urls : g.video_url ? [g.video_url] : [];
// urls.map((url) => <video key={url} src={url} controls />)
```

- [ ] **Step 4: Run the full regression suite**

Run: `npm test`

Expected: PASS for:
- `tests/clip-regression.test.mjs`
- `tests/watermark-regression.test.mjs`
- `tests/referral-withdrawals-regression.test.mjs`

- [ ] **Step 5: Commit the final clip UX**

```bash
git add tests/clip-regression.test.mjs src/app/agent/clip/page.tsx
git commit -m "feat: finish clip count ux and recent history"
```

## Self-Review

- Spec coverage:
  - `1-10` picker: Task 1 + Task 4
  - `30s+` recommendation and short-source messaging: Task 1 + Task 4
  - backend short-video preparation: Task 2 + Task 3
  - current `max_clips` API mapping: Task 2 + Task 3
  - clip-pack persistence with metadata: Task 3
  - partial-success results and recent history: Task 4
- Placeholder scan:
  - No `TODO`, `TBD`, or “implement later” placeholders remain.
- Type consistency:
  - `clipCount` is the client/server request field.
  - `maxClips` is the internal HeyGen helper field.
  - `requestedClipCount` / `returnedClipCount` are the persisted metadata keys.

