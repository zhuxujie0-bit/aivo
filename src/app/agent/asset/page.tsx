"use client";

import { useState, useEffect, useCallback, useMemo, useRef, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { useI18n, useTheme } from "@/components/uiPrefs";
import { useIsMobile } from "@/hooks/useIsMobile";
import type { Generation } from "@/lib/generations";
import {
  fetchProject,
  fetchProjects,
  getProjectLocal,
  listProjectsLocal,
  newProjectId,
  pushProject,
  type ProjectData,
  type ProjectMeta,
} from "@/lib/projects";
import {
  chunkProjectAssets,
  collectGenerationAssets,
  collectProjectAssets,
  legacyGenerationToProjectData,
  projectCoverForKind,
  projectHasMedia,
} from "@/lib/asset-projects";
import {
  downloadGeneratedVideo,
  downloadHighDefinitionImage,
  requestHighDefinitionImageUrl,
} from "@/lib/generated-media-download";

type TimeFilter = "all" | "today" | "7d" | "30d";
type AssetTab = "creative" | "aiTool" | "digitalHuman" | "clip";
type CreativeFilter = "image" | "video";
type AiToolFilter =
  | "all"
  | "viralImage"
  | "viralVideo"
  | "cutout"
  | "upscale"
  | "enhance"
  | "scene"
  | "recolor"
  | "poster"
  | "logo"
  | "translate";

const MAX_CONCURRENT_VIDEO_PREVIEW_LOADS = 2;

type VideoPreviewTask = {
  run: () => Promise<void>;
};

const lazyVideoPreviewQueue: VideoPreviewTask[] = [];
let activeVideoPreviewLoads = 0;

function flushVideoPreviewQueue() {
  while (activeVideoPreviewLoads < MAX_CONCURRENT_VIDEO_PREVIEW_LOADS && lazyVideoPreviewQueue.length > 0) {
    const task = lazyVideoPreviewQueue.shift();
    if (!task) return;
    activeVideoPreviewLoads++;
    void task.run().finally(() => {
      activeVideoPreviewLoads--;
      flushVideoPreviewQueue();
    });
  }
}

function scheduleVideoPreview(task: VideoPreviewTask, priority: boolean) {
  const queuedIndex = lazyVideoPreviewQueue.indexOf(task);
  if (queuedIndex >= 0) {
    if (priority && queuedIndex > 0) {
      lazyVideoPreviewQueue.splice(queuedIndex, 1);
      lazyVideoPreviewQueue.unshift(task);
    }
  } else if (priority) lazyVideoPreviewQueue.unshift(task);
  else lazyVideoPreviewQueue.push(task);
  flushVideoPreviewQueue();
}

function LazyVideoPreview({ src, label }: { src: string; label: string }) {
  const [isActive, setIsActive] = useState(false);
  const [playRequested, setPlayRequested] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const mountedRef = useRef(false);
  const previewLoadPendingRef = useRef(false);
  const taskRef = useRef<VideoPreviewTask | null>(null);
  const pendingLoadRef = useRef<(() => void) | null>(null);

  const settleLoad = useCallback(() => {
    previewLoadPendingRef.current = false;
    taskRef.current = null;
    const resolve = pendingLoadRef.current;
    pendingLoadRef.current = null;
    resolve?.();
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const task = taskRef.current;
      const queuedIndex = task ? lazyVideoPreviewQueue.indexOf(task) : -1;
      if (queuedIndex >= 0) lazyVideoPreviewQueue.splice(queuedIndex, 1);
      settleLoad();
    };
  }, [settleLoad]);

  const requestActivation = useCallback((priority: boolean) => {
    if (isActive) return;
    if (previewLoadPendingRef.current) {
      const task = taskRef.current;
      if (priority && task && lazyVideoPreviewQueue.includes(task)) scheduleVideoPreview(task, true);
      return;
    }
    previewLoadPendingRef.current = true;
    const task: VideoPreviewTask = {
      run: () => new Promise<void>((resolve) => {
        if (!mountedRef.current) {
          previewLoadPendingRef.current = false;
          taskRef.current = null;
          resolve();
          return;
        }
        pendingLoadRef.current = resolve;
        setIsActive(true);
      }),
    };
    taskRef.current = task;
    scheduleVideoPreview(task, priority);
  }, [isActive]);

  useEffect(() => {
    if (isActive || typeof IntersectionObserver === "undefined") return;
    const element = previewRef.current;
    if (!element) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) requestActivation(false);
    }, { rootMargin: "320px 0px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [isActive, requestActivation]);

  useEffect(() => {
    if (!isActive || !playRequested) return;
    const video = videoRef.current;
    if (!video) return;
    let cancelled = false;
    const play = () => {
      if (!cancelled) void video.play().catch(() => undefined);
    };
    if (video.readyState >= HTMLMediaElement.HAVE_METADATA) play();
    else video.addEventListener("loadedmetadata", play, { once: true });
    return () => {
      cancelled = true;
      video.removeEventListener("loadedmetadata", play);
    };
  }, [isActive, playRequested]);

  const handlePlay = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    setPlayRequested(true);
    requestActivation(true);
  };

  return (
    <div
      ref={previewRef}
      onMouseEnter={() => requestActivation(true)}
      onFocus={() => requestActivation(true)}
      onClick={() => requestActivation(true)}
      style={{ position: "relative", width: "100%", height: "100%", background: "var(--et-surface-2)", display: "grid", placeItems: "center" }}
    >
      {isActive ? (
        <video
          ref={videoRef}
          src={src}
          aria-label={label}
          controls
          playsInline
          preload="metadata"
          onLoadedMetadata={settleLoad}
          onError={settleLoad}
          onClick={(event) => event.stopPropagation()}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      ) : (
        <button
          type="button"
          aria-label={`播放 ${label}`}
          onClick={handlePlay}
          style={{ position: "absolute", width: 42, height: 42, borderRadius: "50%", border: "none", display: "grid", placeItems: "center", background: "rgba(0,0,0,0.58)", color: "#fff", fontSize: 18, paddingLeft: 2, cursor: "pointer" }}
        >
          ▶
        </button>
      )}
    </div>
  );
}

const LOCAL_CLIP_GENERATIONS_KEY = "engintel:local-clip-generations:v1";

function isGeneration(value: unknown): value is Generation {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<Generation>;
  return (
    typeof item.id === "string" &&
    (item.media_type === "image" || item.media_type === "video") &&
    typeof item.prompt_preview === "string" &&
    typeof item.created_at === "string" &&
    Array.isArray(item.images)
  );
}

function loadLocalClipGenerations(): Generation[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_CLIP_GENERATIONS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(isGeneration) : [];
  } catch {
    return [];
  }
}

function generationKey(item: Generation): string {
  return item.video_url || item.images[0] || item.id;
}

function mergeGenerations(serverItems: Generation[], localItems: Generation[]): Generation[] {
  const seen = new Set<string>();
  return [...localItems, ...serverItems].filter((item) => {
    const key = generationKey(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function relativeTime(ts: number): string {
  const diff = Date.now() - ts;
  const day = 86400000;
  if (diff < 60000) return "刚刚";
  if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;
  if (diff < day) return `${Math.floor(diff / 3600000)}小时前`;
  if (diff < 2 * day) return "昨天";
  if (diff < 7 * day) return `${Math.floor(diff / day)}天前`;
  const d = new Date(ts);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

function parseContext(raw: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

function generationSurface(item: Generation): string {
  const raw = item.context.trim();
  // Keep completed records from the first viral-image release visible.
  if (raw === "viral-image") return "agent-aiTool-viral-image";
  if (raw === "viral-video") return "agent-aiTool-viral-video";
  const ctx = parseContext(raw);
  const surface = ctx?.surface;
  return typeof surface === "string" ? surface : "";
}

function isAiToolGeneration(item: Generation): boolean {
  return generationSurface(item).startsWith("agent-aiTool-");
}

function isClipGeneration(item: Generation): boolean {
  const surface = generationSurface(item);
  if (surface === "agent-clip") return true;
  const ctx = parseContext(item.context);
  const type = ctx?.type;
  return (
    item.media_type === "video" &&
    (typeof type === "string" && type.startsWith("local-openai-")) ||
    item.id.startsWith("local-openai-clip-")
  );
}

function isDigitalHumanGeneration(item: Generation): boolean {
  if (item.media_type !== "video") return false;
  if (isClipGeneration(item)) return false;
  const preview = item.prompt_preview || "";
  const ctx = parseContext(item.context);
  return (
    /口播对口型|图片数字人|数字人/i.test(preview) ||
    generationSurface(item) === "agent-spokesperson" ||
    ctx?.workflow === "spokesperson" ||
    ctx?.type === "hotel-promo"
  );
}

function aiToolFilterOf(item: Generation): AiToolFilter | null {
  const surface = generationSurface(item);
  switch (surface) {
    case "agent-aiTool-viral-image": return "viralImage";
    case "agent-aiTool-viral-video": return "viralVideo";
    case "agent-aiTool-cutout": return "cutout";
    case "agent-aiTool-upscale": return "upscale";
    case "agent-aiTool-enhance": return "enhance";
    case "agent-aiTool-scene": return "scene";
    case "agent-aiTool-recolor": return "recolor";
    case "agent-aiTool-poster": return "poster";
    case "agent-aiTool-logo": return "logo";
    case "agent-aiTool-product-image-translate":
    case "agent-aiTool-translate": return "translate";
    default: return null;
  }
}

function generationBucket(item: Generation): AssetTab {
  if (isAiToolGeneration(item)) return "aiTool";
  if (isClipGeneration(item)) return "clip";
  if (isDigitalHumanGeneration(item)) return "digitalHuman";
  return "creative";
}

export default function AssetPage() {
  const { t } = useI18n();
  const { tokens, mode } = useTheme();
  const isMobile = useIsMobile();
  const router = useRouter();
  const [tab, setTab] = useState<AssetTab>("creative");
  const [creativeFilter, setCreativeFilter] = useState<CreativeFilter>("image");
  const [aiToolFilter, setAiToolFilter] = useState<AiToolFilter>("all");
  const [search, setSearch] = useState("");
  const [generations, setGenerations] = useState<Generation[]>([]);
  const [projects, setProjects] = useState<ProjectMeta[]>([]);
  const [projectData, setProjectData] = useState<Record<string, ProjectData>>({});
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [exportingProjectId, setExportingProjectId] = useState<string | null>(null);
  const [projectExportProgress, setProjectExportProgress] = useState<Record<string, string>>({});
  const [projectExportErrors, setProjectExportErrors] = useState<Record<string, string>>({});
  const [downloadingGenerationId, setDownloadingGenerationId] = useState<string | null>(null);
  const [generationDownloadErrors, setGenerationDownloadErrors] = useState<Record<string, string>>({});
  // Layered load: paint the cached (per-browser) list instantly, then sync the
  // authoritative per-account list down from the server and overwrite.
  const refresh = useCallback(() => {
    setGenerations(loadLocalClipGenerations());
    fetch("/api/generations")
      .then((res) => (res.ok ? res.json() : { generations: [] }))
      .then((data) => {
        const serverItems = Array.isArray(data.generations) ? data.generations : [];
        setGenerations(mergeGenerations(serverItems, loadLocalClipGenerations()));
      })
      .catch(() => setGenerations(loadLocalClipGenerations()));
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    let active = true;

    const hydrate = async (items: ProjectMeta[]) => {
      const entries: Array<readonly [string, ProjectData]> = [];
      // Keep project-history sync bounded. Loading every large conversation at
      // once can otherwise overwhelm the projects endpoint on mature accounts.
      for (let index = 0; index < items.length; index += 6) {
        const batch = await Promise.all(items.slice(index, index + 6).map(async (project) => {
          const data = await fetchProject(project.id);
          return data ? [project.id, data] as const : null;
        }));
        entries.push(...batch.filter((entry): entry is readonly [string, ProjectData] => entry !== null));
      }
      return Object.fromEntries(entries);
    };

    const loadProjects = async () => {
      const localProjects = listProjectsLocal();
      if (active) setProjects(localProjects);

      const localData = Object.fromEntries(localProjects.flatMap((project) => {
        const data = getProjectLocal(project.id);
        return data ? [[project.id, data] as const] : [];
      }));
      if (active) setProjectData(localData);

      try {
        const syncedProjects = await fetchProjects();
        const syncedData = await hydrate(syncedProjects);
        if (!active) return;
        setProjects(syncedProjects);
        setProjectData(syncedData);
      } finally {
        if (active) setProjectsLoading(false);
      }
    };

    void loadProjects();
    return () => { active = false; };
  }, []);

  const [timeFilter, setTimeFilter] = useState<TimeFilter>("all");
  const [filterOpen, setFilterOpen] = useState(false);

  // Close the time-filter dropdown on any outside click
  useEffect(() => {
    if (!filterOpen) return;
    const close = () => setFilterOpen(false);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [filterOpen]);

  const timeOptions: { value: TimeFilter; zh: string; en: string }[] = [
    { value: "all", zh: "全部", en: "All" },
    { value: "today", zh: "今天", en: "Today" },
    { value: "7d", zh: "最近7天", en: "Last 7 days" },
    { value: "30d", zh: "最近30天", en: "Last 30 days" },
  ];

  // Cutoff timestamp for the active time filter (null = no time predicate)
  const timeCutoff = (() => {
    if (timeFilter === "today") {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      return d.getTime();
    }
    if (timeFilter === "7d") return Date.now() - 7 * 24 * 60 * 60 * 1000;
    if (timeFilter === "30d") return Date.now() - 30 * 24 * 60 * 60 * 1000;
    return null;
  })();

  const filteredGenerations = useMemo(() => generations.filter((g) => {
    const q = search.trim().toLowerCase();
    const created = Date.parse(g.created_at);
    return (
      (!q || g.prompt_preview.toLowerCase().includes(q)) &&
      (timeCutoff === null || (Number.isFinite(created) && created >= timeCutoff))
    );
  }), [generations, search, timeCutoff]);

  const visibleProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((project) => {
      const data = projectData[project.id];
      return (
        !!data &&
        projectHasMedia(data, creativeFilter) &&
        (!q || project.title.toLowerCase().includes(q)) &&
        (timeCutoff === null || project.updatedAt >= timeCutoff)
      );
    });
  }, [creativeFilter, projectData, projects, search, timeCutoff]);

  const projectAssetUrls = useMemo(() => new Set(
    Object.values(projectData).flatMap((data) => collectProjectAssets(data).map((asset) => asset.url)),
  ), [projectData]);
  const legacyCreativeGenerations = useMemo(() => filteredGenerations.filter((generation) => {
    if (generationBucket(generation) !== "creative" || generation.media_type !== creativeFilter) return false;
    const assets = collectGenerationAssets(generation);
    return assets.length > 0 && !assets.some((asset) => projectAssetUrls.has(asset.url));
  }), [creativeFilter, filteredGenerations, projectAssetUrls]);

  const digitalHumanGenerations = filteredGenerations.filter((g) => generationBucket(g) === "digitalHuman");
  const clipGenerations = filteredGenerations.filter((g) => generationBucket(g) === "clip");
  const aiToolGenerations = filteredGenerations.filter((g) => generationBucket(g) === "aiTool");
  const visibleGenerations = (
    tab === "digitalHuman" ? digitalHumanGenerations :
    tab === "clip" ? clipGenerations :
    tab === "aiTool" && aiToolFilter === "all"
      ? aiToolGenerations
      : tab === "aiTool"
        ? aiToolGenerations.filter((g) => aiToolFilterOf(g) === aiToolFilter)
        : []
  );
  const visibleCount = tab === "creative"
    ? visibleProjects.length + legacyCreativeGenerations.length
    : visibleGenerations.length;

  const filterActive = timeFilter !== "all";
  const activeOption = timeOptions.find((o) => o.value === timeFilter)!;

  const exportProject = async (project: ProjectMeta) => {
    setProjectExportErrors((current) => ({ ...current, [project.id]: "" }));
    setProjectExportProgress((current) => ({ ...current, [project.id]: "" }));
    setExportingProjectId(project.id);
    try {
      const data = projectData[project.id] ?? await fetchProject(project.id);
      if (!data) throw new Error(t("项目内容读取失败", "Could not load this project"));
      const assets = collectProjectAssets(data);
      if (assets.length === 0) throw new Error(t("这个项目还没有可导出的内容", "This project has nothing to export"));

      const filename = project.title.replace(/[\\/:*?"<>|]/g, "-").trim() || t("创意项目", "creative-project");
      const imageAssetCount = assets.filter((asset) => asset.kind === "image").length;
      let processedImageCount = 0;
      const highDefinitionAssets = [];
      for (const asset of assets) {
        if (asset.kind !== "image") {
          highDefinitionAssets.push(asset);
          continue;
        }

        processedImageCount++;
        setProjectExportProgress((current) => ({
          ...current,
          [project.id]: t(
            `正在生成 ${imageAssetCount} 张高清图（${processedImageCount}/${imageAssetCount}）...`,
            `Preparing ${imageAssetCount} HD images (${processedImageCount}/${imageAssetCount})...`,
          ),
        }));
        highDefinitionAssets.push({ ...asset, url: await requestHighDefinitionImageUrl(asset.url) });
      }

      setProjectExportProgress((current) => ({ ...current, [project.id]: t("正在打包高清图...", "Packaging HD images...") }));
      const chunks = chunkProjectAssets(highDefinitionAssets);
      for (let index = 0; index < chunks.length; index++) {
        const response = await fetch("/api/export", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "items",
            format: "webp",
            quality: 92,
            outW: 1000,
            outH: 1000,
            layers: chunks[index].map((asset) => ({
              url: asset.url,
              kind: asset.kind,
              x: 0,
              y: 0,
              w: 1000,
              h: 1000,
            })),
          }),
        });
        if (!response.ok) {
          const body = await response.json().catch(() => null) as { error?: string } | null;
          throw new Error(body?.error || t("导出失败，请稍后重试", "Export failed. Please try again."));
        }

        const blobUrl = URL.createObjectURL(await response.blob());
        const link = document.createElement("a");
        const part = chunks.length > 1 ? `-${t("第", "part-")}${index + 1}` : "";
        link.href = blobUrl;
        link.download = chunks.length > 1 ? `${filename}-hd${part}.zip` : `${filename}-hd.zip`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      }
    } catch (error) {
      setProjectExportErrors((current) => ({
        ...current,
        [project.id]: error instanceof Error ? error.message : t("导出失败，请稍后重试", "Export failed. Please try again."),
      }));
    } finally {
      setExportingProjectId(null);
      setProjectExportProgress((current) => ({ ...current, [project.id]: "" }));
    }
  };

  const openLegacyGeneration = (generation: Generation) => {
    const projectId = newProjectId();
    // pushProject writes the local project synchronously before its first await,
    // so the destination can restore the migrated conversation immediately.
    void pushProject(projectId, legacyGenerationToProjectData(generation));
    router.push(`/agent/inspiration?project=${encodeURIComponent(projectId)}`);
  };

  const openCreativeWorkspace = (mode: CreativeFilter) => {
    router.push(`/agent/inspiration?from=create&mode=${mode}`);
  };

  const downloadGeneration = async (generation: Generation) => {
    const mediaUrl = generation.media_type === "video" ? generation.video_url : generation.images[0];
    if (!mediaUrl) return;

    setGenerationDownloadErrors((current) => ({ ...current, [generation.id]: "" }));
    setDownloadingGenerationId(generation.id);
    try {
      if (generation.media_type === "image") {
        await downloadHighDefinitionImage({
          url: mediaUrl,
          filename: `aivo-image-${generation.id}-hd`,
        });
      } else {
        await downloadGeneratedVideo({
          url: mediaUrl,
          filename: `aivo-video-${generation.id}`,
        });
      }
    } catch (error) {
      setGenerationDownloadErrors((current) => ({
        ...current,
        [generation.id]: error instanceof Error ? error.message : t("下载失败，请稍后重试", "Download failed. Please try again."),
      }));
    } finally {
      setDownloadingGenerationId(null);
    }
  };

  const renderProjectCard = (project: ProjectMeta) => {
    const data = projectData[project.id];
    const cover = data ? projectCoverForKind(data, creativeFilter) : project.thumbnail;
    const isVideo = creativeFilter === "video";
    const exportError = projectExportErrors[project.id];
    const exportProgress = projectExportProgress[project.id];
    const openProject = () => router.push(`/agent/inspiration?project=${encodeURIComponent(project.id)}`);

    return (
      <div
        key={project.id}
        role="link"
        tabIndex={0}
        onClick={openProject}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            openProject();
          }
        }}
        style={{
          minHeight: 260,
          borderRadius: 14,
          overflow: "hidden",
          background: "var(--et-surface)",
          border: "1px solid var(--et-border)",
          display: "flex",
          flexDirection: "column",
          cursor: "pointer",
          transition: "transform 160ms ease, box-shadow 160ms ease",
        }}
      >
        <div style={{ position: "relative", height: 178, background: "var(--et-surface-2)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
          {isVideo && cover ? (
            <LazyVideoPreview src={cover} label={project.title} />
          ) : cover ? (
            <img src={cover} alt={project.title} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            <span style={{ color: "var(--et-text-subtle)", fontSize: 12 }}>{t("暂无预览", "No preview")}</span>
          )}
          <span style={{ position: "absolute", left: 10, top: 10, padding: "4px 8px", borderRadius: 999, background: "rgba(16,16,24,0.72)", color: "#fff", fontSize: 10, backdropFilter: "blur(8px)" }}>
            {isVideo ? t("视频项目", "Video project") : t("图片项目", "Image project")}
          </span>
        </div>
        <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, color: "var(--et-text)", fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {project.title || t("未命名项目", "Untitled project")}
              </div>
              <div style={{ fontSize: 10, color: "var(--et-text-subtle)", marginTop: 4 }}>
                {relativeTime(project.updatedAt)} · {t("点击继续创作", "Open with context")}
              </div>
            </div>
            <button
              type="button"
              disabled={exportingProjectId === project.id}
              onClick={(event) => {
                event.stopPropagation();
                void exportProject(project);
              }}
              style={{
                flexShrink: 0,
                padding: "7px 10px",
                borderRadius: 8,
                border: "1px solid var(--et-border)",
                background: "var(--et-surface-2)",
                color: "var(--et-text-muted)",
                fontSize: 12,
                cursor: exportingProjectId === project.id ? "wait" : "pointer",
                opacity: exportingProjectId === project.id ? 0.6 : 1,
              }}
            >
              {exportingProjectId === project.id ? t("处理中...", "Processing...") : t("高清导出", "Export HD")}
            </button>
          </div>
          {exportProgress ? <div style={{ color: "var(--et-text-subtle)", fontSize: 10, lineHeight: 1.4 }}>{exportProgress}</div> : null}
          {exportError ? <div style={{ color: "#e5484d", fontSize: 10, lineHeight: 1.4 }}>{exportError}</div> : null}
        </div>
      </div>
    );
  };

  const renderLegacyCreativeCard = (generation: Generation) => {
    const mediaUrl = collectGenerationAssets(generation)[0]?.url ?? "";
    const isVideo = generation.media_type === "video";
    const created = Date.parse(generation.created_at);
    const open = () => openLegacyGeneration(generation);
    return (
      <div
        key={`legacy-${generation.id}`}
        role="link"
        tabIndex={0}
        onClick={open}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            open();
          }
        }}
        style={{
          minHeight: 260,
          borderRadius: 14,
          overflow: "hidden",
          background: "var(--et-surface)",
          border: "1px solid var(--et-border)",
          display: "flex",
          flexDirection: "column",
          cursor: "pointer",
        }}
      >
        <div style={{ position: "relative", height: 178, background: "var(--et-surface-2)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
          {isVideo && mediaUrl ? (
            <LazyVideoPreview src={mediaUrl} label={generation.prompt_preview} />
          ) : mediaUrl ? (
            <img src={mediaUrl} alt={generation.prompt_preview} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : null}
          <span style={{ position: "absolute", left: 10, top: 10, padding: "4px 8px", borderRadius: 999, background: "rgba(16,16,24,0.72)", color: "#fff", fontSize: 10 }}>
            {t("历史生成", "Legacy creation")}
          </span>
        </div>
        <div style={{ padding: 12, display: "flex", gap: 10, alignItems: "center", flex: 1 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, color: "var(--et-text)", fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {generation.prompt_preview || t("历史创作", "Legacy creation")}
            </div>
            <div style={{ fontSize: 10, color: "var(--et-text-subtle)", marginTop: 4 }}>
              {Number.isFinite(created) ? relativeTime(created) : ""} · {t("点击恢复为项目", "Open with context")}
            </div>
          </div>
          <span style={{ flexShrink: 0, padding: "7px 10px", borderRadius: 8, border: "1px solid var(--et-border)", color: "var(--et-text-muted)", fontSize: 12 }}>
            {t("打开", "Open")}
          </span>
        </div>
      </div>
    );
  };

  const renderGenerationCard = (g: Generation) => {
    const isVideo = g.media_type === "video";
    const mediaUrl = isVideo ? g.video_url : g.images[0];
    const created = Date.parse(g.created_at);
    const downloadError = generationDownloadErrors[g.id];
    const downloading = downloadingGenerationId === g.id;
    return (
      <div
        key={g.id}
        style={{
          minHeight: 260,
          borderRadius: 14,
          overflow: "hidden",
          background: "var(--et-surface)",
          border: "1px solid var(--et-border)",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div style={{ height: 178, background: "var(--et-surface-2)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
          {isVideo && mediaUrl ? (
            <LazyVideoPreview src={mediaUrl} label={g.prompt_preview} />
          ) : mediaUrl ? (
            <img src={mediaUrl} alt={g.prompt_preview} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            <span style={{ color: "var(--et-text-subtle)", fontSize: 12 }}>{t("暂无预览", "No preview")}</span>
          )}
        </div>
        <div style={{ padding: 12, display: "flex", gap: 10, alignItems: "center" }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, color: "var(--et-text)", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {g.prompt_preview || (isVideo ? t("生成视频", "Generated video") : t("生成图片", "Generated image"))}
            </div>
            <div style={{ fontSize: 10, color: "var(--et-text-subtle)", marginTop: 4 }}>
              {Number.isFinite(created) ? relativeTime(created) : ""}
            </div>
          </div>
          {mediaUrl && (
            <button
              type="button"
              disabled={downloading}
              onClick={() => void downloadGeneration(g)}
              style={{
                flexShrink: 0,
                padding: "7px 10px",
                borderRadius: 8,
                border: "1px solid var(--et-border)",
                background: "var(--et-surface-2)",
                color: "var(--et-text-muted)",
                fontSize: 12,
                cursor: downloading ? "wait" : "pointer",
                opacity: downloading ? 0.6 : 1,
              }}
            >
              {downloading ? t("处理中...", "Processing...") : isVideo ? t("下载视频", "Download video") : t("高清下载", "Download HD")}
            </button>
          )}
        </div>
        {downloadError ? <div style={{ padding: "0 12px 12px", color: "#e5484d", fontSize: 10, lineHeight: 1.4 }}>{downloadError}</div> : null}
      </div>
    );
  };

  const renderCreativeEntry = () => {
    const isImage = creativeFilter === "image";
    const title = isImage ? t("产品图", "Product Image") : t("产品视频", "Product Video");
    const actionLabel = isImage ? t("开始图片创作", "Start image creation") : t("开始视频创作", "Start video creation");

    return (
      <button
        key={`create-${creativeFilter}`}
        type="button"
        aria-label={actionLabel}
        onClick={() => openCreativeWorkspace(creativeFilter)}
        style={{
          width: "100%",
          aspectRatio: "1 / 1",
          minHeight: isMobile ? 160 : 220,
          borderRadius: 14,
          border: "1px dashed var(--et-accent)",
          background: "var(--et-surface)",
          color: "var(--et-text)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 12,
          cursor: "pointer",
          fontFamily: "'Noto Sans SC', sans-serif",
          transition: "transform 160ms ease, background 160ms ease, box-shadow 160ms ease",
        }}
        onMouseEnter={(event) => {
          event.currentTarget.style.transform = "translateY(-2px)";
          event.currentTarget.style.background = "var(--et-accent-soft)";
          event.currentTarget.style.boxShadow = "0 12px 28px var(--et-accent-glow)";
        }}
        onMouseLeave={(event) => {
          event.currentTarget.style.transform = "translateY(0)";
          event.currentTarget.style.background = "var(--et-surface)";
          event.currentTarget.style.boxShadow = "none";
        }}
      >
        <span style={{ width: isMobile ? 64 : 76, height: isMobile ? 64 : 76, display: "grid", placeItems: "center", borderRadius: 18, border: "1px dashed var(--et-accent)", color: "var(--et-accent)" }}>
          {isImage ? (
            <svg width={isMobile ? 34 : 40} height={isMobile ? 34 : 40} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="6" y="7" width="27" height="25" rx="4" />
              <circle cx="25" cy="15" r="2.5" />
              <path d="m9 28 8-8 6 6 4-4 6 6" />
              <path d="M38 28v14M31 35h14" />
            </svg>
          ) : (
            <svg width={isMobile ? 34 : 40} height={isMobile ? 34 : 40} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="6" y="12" width="25" height="24" rx="4" />
              <path d="m31 19 10-5v20l-10-5" />
              <path d="M18.5 18v12M12.5 24h12" />
            </svg>
          )}
        </span>
        <span style={{ fontSize: isMobile ? 16 : 18, fontWeight: 800 }}>{title}</span>
        <span style={{ fontSize: isMobile ? 12 : 13, color: "var(--et-text-subtle)" }}>{t("开始创作", "Start creating")}</span>
      </button>
    );
  };

  const emptyState = (msg: string) => (
    <div style={{ gridColumn: "1 / -1", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", paddingTop: 80, gap: 12 }}>
      <span style={{ fontSize: 64, fontWeight: "900", color: "var(--et-text-subtle)", fontStyle: "italic", letterSpacing: -2 }}>AIVO</span>
      <span style={{ fontSize: 14, color: "var(--et-text-subtle)" }}>{msg}</span>
    </div>
  );

  const gridStyle = { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 16 } as const;

  // Light mode: keep the root transparent so AgentMain's flowing light ambience
  // (video + CSS glow) shows through — same pattern as /agent/create. Dark mode
  // keeps its opaque themed base untouched.
  return (
    <div style={{ minHeight: "100vh", background: mode === "light" ? "transparent" : tokens.bg, padding: isMobile ? "20px 16px 80px" : "32px 32px 48px" }}
    >
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 28 }}>
        <h1 style={{ fontSize: 24, fontWeight: "700", color: tokens.text }}>{t("我的资产", "My Assets")}</h1>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: 4, marginBottom: 24, background: tokens.card, borderRadius: 999, padding: 4, width: "fit-content" }}>
        {[
          { key: "creative", label: t("创意", "Creative") },
          { key: "aiTool", label: t("AI工具", "AI Tools") },
          { key: "digitalHuman", label: t("数字人", "Digital Human") },
          { key: "clip", label: t("视频剪辑", "Video Editing") },
        ].map((tb) => (
          <button
            key={tb.key}
            onClick={() => setTab(tb.key as AssetTab)}
            style={{
              padding: isMobile ? "12px 20px" : "7px 20px",
              borderRadius: 999,
              border: "none",
              background: tab === tb.key ? tokens.border : "transparent",
              color: tab === tb.key ? tokens.text : tokens.textAlpha(0.45),
              fontWeight: tab === tb.key ? "600" : "400",
              fontSize: 14,
              cursor: "pointer",
            }}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {tab === "creative" ? (
        <div style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" }}>
          {[
            { key: "image", label: t("图片创作", "Image Creation") },
            { key: "video", label: t("视频创作", "Video Creation") },
          ].map((item) => (
            <button
              key={item.key}
              onClick={() => setCreativeFilter(item.key as CreativeFilter)}
              style={{
                padding: "8px 14px",
                borderRadius: 999,
                border: `1px solid ${creativeFilter === item.key ? "var(--et-accent)" : tokens.borderAlpha(0.08)}`,
                background: creativeFilter === item.key ? "var(--et-accent-soft)" : tokens.card,
                color: creativeFilter === item.key ? tokens.accentSoft : tokens.textAlpha(0.58),
                fontSize: 12,
                fontWeight: creativeFilter === item.key ? "700" : "500",
                cursor: "pointer",
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}

      {tab === "aiTool" ? (
        <div style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" }}>
          {[
            { key: "all", label: t("全部", "All") },
            { key: "viralImage", label: t("爆款图片复刻", "Viral Image Remake") },
            { key: "viralVideo", label: t("爆款视频复刻", "Viral Video Remake") },
            { key: "poster", label: t("海报生成", "Poster") },
            { key: "logo", label: t("Logo制作", "Logo") },
            { key: "translate", label: t("产品图翻译", "Translate") },
            { key: "cutout", label: t("AI抠图", "Cutout") },
            { key: "upscale", label: t("无损放大", "Upscale") },
            { key: "enhance", label: t("AI超清", "Enhance") },
            { key: "scene", label: t("场景替换", "Scene") },
            { key: "recolor", label: t("商品换色", "Recolor") },
          ].map((item) => (
            <button
              key={item.key}
              onClick={() => setAiToolFilter(item.key as AiToolFilter)}
              style={{
                padding: "8px 14px",
                borderRadius: 999,
                border: `1px solid ${aiToolFilter === item.key ? "var(--et-accent)" : tokens.borderAlpha(0.08)}`,
                background: aiToolFilter === item.key ? "var(--et-accent-soft)" : tokens.card,
                color: aiToolFilter === item.key ? tokens.accentSoft : tokens.textAlpha(0.58),
                fontSize: 12,
                fontWeight: aiToolFilter === item.key ? "700" : "500",
                cursor: "pointer",
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}

      {/* Filters */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 24, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: isMobile ? "1 1 100%" : undefined, minWidth: 0 }}>
          <svg width="14" height="14" fill="none" stroke={tokens.textAlpha(0.3)} strokeWidth="2" viewBox="0 0 24 24" style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)" }}>
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="text"
            placeholder={t("请输入名称", "Search by name")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              width: isMobile ? "100%" : 280,
              boxSizing: "border-box",
              padding: isMobile ? "12px 12px 12px 32px" : "8px 12px 8px 32px",
              background: tokens.card,
              border: `1px solid ${tokens.borderAlpha(0.08)}`,
              borderRadius: 999,
              color: tokens.text,
              fontSize: 13,
              outline: "none",
            }}
          />
        </div>
        <div style={{ position: "relative", zIndex: filterOpen ? 310 : 1 }}>
          <button
            onClick={(e) => { e.stopPropagation(); setFilterOpen((o) => !o); }}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 14px",
              background: filterActive ? "var(--et-accent-soft)" : tokens.card,
              border: filterActive ? "1px solid var(--et-accent)" : `1px solid ${tokens.borderAlpha(0.08)}`,
              borderRadius: 999,
              color: filterActive ? tokens.accentSoft : tokens.textAlpha(0.6),
              fontSize: 13,
              cursor: "pointer",
              transition: "all 0.12s ease",
            }}
          >
            <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
            </svg>
            {filterActive && (
              <span style={{ width: 5, height: 5, borderRadius: "50%", background: "var(--et-accent)", flexShrink: 0 }} />
            )}
            {filterActive ? t(activeOption.zh, activeOption.en) : t("时间筛选", "Time filter")}
            <svg width="8" height="8" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24" style={{ transform: filterOpen ? "rotate(180deg)" : "none", transition: "transform 0.14s ease" }}>
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>

          {filterOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                position: "absolute",
                top: "calc(100% + 7px)",
                left: 0,
                minWidth: 168,
                background: tokens.cardAlt,
                border: `1px solid ${tokens.borderAlpha(0.1)}`,
                borderRadius: 10,
                boxShadow: mode === "light"
                  ? "0 12px 32px rgba(26,26,46,0.14), 0 0 0 1px var(--et-accent-glow)"
                  : "0 12px 40px rgba(0,0,0,0.7), 0 0 0 1px var(--et-accent-glow)",
                zIndex: 310,
                overflow: "hidden",
              }}
            >
              {timeOptions.map((opt, i) => {
                const active = timeFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    onClick={() => { setTimeFilter(opt.value); setFilterOpen(false); }}
                    onMouseEnter={(e) => { if (!active) (e.currentTarget as HTMLButtonElement).style.background = tokens.textAlpha(0.04); }}
                    onMouseLeave={(e) => { if (!active) (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
                    style={{
                      width: "100%",
                      padding: "8px 12px",
                      background: active ? "var(--et-accent-soft)" : "transparent",
                      border: "none",
                      borderBottom: i < timeOptions.length - 1 ? `1px solid ${tokens.borderAlpha(0.04)}` : "none",
                      color: active ? tokens.accentSoft : tokens.textAlpha(0.72),
                      fontSize: 12,
                      cursor: "pointer",
                      textAlign: "left",
                      fontFamily: "'Noto Sans SC', sans-serif",
                    }}
                  >
                    {t(opt.zh, opt.en)}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <span style={{ marginLeft: "auto", fontSize: 12, color: tokens.textAlpha(0.3) }}>
          {`${visibleCount} ${t("条", "items")}`}
        </span>
      </div>

      {/* Content */}
      {tab === "creative" ? (
        projectsLoading && visibleProjects.length === 0 ? (
          <div style={{ gridColumn: "1 / -1", display: "flex", justifyContent: "center", paddingTop: 80, color: "var(--et-text-subtle)", fontSize: 14 }}>
            {t("正在同步创作历史…", "Syncing creative history…")}
          </div>
        ) : (
          <div style={gridStyle}>
            {renderCreativeEntry()}
            {visibleProjects.map(renderProjectCard)}
            {legacyCreativeGenerations.map(renderLegacyCreativeCard)}
          </div>
        )
      ) : visibleGenerations.length === 0 ? (
        emptyState(
          tab === "aiTool"
            ? t("暂无 AI 工具生成内容。", "No AI tool outputs yet.")
            : tab === "digitalHuman"
            ? t("暂无数字人内容。", "No digital human outputs yet.")
            : t("暂无视频剪辑内容。", "No video editing outputs yet.")
        )
      ) : (
        <div style={gridStyle}>{visibleGenerations.map(renderGenerationCard)}</div>
      )}
    </div>
  );
}
