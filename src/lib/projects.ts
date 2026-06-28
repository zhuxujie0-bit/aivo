// ── Projects ────────────────────────────────────────────────────────────────
// A "project" is one creative conversation: its chat messages, the selected
// image/video, and the infinite-canvas snapshot. New conversation = new project.
// Projects are listed on 我的资产 → 我的项目, and opening one re-enters its
// conversation at /agent/inspiration?project=<id>.
//
// Storage is **layered**: localStorage is the instant first-paint + offline /
// no-DB fallback (per-browser), and the server-side per-account PG store
// (`/api/projects`) is the source of truth that syncs across browsers/devices/
// incognito. Every API call is best-effort — on any failure (offline, DB down,
// logged out) we fall back to localStorage so the UI never stalls and data is
// never lost. All localStorage access is browser-only and SSR-guarded.

export interface ProjectMeta {
  id: string;
  title: string;
  thumbnail: string; // first generated image url (for the project card)
  favorite: boolean; // server-synced favorite flag (我的收藏)
  updatedAt: number;
  createdAt: number;
}

export interface ProjectData {
  messages: unknown[];
  selectedImage: string | null;
  selectedVideo: string | null;
  canvas: { items: unknown[]; offset: { x: number; y: number }; zoom: number } | null;
}

const INDEX_KEY = "szyqai_projects";
const LAST_KEY = "szyqai_last_project";
const dataKey = (id: string) => `szyqai_project_${id}`;

const hasLS = () => typeof window !== "undefined" && !!window.localStorage;

export function newProjectId(): string {
  // Time-ordered-ish + random suffix; Date.now is fine in the browser.
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

// ── localStorage layer (instant first paint + offline / no-DB fallback) ───────
// These keep the original synchronous behavior so the UI can paint immediately
// from cache before the server sync resolves.

export function listProjectsLocal(): ProjectMeta[] {
  if (!hasLS()) return [];
  try {
    const raw = localStorage.getItem(INDEX_KEY);
    const arr = raw ? (JSON.parse(raw) as ProjectMeta[]) : [];
    if (!Array.isArray(arr)) return [];
    // Tolerate index entries written by an older build (no `favorite` field).
    return arr
      .map((p) => ({ ...p, favorite: p.favorite ?? false }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

function writeIndex(list: ProjectMeta[]) {
  if (!hasLS()) return;
  try {
    localStorage.setItem(INDEX_KEY, JSON.stringify(list));
  } catch {}
}

export function getProjectLocal(id: string): ProjectData | null {
  if (!hasLS() || !id) return null;
  try {
    const raw = localStorage.getItem(dataKey(id));
    return raw ? (JSON.parse(raw) as ProjectData) : null;
  } catch {
    return null;
  }
}

// Persist a project's data and upsert its index entry. Title/thumbnail are
// derived from content so the project card stays meaningful without manual input.
// Returns the upserted index entry so callers (pushProject) can forward the
// derived title/thumbnail to the server PUT (which does NOT auto-derive them).
export function saveProjectLocal(id: string, data: ProjectData): ProjectMeta | null {
  if (!hasLS() || !id) return null;
  try {
    localStorage.setItem(dataKey(id), JSON.stringify(data));
  } catch {}
  const list = listProjectsLocal();
  const existing = list.find((p) => p.id === id);
  const now = Date.now();
  const title = deriveTitle(data, existing?.title);
  const thumbnail = deriveThumbnail(data) || existing?.thumbnail || "";
  let entry: ProjectMeta;
  if (existing) {
    existing.updatedAt = now;
    existing.title = title;
    existing.thumbnail = thumbnail;
    entry = existing;
  } else {
    entry = { id, title, thumbnail, favorite: false, createdAt: now, updatedAt: now };
    list.push(entry);
  }
  writeIndex(list);
  return entry;
}

export function deleteProjectLocal(id: string): void {
  if (!hasLS()) return;
  try {
    localStorage.removeItem(dataKey(id));
  } catch {}
  writeIndex(listProjectsLocal().filter((p) => p.id !== id));
  if (getLastProjectId() === id) clearLastProjectId();
}

export function renameProject(id: string, title: string): void {
  const list = listProjectsLocal();
  const p = list.find((x) => x.id === id);
  if (!p) return;
  p.title = title.trim() || p.title;
  writeIndex(list);
}

// Overwrite the cached index with the authoritative server list. Called after a
// successful GET /api/projects so the next instant paint reflects the server.
function writeServerIndex(list: ProjectMeta[]) {
  writeIndex([...list].sort((a, b) => b.updatedAt - a.updatedAt));
}

// Cache one project's full blob + sync its index entry from server metadata,
// preserving locally-derived title/thumbnail when the server hasn't stored them.
function cacheServerProject(
  id: string,
  data: ProjectData,
  meta: { title?: string; thumbnail?: string; favorite?: boolean },
): void {
  if (!hasLS() || !id) return;
  try {
    localStorage.setItem(dataKey(id), JSON.stringify(data));
  } catch {}
  const list = listProjectsLocal();
  const existing = list.find((p) => p.id === id);
  const now = Date.now();
  const title = (meta.title && meta.title.trim()) || existing?.title || deriveTitle(data);
  const thumbnail = meta.thumbnail || existing?.thumbnail || deriveThumbnail(data) || "";
  const favorite = meta.favorite ?? existing?.favorite ?? false;
  if (existing) {
    existing.title = title;
    existing.thumbnail = thumbnail;
    existing.favorite = favorite;
  } else {
    list.push({ id, title, thumbnail, favorite, createdAt: now, updatedAt: now });
  }
  writeIndex(list);
}

export function getLastProjectId(): string | null {
  if (!hasLS()) return null;
  try {
    return localStorage.getItem(LAST_KEY);
  } catch {
    return null;
  }
}

export function setLastProjectId(id: string): void {
  if (!hasLS()) return;
  try {
    localStorage.setItem(LAST_KEY, id);
  } catch {}
}

function clearLastProjectId() {
  if (!hasLS()) return;
  try {
    localStorage.removeItem(LAST_KEY);
  } catch {}
}

// ── Favorites (我的收藏) ───────────────────────────────────────────────────────
// Server-side `favorite` is now the source of truth (synced per account), but a
// localStorage id-set is kept as the offline / no-DB fallback so favoriting still
// works per-browser without a login.
const FAV_KEY = "szyqai_fav_projects";

export function listFavoriteIds(): string[] {
  if (!hasLS()) return [];
  try {
    const arr = JSON.parse(localStorage.getItem(FAV_KEY) ?? "[]") as string[];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function isFavorite(id: string): boolean {
  return listFavoriteIds().includes(id);
}

/** Set a project's local favorite flag (index entry + id-set). Returns the new state. */
function setFavoriteLocal(id: string, fav: boolean): boolean {
  if (!hasLS() || !id) return false;
  // Keep the standalone id-set in sync (offline fallback for 我的收藏).
  const set = new Set(listFavoriteIds());
  if (fav) set.add(id);
  else set.delete(id);
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify([...set]));
  } catch {}
  // Mirror onto the index entry so listProjectsLocal() carries `favorite`.
  const list = listProjectsLocal();
  const p = list.find((x) => x.id === id);
  if (p) {
    p.favorite = fav;
    writeIndex(list);
  }
  return fav;
}

/** Toggle a project's favorite state (local only); returns the new state. */
export function toggleFavorite(id: string): boolean {
  return setFavoriteLocal(id, !isFavorite(id));
}

// ── Server sync layer (best-effort; falls back to localStorage on any failure) ─
// Identity is the login cookie (automatic on same-origin fetch). Endpoints
// fail-soft server-side: when logged out / DB down the lists return [] and
// writes no-op, so a thrown/empty response here just means "use the local copy".

export async function fetchProjects(): Promise<ProjectMeta[]> {
  try {
    const res = await fetch("/api/projects", { cache: "no-store" });
    if (!res.ok) return listProjectsLocal();
    const json = (await res.json()) as { projects?: ProjectMeta[] };
    const projects = Array.isArray(json.projects) ? json.projects : [];
    // Logged-out / DB-down → server returns []. Don't wipe the local cache in
    // that case — keep showing the per-browser projects instead.
    if (projects.length === 0) return listProjectsLocal();
    const normalized = projects.map((p) => ({ ...p, favorite: p.favorite ?? false }));
    writeServerIndex(normalized);
    return normalized;
  } catch {
    return listProjectsLocal();
  }
}

export async function fetchProject(id: string): Promise<ProjectData | null> {
  if (!id) return null;
  try {
    const res = await fetch(`/api/projects/${encodeURIComponent(id)}`, { cache: "no-store" });
    if (!res.ok) return getProjectLocal(id);
    const json = (await res.json()) as {
      project?: { data?: ProjectData; title?: string; thumbnail?: string; favorite?: boolean } | null;
    };
    const proj = json.project;
    if (!proj || !proj.data) return getProjectLocal(id); // not found / not owned → local copy
    cacheServerProject(id, proj.data, { title: proj.title, thumbnail: proj.thumbnail, favorite: proj.favorite });
    return proj.data;
  } catch {
    return getProjectLocal(id);
  }
}

// Save instantly to localStorage (so the UI is consistent at once), then push to
// the server best-effort. Never throws — a failed PUT just means the project is
// only stored locally for now (it'll re-push on the next save).
export async function pushProject(id: string, data: ProjectData): Promise<void> {
  if (!id) return;
  const meta = saveProjectLocal(id, data); // instant local write + derived title/thumbnail
  try {
    await fetch(`/api/projects/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: meta?.title,
        thumbnail: meta?.thumbnail,
        favorite: meta?.favorite,
        data,
      }),
    });
  } catch {
    // best-effort: local copy already saved
  }
}

// Delete locally (instant) + on the server (best-effort, owner-scoped/idempotent).
export async function removeProjectRemote(id: string): Promise<void> {
  if (!id) return;
  deleteProjectLocal(id);
  try {
    await fetch(`/api/projects/${encodeURIComponent(id)}`, { method: "DELETE" });
  } catch {
    // best-effort: local copy already removed
  }
}

// Optimistic favorite toggle: flip locally, then sync via a partial PUT.
export async function pushFavorite(id: string, fav: boolean): Promise<void> {
  if (!id) return;
  setFavoriteLocal(id, fav);
  try {
    await fetch(`/api/projects/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ favorite: fav }),
    });
  } catch {
    // best-effort: local flag already set
  }
}

// First user message becomes the title; fall back to the previous title or a
// placeholder so an in-progress project still reads sensibly.
function deriveTitle(data: ProjectData, prev?: string): string {
  const msgs = data.messages as Array<Record<string, unknown>>;
  const firstUser = msgs?.find((m) => m?.type === "user" && typeof m.text === "string");
  const text = firstUser?.text as string | undefined;
  if (text && text.trim()) return text.trim().slice(0, 40);
  return prev || "未命名项目";
}

// First generated image anywhere in the chat (or first canvas image) → card cover.
function deriveThumbnail(data: ProjectData): string {
  const msgs = data.messages as Array<Record<string, unknown>>;
  if (Array.isArray(msgs)) {
    for (const m of msgs) {
      if (m?.type === "result" && Array.isArray(m.images) && m.images[0]) return m.images[0] as string;
      // 视频消息携带的封面(口播数字人成片把 clip 首帧放在 thumbnail 里)。
      if (m?.type === "video" && typeof m.thumbnail === "string" && m.thumbnail) return m.thumbnail as string;
      if (m?.type === "detail-sections" && Array.isArray(m.sections) && (m.sections[0] as { url?: string })?.url) {
        return (m.sections[0] as { url: string }).url;
      }
    }
  }
  const items = data.canvas?.items as Array<Record<string, unknown>> | undefined;
  const img = items?.find((it) => it?.kind === "image" && typeof it.url === "string");
  return (img?.url as string) || "";
}
