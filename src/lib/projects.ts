// ── Projects ────────────────────────────────────────────────────────────────
// A "project" is one creative conversation: its chat messages, the selected
// image/video, and the infinite-canvas snapshot. New conversation = new project.
// Projects are listed on 我的资产 → 我的项目, and opening one re-enters its
// conversation at /agent/inspiration?project=<id>.
//
// Storage is localStorage-backed (single-operator tool, password cookie auth —
// a Supabase table would collapse to one user anyway, and localStorage gives the
// instant first paint the app already relies on). All access is browser-only and
// SSR-guarded.

export interface ProjectMeta {
  id: string;
  title: string;
  thumbnail: string; // first generated image url (for the project card)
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

export function listProjects(): ProjectMeta[] {
  if (!hasLS()) return [];
  try {
    const raw = localStorage.getItem(INDEX_KEY);
    const arr = raw ? (JSON.parse(raw) as ProjectMeta[]) : [];
    return Array.isArray(arr) ? arr.sort((a, b) => b.updatedAt - a.updatedAt) : [];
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

export function getProject(id: string): ProjectData | null {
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
export function saveProject(id: string, data: ProjectData): void {
  if (!hasLS() || !id) return;
  try {
    localStorage.setItem(dataKey(id), JSON.stringify(data));
  } catch {}
  const list = listProjects();
  const existing = list.find((p) => p.id === id);
  const now = Date.now();
  const title = deriveTitle(data, existing?.title);
  const thumbnail = deriveThumbnail(data) || existing?.thumbnail || "";
  if (existing) {
    existing.updatedAt = now;
    existing.title = title;
    existing.thumbnail = thumbnail;
  } else {
    list.push({ id, title, thumbnail, createdAt: now, updatedAt: now });
  }
  writeIndex(list);
}

export function deleteProject(id: string): void {
  if (!hasLS()) return;
  try {
    localStorage.removeItem(dataKey(id));
  } catch {}
  writeIndex(listProjects().filter((p) => p.id !== id));
  if (getLastProjectId() === id) clearLastProjectId();
}

export function renameProject(id: string, title: string): void {
  const list = listProjects();
  const p = list.find((x) => x.id === id);
  if (!p) return;
  p.title = title.trim() || p.title;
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

// ── Favorites (我的收藏) — a localStorage set of favorited project ids ──────────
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

/** Toggle a project's favorite state; returns the new state (true = now favorited). */
export function toggleFavorite(id: string): boolean {
  if (!hasLS() || !id) return false;
  const set = new Set(listFavoriteIds());
  const now = !set.has(id);
  if (now) set.add(id);
  else set.delete(id);
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify([...set]));
  } catch {}
  return now;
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
      if (m?.type === "detail-sections" && Array.isArray(m.sections) && (m.sections[0] as { url?: string })?.url) {
        return (m.sections[0] as { url: string }).url;
      }
    }
  }
  const items = data.canvas?.items as Array<Record<string, unknown>> | undefined;
  const img = items?.find((it) => it?.kind === "image" && typeof it.url === "string");
  return (img?.url as string) || "";
}
