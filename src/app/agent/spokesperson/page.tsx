"use client";

// 口播数字人「一键复刻」向导 — 6-step wizard.
//
// Flow: ① 上传/来源 → ② 改写 → ③ 配音 → ④ 选数字人 → ⑤ 生成 → ⑥ 出片
// Brand-locked: themed via --et-* tokens (flips light/dark) / Noto Sans SC,
// inline styles, no component lib. Premium "cinematic studio" FX (glows, lifts,
// animated stepper, phone-frame) are all expressed through rgba(var(--et-accent-rgb),α)
// so they theme-flip — never a baked hex.
//
// Backbone is fully wired end-to-end TODAY via the manual path:
//   upload a clip → (paste OR ASR a script) → AI rewrite → TTS (preset or
//   cloned voice) → lipsync onto the clip (/api/generate-video → HeyGen) → poll →
//   result. The 抖音/小红书 link auto-extract (/api/extract-video) is stubbed (501)
//   with a clean fallback, so the wizard never blocks on it.

import { useState, useRef, useCallback, useEffect } from "react";
import { useIsMobile } from "@/hooks/useIsMobile";
import { TTS_VOICES, DEFAULT_VOICE_ID } from "@/lib/tts-voices";
import { pushProject, newProjectId } from "@/lib/projects";
import GenerationProgress from "@/components/GenerationProgress";
import GuidedTour, { type TourStep } from "@/components/GuidedTour";
import { useI18n } from "@/components/uiPrefs";
import {
  parseSpokespersonComposition,
  type SpokespersonComposition,
} from "@/lib/spokesperson-composition";
import { downloadGeneratedVideo } from "@/lib/generated-media-download";

// ── brand tokens (locked) ────────────────────────────────────────────────────
const C = {
  bg: "var(--et-bg)",
  panel: "var(--et-surface)",
  card: "var(--et-surface-3)",
  primary: "var(--et-accent)",
  text: "var(--et-text)",
  sub: "var(--et-text-muted)",
  faint: "var(--et-text-subtle)",
  border: "var(--et-border)",
  danger: "#ff5470",
  ok: "#3ddc97",
};

const FONT = "'Noto Sans SC', sans-serif";

// ── premium FX (brand-locked: every glow/shadow is rgba(var(--et-accent-rgb),α)
//    so it theme-flips; hairline uses --et-ink-rgb) ──────────────────────────
const GLOW = {
  soft: "0 0 40px rgba(var(--et-accent-rgb),0.18)",
  ring: "0 0 0 1px rgba(var(--et-accent-rgb),0.5), 0 0 28px rgba(var(--et-accent-rgb),0.35)",
  panel: "0 24px 70px rgba(0,0,0,0.45), 0 0 60px rgba(var(--et-accent-rgb),0.08)",
  btn: "0 8px 24px rgba(var(--et-accent-rgb),0.35)",
  btnHover: "0 12px 34px rgba(var(--et-accent-rgb),0.55)",
};
const HAIRLINE = "inset 0 1px 0 rgba(var(--et-ink-rgb),0.06)";

// Credit cost mirror — kept in sync with HEYGEN_LIPSYNC_COST (=120) and
// VOICE_CLONE_SURCHARGE (=15) in src/lib/credit-costs.ts / src/lib/heygen.ts.
// Those modules are NOT imported here: they pull server-only HeyGen/fal client
// code (process.env, the fal client) which must not enter this "use client"
// bundle. The render charge is also echoed live by /api/generate-video (j.cost),
// captured into the persist() payload on submit.
const RENDER_CREDIT_COST = 120; // HeyGen lipsync / talkingAvatar per render
const VOICE_CLONE_SURCHARGE = 15; // charged at the clone step, not the render
// Mirrors SPOKESPERSON_BACKGROUND_COST (=15) on the server. Keep this client
// value display-only so the server remains the source of truth for charging.
const AI_BACKGROUND_CREDIT_COST = 15;
const RENDER_POLL_TIMEOUT_MS = 30 * 60 * 1000;

type LipsyncFitAction =
  | null
  | "video_trimmed"
  | "video_extended_freeze"
  | "video_slowed"
  | "video_extended_loop";

// One injected stylesheet — extends the existing keyframe-injection pattern.
// Pure depth/light/motion built on tokens; no new colors, fonts, or gradient
// fills. All looping animations are CLASSES (not inline) so the
// prefers-reduced-motion media query can null them (mirrors GenerationProgress).
function StudioFX() {
  return (
    <style>{`
      @keyframes spk-spin{to{transform:rotate(360deg)}}
      @keyframes spk-fade{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
      @keyframes spk-pulse{0%,100%{box-shadow:0 0 0 0 rgba(var(--et-accent-rgb),0.45)}50%{box-shadow:0 0 0 6px rgba(var(--et-accent-rgb),0)}}
      @keyframes spk-skel{0%,100%{background:rgba(var(--et-ink-rgb),0.04)}50%{background:rgba(var(--et-ink-rgb),0.09)}}
      .spk-fade{animation:spk-fade .35s ease both}
      .spk-pulse{animation:spk-pulse 2s ease-in-out infinite}
      .spk-spin{animation:spk-spin .8s linear infinite}
      .spk-lift{transition:transform .18s ease, box-shadow .18s ease, border-color .18s ease, background .18s ease}
      .spk-lift:hover{transform:translateY(-2px)}
      .spk-focus{transition:border-color .18s ease, box-shadow .18s ease}
      .spk-focus:focus{border-color:var(--et-accent)!important;box-shadow:0 0 40px rgba(var(--et-accent-rgb),0.18)!important}
      .spk-shimmer{animation:spk-skel 1.6s ease-in-out infinite}
      @media (prefers-reduced-motion: reduce){
        .spk-fade,.spk-pulse,.spk-spin,.spk-lift,.spk-focus,.spk-shimmer{animation:none!important;transition:none!important}
        .spk-lift:hover{transform:none!important}
      }
    `}</style>
  );
}

// 配音语言选项 — id is the value sent to the backend as `targetLang`,
// label is what the user sees. "中文" = keep the original (no translation).
const TTS_LANGS = [
  { id: "中文", label: "中文(原文)" },
  { id: "English", label: "English" },
  { id: "日本語", label: "日本語" },
  { id: "한국어", label: "한국어" },
  { id: "Español", label: "Español" },
  { id: "Português", label: "Português" },
] as const;


type UploadKind = "image" | "audio" | "video";
interface Uploaded {
  url: string;
  kind: UploadKind;
  name: string;
  cloneAudioUrl?: string;
}

type BackgroundChoice =
  | { mode: "original" }
  | { mode: "color"; color: string }
  | { mode: "image"; url: string }
  | { mode: "video"; url: string };

interface VoiceCloneResponse {
  status: "processing" | "completed";
  cloneId?: string;
  voiceId?: string;
  previewUrl?: string;
  cost?: number;
}

interface AiBackgroundResponse {
  url?: string;
  assetId?: string | null;
  cost?: number;
}

// upload one or more files → fal CDN urls (reuses /api/upload).
async function uploadFiles(
  files: File[],
  options?: {
    extractAudio?: boolean;
    spokespersonJobId?: string;
    spokespersonRole?: "clip" | "sample";
  },
): Promise<Uploaded[]> {
  const fd = new FormData();
  files.forEach((f) => fd.append("files", f));
  const query = new URLSearchParams();
  if (options?.extractAudio) query.set("extractAudio", "1");
  if (options?.spokespersonJobId) query.set("spokespersonJobId", options.spokespersonJobId);
  if (options?.spokespersonRole) query.set("spokespersonRole", options.spokespersonRole);
  const endpoint = `/api/upload${query.size ? `?${query.toString()}` : ""}`;
  const res = await fetch(endpoint, { method: "POST", body: fd });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j?.error || `上传失败 (${res.status})`);
  }
  const j = (await res.json()) as { files?: Uploaded[] };
  return j.files || [];
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 20_000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// Read a video File's duration in the browser (reliable — the browser decodes it
// locally). Lets the server auto-fit lipsync durations without probing the clip.
// Resolves undefined if unreadable.
function probeVideoDurationMs(file: File): Promise<number | undefined> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    const done = (ms?: number) => { try { URL.revokeObjectURL(v.src); } catch {} resolve(ms); };
    v.onloadedmetadata = () => done(Number.isFinite(v.duration) && v.duration > 0 ? Math.round(v.duration * 1000) : undefined);
    v.onerror = () => done(undefined);
    v.src = URL.createObjectURL(file);
  });
}

// Grab a still frame from a video File (decoded locally → canvas is same-origin,
// never tainted) to use as the clip's display thumbnail. Seeks a little past the
// start to dodge a black/blank opening frame. Resolves undefined if unreadable.
function captureVideoThumbnail(file: File): Promise<string | undefined> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    v.preload = "auto";
    v.muted = true;
    (v as HTMLVideoElement & { playsInline: boolean }).playsInline = true;
    const cleanup = () => { try { URL.revokeObjectURL(v.src); } catch {} };
    const done = (url?: string) => { cleanup(); resolve(url); };
    v.onloadedmetadata = () => {
      const t = Number.isFinite(v.duration) && v.duration > 0 ? Math.min(0.5, v.duration / 2) : 0;
      try { v.currentTime = t; } catch { done(undefined); }
    };
    v.onseeked = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = v.videoWidth || 0;
        canvas.height = v.videoHeight || 0;
        const ctx = canvas.getContext("2d");
        if (!ctx || !canvas.width || !canvas.height) return done(undefined);
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        done(canvas.toDataURL("image/jpeg", 0.7));
      } catch { done(undefined); }
    };
    v.onerror = () => done(undefined);
    v.src = URL.createObjectURL(file);
  });
}

async function postJSON<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (j as { message?: string; error?: string })?.message ||
      (j as { error?: string })?.error || `请求失败 (${res.status})`;
    throw new Error(msg);
  }
  return j as T;
}

type SpokespersonStageResponse = { status?: string; requestId?: string };

async function postSpokespersonStageUntilReady<T extends object>(
  url: string,
  body: unknown,
): Promise<T> {
  const deadline = Date.now() + 10 * 60 * 1000;
  while (true) {
    const response = await postJSON<T>(url, body);
    if ((response as SpokespersonStageResponse).status !== "processing") return response;
    if (Date.now() >= deadline) {
      throw new Error("任务仍在处理中，请稍后回来查看结果");
    }
    await new Promise((resolve) => setTimeout(resolve, 1_500));
  }
}

export default function SpokespersonPage() {
  const isMobile = useIsMobile();
  const { t } = useI18n();

  // Translated step labels (defined here so t() is in component scope)
  const STEPS = [
    { n: 1, label: t("来源", "Source") },
    { n: 2, label: t("改写", "Rewrite") },
    { n: 3, label: t("配音", "Voice") },
    { n: 4, label: t("数字人", "Avatar") },
    { n: 5, label: t("生成", "Render") },
    { n: 6, label: t("出片", "Done") },
  ] as const;

  // Translated speed preset labels
  const SPEED_PRESETS = [
    { label: t("慢", "Slow"), value: 1.0 },
    { label: t("正常", "Normal"), value: 1.2 },
    { label: t("快", "Fast"), value: 1.4 },
  ] as const;

  // Spokesperson-specific guided-tour steps (separate seenKey so this never
  // collides with the global onboarding tour). spk-render lives in step 4 and
  // won't be in the DOM while the tour runs on step 1 → GuidedTour degrades to
  // a centered bubble (copy still shows); we intentionally don't auto-advance.
  const SPK_STEPS: TourStep[] = [
    { target: null, title: t("👋 3 步做一条口播数字人视频", "Make a spokesperson video in 3 steps"), body: t("跟着做就行,很简单。", "Just follow along — it's easy.") },
    { target: "spk-clip", title: t("① 上传你的片段", "① Upload your clip"), body: t("先上传一段你出镜说话的视频(5–15 秒)。这段就是你的数字人形象。", "Upload a 5–15s clip of you talking — this becomes your avatar.") },
    { target: "spk-source", title: t("② 文案来源", "② Script source"), body: t("贴上你的文案,或让 AI 从视频里识别。AI 会改写成原创口播。", "Paste a script, or let AI transcribe it from the clip — then it gets rewritten.") },
    { target: "spk-render", title: t("③ 挑音色 → 生成", "③ Pick a voice → generate"), body: t("挑好音色就点生成。通常需要 5–15 分钟，排队时可以稍后去“我的资产”查看结果。", "Pick a voice and generate. It usually takes 5–15 minutes; queued results can be checked later in My Assets.") },
    { target: null, title: t("🎉 完成", "🎉 Done"), body: t("完成后能下载或一键再做一条。", "Download when done, or make another in one click.") },
  ];

  // wizard position
  const [step, setStep] = useState(1);
  const [maxStepReached, setMaxStepReached] = useState(1);

  // ① source
  const [clip, setClip] = useState<Uploaded | null>(null); // user's recorded clip (video) — lipsync source
  const [clipDurationMs, setClipDurationMs] = useState<number | undefined>(undefined); // probed in-browser at upload
  const [clipThumb, setClipThumb] = useState<string | undefined>(undefined); // first-frame still from the uploaded clip
  const [sampleAudio, setSampleAudio] = useState<Uploaded | null>(null); // optional separate audio for cloning
  const [sourceTab, setSourceTab] = useState<"script" | "link" | "media">("script");
  const [link, setLink] = useState("");
  const [pastedScript, setPastedScript] = useState("");
  const [product, setProduct] = useState("");
  const [platform, setPlatform] = useState("抖音");
  const [sourceScript, setSourceScript] = useState(""); // resolved original script (pasted or ASR)
  const [sourceScriptIsMediaTranscript, setSourceScriptIsMediaTranscript] = useState(false);

  // ② rewrite
  const [rewritten, setRewritten] = useState("");
  const [estSeconds, setEstSeconds] = useState<number | null>(null);

  // ③ voice / TTS
  const [voiceMode, setVoiceMode] = useState<"preset" | "clone">("preset");
  const [voiceId, setVoiceId] = useState<string>(DEFAULT_VOICE_ID);
  const [clonedVoiceId, setClonedVoiceId] = useState<string>("");
  const [clonedVoiceReferenceText, setClonedVoiceReferenceText] = useState("");
  const [speed, setSpeed] = useState(1.2); // 正常 preset (默认)
  const [ttsLang, setTtsLang] = useState<string>("中文"); // 配音语言 → sent as targetLang
  const [ttsAudioUrl, setTtsAudioUrl] = useState("");
  const [ttsDurationMs, setTtsDurationMs] = useState<number | undefined>(undefined);
  const [ttsTranslatedText, setTtsTranslatedText] = useState(""); // spoken text when translated
  const [voicePreviewUrl, setVoicePreviewUrl] = useState("");
  const [voiceClonePending, setVoiceClonePending] = useState(false);

  // ④ avatar — MVP primary path uses the user's own clip (lipsync). preset grid
  //   is empty until fal-hosted licensed portraits exist (see avatar-library.ts).
  const [avatarMode] = useState<"clip">("clip");
  const [backgroundChoice, setBackgroundChoice] = useState<BackgroundChoice>({ mode: "original" });
  const [backgroundUploading, setBackgroundUploading] = useState(false);
  const [showAiBackgroundDialog, setShowAiBackgroundDialog] = useState(false);
  const [aiBackgroundPrompt, setAiBackgroundPrompt] = useState("");
  const [aiBackgroundPreviewUrl, setAiBackgroundPreviewUrl] = useState("");
  const [aiBackgroundGenerating, setAiBackgroundGenerating] = useState(false);
  const [aiBackgroundRequestKey, setAiBackgroundRequestKey] = useState("");

  // confirm-before-spend gate for the (≈120-credit) render step
  const [showRenderConfirm, setShowRenderConfirm] = useState(false);

  // ⑤ render
  const [renderStatus, setRenderStatus] = useState("");
  const [renderStage, setRenderStage] = useState<"lipsync" | "cutout" | "compositing">("lipsync");
  // Wall-clock ms when the render was submitted — sole time origin for the
  // step-⑤ elapsed clock / simulated progress (backend gives no %/ETA).
  const [renderStartedAt, setRenderStartedAt] = useState(0);
  // Soft, non-blocking notice when we auto-fit the source video to the full voiceover.
  const [trimNotice, setTrimNotice] = useState("");

  // ⑥ result
  const [resultUrl, setResultUrl] = useState("");
  const [downloadingVideo, setDownloadingVideo] = useState<"result" | "chroma" | null>(null);
  const [resultAssetId, setResultAssetId] = useState("");
  const [composition, setComposition] = useState<SpokespersonComposition | null>(null);
  const [autoComposition, setAutoComposition] = useState<SpokespersonComposition | null>(null);
  const [chromaKeyUrl, setChromaKeyUrl] = useState("");
  const [recomposing, setRecomposing] = useState(false);

  // shared
  const [busy, setBusy] = useState(false);
  const [busyMsg, setBusyMsg] = useState("");
  const [error, setError] = useState("");
  const jobIdRef = useRef<string>("");
  const jobCreatePromiseRef = useRef<Promise<string> | null>(null);
  const restoreGenerationRef = useRef(0);
  const cloneGenerationRef = useRef(0);
  const ttsGenerationRef = useRef(0);
  const renderGenerationRef = useRef(0);
  const ttsInFlightRef = useRef(false);
  const renderInFlightRef = useRef(false);
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const completeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const ensureJobId = useCallback(async (): Promise<string> => {
    if (jobIdRef.current) return jobIdRef.current;
    if (!jobCreatePromiseRef.current) {
      restoreGenerationRef.current += 1;
      jobCreatePromiseRef.current = postJSON<{ job?: { id?: string } | null }>(
        "/api/spokesperson/jobs",
        {},
      ).then((result) => {
        const id = result?.job?.id || "";
        if (!id) throw new Error(t("任务暂时无法保存，请稍后重试", "The job cannot be saved right now. Please retry."));
        jobIdRef.current = id;
        return id;
      }).finally(() => {
        jobCreatePromiseRef.current = null;
      });
    }
    return jobCreatePromiseRef.current;
  }, [t]);

  useEffect(() => {
    let cancelled = false;
    async function restoreLatestJob() {
      const restoreGeneration = restoreGenerationRef.current;
      try {
        const response = await fetchWithTimeout("/api/spokesperson/jobs", {}, 15_000);
        const payload = await response.json().catch(() => ({})) as {
          jobs?: Array<{
            id: string;
            status: string;
            stage?: string | null;
            inputs?: Record<string, unknown>;
            outputs?: Record<string, unknown>;
          }>;
        };
        if (
          !response.ok
          || cancelled
          || restoreGeneration !== restoreGenerationRef.current
          || Boolean(jobIdRef.current)
        ) return false;
        const job = payload.jobs?.find((candidate) =>
          candidate.status !== "draft"
          || Boolean(candidate.inputs?.clipUrl)
          || Boolean(candidate.outputs?.rewritten)
        );
        if (!job) return false;
        jobIdRef.current = job.id;
        const inputs = job.inputs || {};
        const outputs = job.outputs || {};
        if (typeof inputs.clipUrl === "string" && inputs.clipUrl) {
          setClip({ url: inputs.clipUrl, kind: "video", name: t("已恢复的口播片段", "Restored talking clip") });
        }
        if (typeof inputs.sampleAudioUrl === "string" && inputs.sampleAudioUrl) {
          setSampleAudio({ url: inputs.sampleAudioUrl, kind: "audio", name: t("已恢复的声音样本", "Restored voice sample") });
        }
        let restoredStep = 1;
        if (typeof inputs.sourceScript === "string") {
          setSourceScript(inputs.sourceScript);
          setPastedScript(inputs.sourceScript);
          restoredStep = 2;
        }
        if (typeof inputs.product === "string") setProduct(inputs.product);
        if (typeof inputs.platform === "string") setPlatform(inputs.platform);
        if (typeof outputs.rewritten === "string") {
          setRewritten(outputs.rewritten);
          restoredStep = Math.max(restoredStep, 3);
        }
        if (typeof outputs.voiceId === "string") {
          setVoiceId(outputs.voiceId);
          if (outputs.voiceId.startsWith("fal-qwen:")) {
            setClonedVoiceId(outputs.voiceId);
            setVoiceMode("clone");
          }
        }
        if (
          typeof outputs.voiceCloneId === "string"
          && outputs.voiceCloneId
          && (job.stage === "voice-cloning" || job.stage === "voice-clone-submitting")
        ) {
          const runId = ++cloneGenerationRef.current;
          setVoiceMode("clone");
          setVoiceClonePending(true);
          setBusy(true);
          setBusyMsg(t(
            "正在恢复音色克隆，通常需要 1–3 分钟…",
            "Resuming voice cloning, usually 1–3 minutes…",
          ));
          setStep(3);
          setMaxStepReached((current) => Math.max(current, 3));
          void pollVoiceClone(job.id, outputs.voiceCloneId, runId)
            .then((result) => {
              if (!result || runId !== cloneGenerationRef.current || cancelled) return;
              if (!result.voiceId) {
                throw new Error(t(
                  "音色克隆完成但未返回 voiceId",
                  "Voice clone completed without a voice id",
                ));
              }
              setClonedVoiceId(result.voiceId);
              setVoiceId(result.voiceId);
              if (result.previewUrl) setVoicePreviewUrl(result.previewUrl);
            })
            .catch((restoreError) => {
              if (runId === cloneGenerationRef.current && !cancelled) fail(restoreError);
            })
            .finally(() => {
              if (runId === cloneGenerationRef.current && !cancelled) {
                setVoiceClonePending(false);
                setBusy(false);
                setBusyMsg("");
              }
            });
        }
        if (typeof outputs.audioUrl === "string") {
          setTtsAudioUrl(outputs.audioUrl);
          restoredStep = Math.max(restoredStep, 4);
        }
        if (typeof outputs.ttsDurationMs === "number") setTtsDurationMs(outputs.ttsDurationMs);
        if (typeof outputs.ttsTranslatedText === "string") setTtsTranslatedText(outputs.ttsTranslatedText);
        setStep(restoredStep);
        setMaxStepReached((current) => Math.max(current, restoredStep));
        if (typeof outputs.resultUrl === "string" && outputs.resultUrl) {
          setResultUrl(outputs.resultUrl);
          setResultAssetId(typeof outputs.renderAssetId === "string" ? outputs.renderAssetId : "");
          setStep(6);
          setMaxStepReached(6);
          return true;
        }
        if (
          job.status === "rendering"
          && typeof outputs.falRequestId === "string"
          && typeof outputs.falModel === "string"
        ) {
          const runId = ++renderGenerationRef.current;
          renderInFlightRef.current = true;
          setRenderStatus("IN_PROGRESS");
          setRenderStartedAt(Date.now());
          setResultAssetId(typeof outputs.renderAssetId === "string" ? outputs.renderAssetId : "");
          setStep(5);
          setMaxStepReached(5);
          startPolling(
            outputs.falRequestId,
            outputs.falModel,
            typeof outputs.renderAssetId === "string" ? outputs.renderAssetId : undefined,
            runId,
          );
        }
        return true;
      } catch {
        return false;
      }
    }
    void restoreLatestJob().then((restored) => {
      if (!cancelled && !restored) void ensureJobId().catch(() => {});
    });
    return () => {
      cancelled = true;
      restoreGenerationRef.current += 1;
    };
  }, [ensureJobId]);

  const persist = useCallback(async (patch: Record<string, unknown>): Promise<boolean> => {
    try {
      const id = await ensureJobId();
      const response = await fetch(`/api/spokesperson/jobs/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patch }),
      });
      return response.ok;
    } catch {
      return false;
    }
  }, [ensureJobId]);

  function invalidateRender() {
    renderGenerationRef.current += 1;
    renderInFlightRef.current = false;
    if (pollRef.current) clearTimeout(pollRef.current);
    if (completeTimerRef.current) clearTimeout(completeTimerRef.current);
    setRenderStatus("");
    setRenderStartedAt(0);
    setResultUrl("");
    setResultAssetId("");
    setComposition(null);
    setAutoComposition(null);
    setChromaKeyUrl("");
  }

  function invalidateTts() {
    ttsGenerationRef.current += 1;
    ttsInFlightRef.current = false;
    setTtsAudioUrl("");
    setTtsDurationMs(undefined);
    setTtsTranslatedText("");
    invalidateRender();
  }

  function invalidateVoiceClone() {
    cloneGenerationRef.current += 1;
    setClonedVoiceId("");
    setClonedVoiceReferenceText("");
    setVoicePreviewUrl("");
    invalidateTts();
  }

  function selectVoiceMode(nextMode: typeof voiceMode) {
    if (nextMode !== voiceMode) invalidateTts();
    setVoiceMode(nextMode);
    setError("");
  }

  function selectPresetVoice(nextVoiceId: string) {
    if (nextVoiceId !== voiceId) invalidateTts();
    setVoiceId(nextVoiceId);
  }

  function selectTtsLanguage(nextLanguage: string) {
    if (nextLanguage !== ttsLang) invalidateTts();
    setTtsLang(nextLanguage);
  }

  function selectSpeechSpeed(nextSpeed: number) {
    if (nextSpeed !== speed) invalidateTts();
    setSpeed(nextSpeed);
  }

  function updateRewritten(nextText: string) {
    if (nextText !== rewritten) invalidateTts();
    setRewritten(nextText);
  }

  function updateSourceScript(nextText: string, isMediaTranscript: boolean) {
    if (nextText !== sourceScript) invalidateVoiceClone();
    setSourceScript(nextText);
    setSourceScriptIsMediaTranscript(isMediaTranscript);
  }

  function setBackgroundMode(mode: BackgroundChoice["mode"]) {
    invalidateRender();
    if (mode === "original") setBackgroundChoice({ mode });
    else if (mode === "color") setBackgroundChoice({ mode, color: "#F4F1FF" });
    else setBackgroundChoice({ mode, url: "" });
  }

  async function uploadBackground(file: File, mode: "image" | "video") {
    setError("");
    setBackgroundUploading(true);
    try {
      const [uploaded] = await uploadFiles([file]);
      if (!uploaded || uploaded.kind !== mode) {
        throw new Error(mode === "image" ? t("请上传图片背景", "Please upload an image background") : t("请上传视频背景", "Please upload a video background"));
      }
      invalidateRender();
      setBackgroundChoice({ mode, url: uploaded.url });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("背景上传失败，请重试", "Background upload failed. Please retry."));
    } finally {
      setBackgroundUploading(false);
    }
  }

  function newAiBackgroundRequestKey() {
    const requestKey = crypto.randomUUID();
    setAiBackgroundRequestKey(requestKey);
    return requestKey;
  }

  function openAiBackgroundDialog() {
    setError("");
    setShowAiBackgroundDialog(true);
    if (!aiBackgroundRequestKey) newAiBackgroundRequestKey();
  }

  function updateAiBackgroundPrompt(nextPrompt: string) {
    setAiBackgroundPrompt(nextPrompt);
    // A changed description must never accidentally apply an old preview.
    if (aiBackgroundPreviewUrl) setAiBackgroundPreviewUrl("");
    newAiBackgroundRequestKey();
  }

  async function generateAiBackground(forceNewRequest = false) {
    const prompt = aiBackgroundPrompt.trim();
    if (!prompt) {
      setError(t("请先描述你想要的背景", "Describe the background you want first"));
      return;
    }

    const requestKey = forceNewRequest
      ? newAiBackgroundRequestKey()
      : aiBackgroundRequestKey || newAiBackgroundRequestKey();
    setError("");
    setAiBackgroundGenerating(true);
    try {
      const result = await postJSON<AiBackgroundResponse>("/api/spokesperson/background/generate", {
        prompt,
        requestKey,
      });
      if (!result.url) throw new Error(t("背景生成成功但没有返回图片", "Background generation completed without an image"));
      setAiBackgroundPreviewUrl(result.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("AI 背景生成失败，请重试", "AI background generation failed. Please retry."));
      // A failed server request is terminal for its idempotency key.
      newAiBackgroundRequestKey();
    } finally {
      setAiBackgroundGenerating(false);
    }
  }

  function useAiBackground() {
    if (!aiBackgroundPreviewUrl) return;
    invalidateRender();
    setBackgroundChoice({ mode: "image", url: aiBackgroundPreviewUrl });
    setShowAiBackgroundDialog(false);
  }

  function goStep(n: number) {
    setError("");
    setStep(n);
    setMaxStepReached((m) => Math.max(m, n));
  }

  function fail(e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    // Map known English API errors to localised messages
    if (msg.includes("Voice clone limit reached")) {
      setError(t(
        "声音克隆数量已达上限，请联系客服删除旧克隆后重试。",
        "Voice clone limit reached. Please contact support to delete unused clones."
      ));
    } else {
      setError(msg);
    }
  }

  async function pollVoiceClone(jobId: string, cloneId: string, runId: number) {
    const deadline = Date.now() + 10 * 60_000;
    while (Date.now() < deadline) {
      if (runId !== cloneGenerationRef.current) return null;
      const res = await fetchWithTimeout(
        `/api/voice-clone?cloneId=${encodeURIComponent(cloneId)}&jobId=${encodeURIComponent(jobId)}`,
        {},
        25_000,
      );
      const j = await res.json().catch(() => ({}));
      if (runId !== cloneGenerationRef.current) return null;
      if (!res.ok) {
        const msg = (j as { message?: string; error?: string })?.message ||
          (j as { error?: string })?.error || `请求失败 (${res.status})`;
        throw new Error(msg);
      }
      const data = j as VoiceCloneResponse;
      if (data.status === "completed" && data.voiceId) {
        return data;
      }
      await new Promise((r) => setTimeout(r, 2500));
    }
    throw new Error(t("音色克隆超时，请稍后重试。", "Voice cloning timed out. Please try again shortly."));
  }

  // ── ① extract / resolve the original script ──────────────────────────────
  const handleUpload = useCallback(
    async (fileList: FileList | null, as: "clip" | "sample") => {
      if (!fileList || fileList.length === 0) return;
      setError("");
      setBusy(true);
      setBusyMsg(t("上传中…", "Uploading…"));
      try {
        const file = fileList[0];
        const jobId = await ensureJobId();
        const [u] = await uploadFiles([file], {
          extractAudio: as === "clip",
          spokespersonJobId: jobId,
          spokespersonRole: as,
        });
        if (!u) throw new Error(t("上传失败", "Upload failed"));
        invalidateVoiceClone();
        setSourceScriptIsMediaTranscript(false);
        if (as === "clip") {
          setClip(u);
          // Probe the clip's duration locally so the server can auto-fit lipsync
          // durations without having to read the video itself. We also feed this
          // real clip length into the step-② rewrite (targetSeconds).
          const durMs = u.kind === "video" ? await probeVideoDurationMs(file) : undefined;
          setClipDurationMs(durMs);
          // Capture a still frame to show as the clip's thumbnail in step ④.
          if (u.kind === "video") captureVideoThumbnail(file).then(setClipThumb).catch(() => {});
          else setClipThumb(undefined);
          const durSec = durMs != null ? Math.round(durMs / 1000) : undefined;
          const saved = await persist({ inputs: { clipDurationSec: durSec } });
          if (!saved) {
            throw new Error(t("素材暂时无法绑定到任务，请重新上传", "The media could not be attached to the job. Please upload it again."));
          }
        } else {
          setSampleAudio(u);
        }
      } catch (e) {
        fail(e);
      } finally {
        setBusy(false);
        setBusyMsg("");
      }
    },
    [persist, t],
  );

  async function handleExtractFromMedia() {
    // ASR the clip (or uploaded sample audio) into the original script.
    const media = sampleAudio || clip;
    if (!media) {
      setError(t("请先上传一段视频或音频", "Please upload a video or audio clip first"));
      return;
    }
    setError("");
    setBusy(true);
    setBusyMsg(t("正在识别语音…", "Transcribing speech…"));
    try {
      const jobId = await ensureJobId();
      const asrRequestKey = crypto.randomUUID();
      const body = media.kind === "audio"
        ? { audioUrl: media.url, jobId, requestKey: asrRequestKey }
        : { videoUrl: media.url, jobId, requestKey: asrRequestKey };
      const j = await postSpokespersonStageUntilReady<{ script: string }>("/api/extract-script", body);
      updateSourceScript(j.script, true);
      persist({ inputs: { sourceScript: j.script }, stage: "extracted" });
      goStep(2);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
      setBusyMsg("");
    }
  }

  async function handleExtractFromLink() {
    if (!link.trim()) {
      setError(t("请粘贴链接", "Please paste a link"));
      return;
    }
    setError("");
    setBusy(true);
    setBusyMsg(t("正在解析链接…", "Parsing link…"));
    try {
      await postJSON<{ videoUrl: string }>("/api/extract-video", { url: link.trim() });
      throw new Error(t("链接解析后的素材暂不支持直接识别，请先下载后上传。", "Please download the linked media and upload it before transcription."));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
      setBusyMsg("");
    }
  }

  function handleUsePastedScript() {
    if (!pastedScript.trim()) {
      setError(t("请粘贴文案", "Please paste a script"));
      return;
    }
    updateSourceScript(pastedScript.trim(), false);
    persist({ inputs: { sourceScript: pastedScript.trim() }, stage: "extracted" });
    goStep(2);
  }

  // ── ② rewrite ──────────────────────────────────────────────────────────────
  async function handleRewrite(tone: "default" | "casual" | "shorter" = "default") {
    if (!sourceScript.trim()) {
      setError(t("没有可改写的原文案", "No source script to rewrite"));
      return;
    }
    setError("");
    setBusy(true);
    setBusyMsg(t("AI 改写中…", "AI rewriting…"));
    try {
      // Budget the rewrite to the UPLOADED clip's real length when we have it
      // (clipDurationSec); fall back to the prior estimate only if it's unknown.
      const j = await postJSON<{ rewritten: string; estSeconds: number }>("/api/rewrite-script", {
        sourceScript,
        product,
        platform,
        tone,
        targetSeconds: clipDurationSec ?? estSeconds ?? undefined,
      });
      invalidateTts();
      setRewritten(j.rewritten);
      setEstSeconds(j.estSeconds);
      persist({ outputs: { rewritten: j.rewritten }, status: "rewriting", stage: "rewritten" });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
      setBusyMsg("");
    }
  }

  // ── ③ voice clone + TTS ─────────────────────────────────────────────────────
  async function handleCloneVoice() {
    const src = sampleAudio || clip;
    if (!src) {
      setError(t("请先上传一段含清晰人声的视频或音频用于克隆", "Please upload a video or audio clip with clear speech for cloning"));
      return;
    }
    const runId = ++cloneGenerationRef.current;
    setError("");
    invalidateTts();
    setBusy(true);
    setVoiceClonePending(true);
    setClonedVoiceId("");
    setClonedVoiceReferenceText("");
    setVoicePreviewUrl("");
    setBusyMsg(t("正在克隆音色…", "Cloning voice…"));
    try {
      const jobId = await ensureJobId();
      if (runId !== cloneGenerationRef.current) return;
      const referenceText = sourceScriptIsMediaTranscript
        ? sourceScript.trim()
        : undefined;
      const preparedAudioUrl = sampleAudio?.url || clip?.cloneAudioUrl;
      const body = preparedAudioUrl
        ? {
            audioUrl: preparedAudioUrl,
            referenceText,
            jobId,
            consent: true,
            requestKey: crypto.randomUUID(),
          }
        : {
            videoUrl: src.url,
            referenceText,
            jobId,
            consent: true,
            requestKey: crypto.randomUUID(),
          };
      const submitted = await postJSON<VoiceCloneResponse>("/api/voice-clone", body);
      if (runId !== cloneGenerationRef.current) return;
      if (submitted.status === "completed" && submitted.voiceId) {
        setClonedVoiceId(submitted.voiceId);
        setVoiceId(submitted.voiceId);
        setClonedVoiceReferenceText(referenceText || "");
        if (submitted.previewUrl) setVoicePreviewUrl(submitted.previewUrl);
        return;
      }
      const cloneId = submitted.cloneId;
      if (!cloneId) throw new Error(t("音色克隆任务创建失败", "Failed to start voice clone"));
      setBusyMsg(t("音色克隆中，通常需要 1–3 分钟…", "Voice clone in progress, usually 1–3 minutes…"));
      const j = await pollVoiceClone(jobId, cloneId, runId);
      if (!j || runId !== cloneGenerationRef.current) return;
      const nextVoiceId = j.voiceId;
      if (!nextVoiceId) throw new Error(t("音色克隆完成但未返回 voiceId", "Voice clone completed without a voice id"));
      setClonedVoiceId(nextVoiceId);
      setVoiceId(nextVoiceId);
      setClonedVoiceReferenceText(referenceText || "");
      if (j.previewUrl) setVoicePreviewUrl(j.previewUrl);
      persist({
        outputs: {
          voiceId: nextVoiceId,
          voicePreviewUrl: j.previewUrl,
          voiceReferenceText: referenceText,
        },
      });
    } catch (e) {
      if (runId === cloneGenerationRef.current) fail(e);
    } finally {
      if (runId === cloneGenerationRef.current) {
        setVoiceClonePending(false);
        setBusy(false);
        setBusyMsg("");
      }
    }
  }

  async function handleTTS() {
    if (!rewritten.trim()) {
      setError(t("请先在第②步生成口播文案", "Please generate a rewritten script in step ② first"));
      return;
    }
    const useVoice = voiceMode === "clone" ? clonedVoiceId : voiceId;
    if (voiceMode === "clone" && !clonedVoiceId) {
      setError(t("请先克隆音色，或切换到预置音色", "Please clone a voice first, or switch to a preset voice"));
      return;
    }
    if (ttsInFlightRef.current) return;
    ttsInFlightRef.current = true;
    const runId = ++ttsGenerationRef.current;
    setError("");
    setBusy(true);
    setBusyMsg(t("正在生成配音…", "Generating voice…"));
    try {
      const jobId = await ensureJobId();
      if (runId !== ttsGenerationRef.current) return;
      const ttsRequestKey = crypto.randomUUID();
      const ttsBody = {
        text: rewritten,
        voiceId: useVoice,
        speed,
        targetLang: ttsLang,
        referenceText: voiceMode === "clone"
          ? clonedVoiceReferenceText || undefined
          : undefined,
        jobId,
        requestKey: ttsRequestKey,
      };
      const j = await postSpokespersonStageUntilReady<{ audioUrl: string; durationMs?: number; translatedText?: string; cost?: number }>("/api/tts", ttsBody);
      if (runId !== ttsGenerationRef.current) return;
      setTtsAudioUrl(j.audioUrl);
      setTtsDurationMs(j.durationMs);
      // When dubbing in another language the backend returns the spoken
      // (translated) text — surface it so the user can see what was said.
      setTtsTranslatedText(j.translatedText || "");
      persist({ outputs: { audioUrl: j.audioUrl, voiceId: useVoice, ttsLang }, status: "tts", stage: "tts" });
    } catch (e) {
      if (runId === ttsGenerationRef.current) fail(e);
    } finally {
      if (runId === ttsGenerationRef.current) {
        ttsInFlightRef.current = false;
        setBusy(false);
        setBusyMsg("");
      }
    }
  }

  // ── ⑤ render (lipsync onto the user's clip) + poll ─────────────────────────
  // Brief hold after COMPLETED so the 100%-snap + checkmark in GenerationProgress
  // can paint before we advance to step 6 (otherwise step 5 unmounts instantly).
  useEffect(() => () => {
    restoreGenerationRef.current += 1;
    cloneGenerationRef.current += 1;
    ttsGenerationRef.current += 1;
    renderGenerationRef.current += 1;
    if (pollRef.current) clearTimeout(pollRef.current);
    if (completeTimerRef.current) clearTimeout(completeTimerRef.current);
  }, []);

  async function handleRender() {
    setShowRenderConfirm(false);
    if (!ttsAudioUrl) {
      setError(t("请先在第③步生成配音", "Please generate a voice in step ③ first"));
      return;
    }
    if (!clip) {
      setError(t("请先上传你的口播片段（数字人形象来源）", "Please upload your talking-head clip (avatar source) first"));
      return;
    }
    if (renderInFlightRef.current) return;
    renderInFlightRef.current = true;
    const runId = ++renderGenerationRef.current;
    setError("");
    setTrimNotice("");
    setBusy(true);
    setBusyMsg(t("正在提交渲染…", "Submitting render…"));
    setRenderStatus("");
    setResultUrl("");
    setResultAssetId("");
    setComposition(null);
    setAutoComposition(null);
    setChromaKeyUrl("");
    try {
      const jobId = await ensureJobId();
      if (runId !== renderGenerationRef.current) return;
      const renderAttemptId = crypto.randomUUID();
      // Video + audio → lipsync. The server preserves the complete TTS audio and
      // auto-fits only the source video instead of hard-failing.
      const j = await postJSON<{
        requestId: string;
        model: string;
        kind: string;
        cost: number;
        assetId?: string;
        fitAction?: LipsyncFitAction;
      }>(
        "/api/generate-video",
        {
          videoUrl: clip.url,
          audioUrl: ttsAudioUrl,
          ratio: "9:16",
          audioDurationMs: ttsDurationMs,
          videoDurationMs: clipDurationMs,
          background: backgroundChoice,
          jobId: jobId,
          renderAttemptId,
        },
      );
      if (runId !== renderGenerationRef.current) return;
      if (j.fitAction === "video_extended_freeze") {
        setTrimNotice(t("配音略长，已自动补齐片段尾帧，保留完整配音。", "The voice was slightly longer, so the clip tail was extended to keep the full voice."));
      } else if (j.fitAction === "video_slowed") {
        setTrimNotice(t("配音比片段稍长，已轻微慢放原片段，保留完整配音。", "The voice was moderately longer, so the clip was gently slowed to keep the full voice."));
      } else if (j.fitAction === "video_extended_loop") {
        setTrimNotice(t("配音明显长于片段，已循环延长片段，保留完整配音。", "The voice was much longer, so the clip was loop-extended to keep the full voice."));
      } else if (j.fitAction === "video_trimmed") {
        setTrimNotice(t("原片段比配音长，已自动裁剪片段末尾以匹配完整配音。", "The source clip was longer than the voice, so its tail was trimmed to match the full voice."));
      }
      setResultAssetId(j.assetId || "");
      setRenderStatus("IN_QUEUE");
      setRenderStage("lipsync");
      setRenderStartedAt(Date.now()); // time origin for the step-⑤ elapsed clock
      void persist({
        inputs: { background: backgroundChoice },
      });
      goStep(5);
      startPolling(j.requestId, j.model, j.assetId, runId);
    } catch (e) {
      if (runId === renderGenerationRef.current) {
        renderInFlightRef.current = false;
        fail(e);
      }
    } finally {
      if (runId === renderGenerationRef.current) {
        setBusy(false);
        setBusyMsg("");
      }
    }
  }

  function startPolling(
    rid: string,
    model: string,
    submittedAssetId: string | undefined,
    runId: number,
  ) {
    if (pollRef.current) clearTimeout(pollRef.current);
    const startedAt = Date.now();
    let consecutiveErrors = 0;

    const stop = () => {
      if (pollRef.current) clearTimeout(pollRef.current);
      pollRef.current = null;
    };

    const failPolling = (message: string) => {
      if (runId !== renderGenerationRef.current) return;
      stop();
      renderInFlightRef.current = false;
      setRenderStatus("FAILED");
      setError(`${message} ${t(
        "服务端任务不会因此中止，稍后可在“我的资产”查看结果。",
        "The server task is still running; check My Assets later.",
      )}`);
    };

    const schedule = () => {
      if (runId !== renderGenerationRef.current) return;
      pollRef.current = setTimeout(() => {
        void poll();
      }, 4000);
    };

    const poll = async () => {
      if (runId !== renderGenerationRef.current) return;
      if (Date.now() - startedAt >= RENDER_POLL_TIMEOUT_MS) {
        failPolling(t("渲染等待超时，请稍后在“我的资产”查看结果或重试。", "Render timed out. Check My Assets later or retry."));
        return;
      }
      try {
        const query = new URLSearchParams({
          requestId: rid,
          model,
        });
        if (submittedAssetId) query.set("assetId", submittedAssetId);
        const res = await fetchWithTimeout(
          `/api/video-status?${query.toString()}`,
          {},
          25_000,
        );
        const j = (await res.json().catch(() => ({}))) as {
          status?: string;
          videoUrl?: string;
          error?: string;
          stage?: "lipsync" | "cutout" | "compositing";
          assetId?: string;
          composition?: unknown;
          chromaKeyUrl?: string;
        };
        if (!res.ok) {
          throw new Error(j.error || `${t("状态查询失败", "Status check failed")} (${res.status})`);
        }
        if (runId !== renderGenerationRef.current) return;
        consecutiveErrors = 0;
        if (j.status) setRenderStatus(j.status);
        if (j.stage) setRenderStage(j.stage);
        if (j.status === "COMPLETED") {
          if (!j.videoUrl) {
            throw new Error(t("视频已完成，但结果地址缺失，请稍后在“我的资产”查看。", "The video completed without a result URL. Check My Assets shortly."));
          }
          stop();
          renderInFlightRef.current = false;
          const videoUrl = j.videoUrl;
          setResultUrl(videoUrl);
          setResultAssetId(j.assetId || submittedAssetId || "");
          if (j.composition && typeof j.composition === "object") {
            const nextComposition = parseSpokespersonComposition(j.composition);
            setComposition(nextComposition);
            setAutoComposition(nextComposition);
          }
          setChromaKeyUrl(j.chromaKeyUrl || "");
          persist({ outputs: { resultUrl: videoUrl }, status: "done", stage: "done" });
          // 写入「我的资产」—— 该页列的是 projects(我的项目),不是 generations。把成片存成
          // 一条项目:一条 user 消息(给标题)+ 一条 video 消息(带 clip 首帧当封面)。best-effort。
          try {
            const titleText = (rewritten || sourceScript || pastedScript || t("口播数字人", "Spokesperson")).slice(0, 40);
            const ctx = t("口播数字人", "Spokesperson");
            pushProject(newProjectId(), {
              messages: [
                { type: "user", text: titleText, context: ctx, ratio: "9:16" },
                { type: "video", videoUrl, context: ctx, thumbnail: clipThumb || "" },
              ],
              selectedImage: null,
              selectedVideo: videoUrl,
              canvas: null,
            });
          } catch { /* best-effort */ }
          // renderStatus is already "COMPLETED" → GenerationProgress shows the
          // 100% bar + checkmark; hold ~800ms so it paints before step 6.
          completeTimerRef.current = setTimeout(() => goStep(6), 800);
        } else if (j.status === "FAILED") {
          stop();
          renderInFlightRef.current = false;
          // No-refund policy (mirrors HeyGen): a failed render does NOT auto-refund.
          // Be honest — point the user at a retry, never promise credits back.
          const message = j.error || t("渲染失败，请检查片段与配音后重试（失败不退还算力）。", "Render failed. Please check your clip and voice, then retry (credits are not refunded on failure).");
          setError(message);
        } else {
          schedule();
        }
      } catch (pollError) {
        if (runId !== renderGenerationRef.current) return;
        consecutiveErrors += 1;
        const message = pollError instanceof Error
          ? pollError.message
          : t("状态查询失败", "Status check failed");
        if (consecutiveErrors >= 5 || /结果地址缺失|result URL/i.test(message)) {
          failPolling(message);
          return;
        }
        schedule();
      }
    };

    void poll();
  }

  async function handleRecompose() {
    if (!resultAssetId || !composition) return;
    setError("");
    setRecomposing(true);
    try {
      const result = await postJSON<{
        videoUrl: string;
        chromaKeyUrl?: string;
        composition?: unknown;
      }>("/api/spokesperson/recompose", {
        assetId: resultAssetId,
        composition: { ...composition, mode: "manual" },
      });
      setResultUrl(result.videoUrl);
      setChromaKeyUrl(result.chromaKeyUrl || "");
      if (result.composition && typeof result.composition === "object") {
        setComposition(parseSpokespersonComposition(result.composition));
      }
      persist({ outputs: { resultUrl: result.videoUrl }, stage: "recomposed" });
    } catch (e) {
      fail(e);
    } finally {
      setRecomposing(false);
    }
  }

  function resetAll() {
    cloneGenerationRef.current += 1;
    ttsGenerationRef.current += 1;
    renderGenerationRef.current += 1;
    jobIdRef.current = "";
    jobCreatePromiseRef.current = null;
    ttsInFlightRef.current = false;
    renderInFlightRef.current = false;
    if (pollRef.current) clearTimeout(pollRef.current);
    if (completeTimerRef.current) clearTimeout(completeTimerRef.current);
    setStep(1);
    setMaxStepReached(1);
    setClip(null);
    setSampleAudio(null);
    setLink("");
    setPastedScript("");
    setSourceScript("");
    setSourceScriptIsMediaTranscript(false);
    setRewritten("");
    setEstSeconds(null);
    setClipDurationMs(undefined);
    setClipThumb(undefined);
    setTtsAudioUrl("");
    setTtsDurationMs(undefined);
    setTtsTranslatedText("");
    setTtsLang("中文");
    setVoicePreviewUrl("");
    setClonedVoiceId("");
    setClonedVoiceReferenceText("");
    setVoiceMode("preset");
    setVoiceId(DEFAULT_VOICE_ID);
    setRenderStatus("");
    setRenderStage("lipsync");
    setRenderStartedAt(0);
    setTrimNotice("");
    setResultUrl("");
    setResultAssetId("");
    setComposition(null);
    setAutoComposition(null);
    setChromaKeyUrl("");
    setRecomposing(false);
    setShowRenderConfirm(false);
    setError("");
  }

  async function handleVideoDownload(url: string, kind: "result" | "chroma") {
    setDownloadingVideo(kind);
    setError("");
    try {
      await downloadGeneratedVideo({
        url,
        filename: kind === "chroma" ? "aivo-spokesperson-green-screen" : "aivo-spokesperson",
      });
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : t("下载失败，请稍后重试", "Download failed. Please try again."));
    } finally {
      setDownloadingVideo(null);
    }
  }

  // ── render helpers ──────────────────────────────────────────────────────────
  // Real uploaded-clip length in whole seconds (derived from the in-browser probe).
  // Feeds the rewrite target so the script is budgeted to the video, not a circular estimate.
  const clipDurationSec = clipDurationMs != null ? Math.round(clipDurationMs / 1000) : null;
  const canRewrite = !!sourceScript;
  const canTTS = !!rewritten;
  const canRender = !!ttsAudioUrl && !!clip;

  // Precise "what's still missing" message for the disabled render button.
  function renderBlockReason(): string {
    const gaps: string[] = [];
    if (!clip) gaps.push(t("上传口播片段", "upload your talking clip"));
    if (!ttsAudioUrl) gaps.push(t("生成配音", "generate the voice"));
    if (gaps.length === 0) return "";
    return t(`请先${gaps.join("、")}`, `Please ${gaps.join(", ")} first`);
  }

  return (
    <div style={{ minHeight: "100dvh", background: "transparent", fontFamily: FONT, color: C.text }}>
      <StudioFX />
      <div
        style={{
          maxWidth: 960,
          margin: "0 auto",
          padding: isMobile ? "20px 16px 100px" : "32px 28px 80px",
        }}
      >
        {/* header — eyebrow + orientation + example phone-frame (desktop) */}
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 24, marginBottom: 8 }}>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: 2,
                textTransform: "uppercase",
                color: "var(--et-accent-soft)",
                marginBottom: 10,
                padding: "5px 12px",
                borderRadius: 999,
                background: "rgba(var(--et-accent-rgb),0.12)",
                border: "1px solid rgba(var(--et-accent-rgb),0.35)",
              }}
            >
              <span style={{ width: 6, height: 6, borderRadius: "50%", background: C.primary, boxShadow: "var(--et-accent-glow)" }} />
              {t("AVATAR STUDIO · AI 数字人工作室", "AVATAR STUDIO · AI Spokesperson")}
            </div>
            <h1 style={{ fontSize: isMobile ? 24 : 30, fontWeight: 800, margin: 0, letterSpacing: 0.3, lineHeight: 1.2 }}>
              {t("口播数字人 · 一键复刻", "AI Spokesperson · One-Click Clone")}
            </h1>
            <p style={{ color: C.sub, fontSize: 13.5, marginTop: 8, lineHeight: 1.6, maxWidth: 560 }}>
              {t(
                "上传一段 5–15 秒口播片段，AI 帮你改写文案、配音、对口型，生成你自己产品的竖版口播视频。",
                "Upload a 5–15s talking clip — AI rewrites your script, dubs it, and lip-syncs a vertical spokesperson video for your own product."
              )}
            </p>
          </div>
          {!isMobile && (
            <div style={{ flexShrink: 0, textAlign: "center" }}>
              <PhoneFrame isMobile={false} width={120}>
                <video
                  src="/demo-video.mp4"
                  muted
                  loop
                  autoPlay
                  playsInline
                  preload="metadata"
                  style={{ width: "100%", display: "block", background: "#000" }}
                />
              </PhoneFrame>
              <div style={{ color: C.faint, fontSize: 11, marginTop: 6 }}>{t("示例成片", "Example output")}</div>
            </div>
          )}
        </div>

        {/* stepper */}
        <Stepper steps={STEPS} step={step} maxStep={maxStepReached} onJump={goStep} isMobile={isMobile} />

        {/* error banner */}
        {error && (
          <div
            style={{
              margin: "16px 0",
              padding: "12px 14px",
              background: "rgba(255,84,112,0.1)",
              border: `1px solid ${C.danger}`,
              borderRadius: 10,
              color: "#ffb3c0",
              fontSize: 13,
            }}
          >
            {error}
          </div>
        )}

        {/* main work area — lifted glass panel */}
        <div
          style={{
            marginTop: 20,
            background: C.panel,
            border: `1px solid ${C.border}`,
            borderRadius: 20,
            padding: isMobile ? 18 : 32,
            minHeight: 320,
            position: "relative",
            boxShadow: `${GLOW.panel}, ${HAIRLINE}`,
            backdropFilter: "blur(8px)",
          }}
        >
          {busy && <BusyOverlay msg={busyMsg} />}

          {/* ─────────── STEP 1 ─────────── */}
          {step === 1 && (
            <div className="spk-fade" key="s1">
              <SectionTitle n={1} title={t("复刻来源", "Clone Source")} />
              <Label>{t("① 上传你的口播片段（5–15 秒，将作为「数字人形象」对口型生成）", "① Upload your talking-head clip (5–15s — becomes your avatar, used for lip-sync)")}</Label>
              <div data-tour="spk-clip">
                <AvatarRow clip={clip} onPickClip={(fl) => handleUpload(fl, "clip")} t={t} />
                {/* persistent required / done chip — the clip is silently required for render */}
                <div style={{ marginTop: 10 }}>
                  {clip ? (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: C.ok, fontSize: 12.5, fontWeight: 600 }}>
                      {t(`✓ 已上传 ${clip.name}`, `✓ Uploaded ${clip.name}`)}
                      {clipDurationSec != null && t(` · ${clipDurationSec}s`, ` · ${clipDurationSec}s`)}
                    </span>
                  ) : (
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "4px 11px",
                        borderRadius: 999,
                        background: "rgba(255,84,112,0.12)",
                        border: `1px solid ${C.danger}`,
                        color: C.text,
                        fontSize: 12,
                        fontWeight: 600,
                      }}
                    >
                      <span style={{ color: C.danger }}>●</span>
                      {t("必填：口播片段（生成数字人需要）", "Required: talking clip (needed to render the avatar)")}
                    </span>
                  )}
                </div>
              </div>
              {clip && clipDurationSec != null && (
                <div style={{ color: C.faint, fontSize: 12, marginTop: 6 }}>
                  {t(`改写文案将自动匹配此长度（≈ ${clipDurationSec}s）`, `Script will be matched to this length (≈ ${clipDurationSec}s)`)}
                </div>
              )}
              <div style={{ height: 18 }} />
              <Label>{t("② 选择文案来源", "② Choose script source")}</Label>
              <div data-tour="spk-source">
                <TabRow
                  tabs={[
                    { id: "script", label: t("✎ 直接粘贴文案", "✎ Paste script") },
                    { id: "media", label: t("⬆ 从视频/音频识别", "⬆ Transcribe from video/audio") },
                    { id: "link", label: t("🔗 粘贴链接 (beta)", "🔗 Paste link (beta)"), muted: true },
                  ]}
                  active={sourceTab}
                  onChange={(id) => setSourceTab(id as typeof sourceTab)}
                />
              </div>

              {sourceTab === "script" && (
                <div style={{ marginTop: 12 }}>
                  <ScriptBox
                    value={pastedScript}
                    onChange={setPastedScript}
                    placeholder={t("粘贴参考口播脚本，或直接写你想说的内容 —— 数字人会自然地念出来…", "Paste a reference script, or write what you want to say — the avatar reads it naturally…")}
                    height={130}
                    max={1000}
                    t={t}
                  />
                </div>
              )}
              {sourceTab === "media" && (
                <div style={{ marginTop: 12 }}>
                  <p style={{ color: C.sub, fontSize: 12, marginBottom: 8 }}>
                    {t(
                      "可直接识别上面上传的口播片段；也可单独上传一段更清晰的音频用于识别 / 克隆。",
                      "We can transcribe the clip you uploaded above, or you can upload a cleaner audio file for transcription / voice cloning."
                    )}
                  </p>
                  <UploadRow
                    accept="audio/*"
                    label={sampleAudio ? t(`已上传音频：${sampleAudio.name}`, `Uploaded audio: ${sampleAudio.name}`) : t("（可选）上传音频 (mp3/m4a)", "(Optional) Upload audio (mp3/m4a)")}
                    done={!!sampleAudio}
                    onPick={(fl) => handleUpload(fl, "sample")}
                  />
                </div>
              )}
              {sourceTab === "link" && (
                <div style={{ marginTop: 12 }}>
                  <input
                    value={link}
                    onChange={(e) => setLink(e.target.value)}
                    placeholder={t("粘贴抖音 / 小红书分享链接…", "Paste a TikTok / Xiaohongshu share link…")}
                    style={inputStyle}
                  />
                  <p style={{ color: C.faint, fontSize: 11, marginTop: 6, lineHeight: 1.5 }}>
                    {t(
                      "链接自动提取即将上线；当前若无法解析，请改用「直接粘贴文案」或「从视频/音频识别」。",
                      "Auto-extraction from links is coming soon. If it fails, use \"Paste script\" or \"Transcribe from video/audio\" instead."
                    )}
                  </p>
                </div>
              )}

              <div style={{ height: 18 }} />
              <Label>{t("产品信息（用于改写，建议填写）", "Product info (recommended — used for rewrite)")}</Label>
              <input
                value={product}
                onChange={(e) => setProduct(e.target.value)}
                placeholder={t("例：一款清爽不油腻的男士控油洗面奶", "e.g. A lightweight, non-greasy men's oil-control face wash")}
                style={inputStyle}
              />
              <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
                <SelectPill
                  label={t("平台", "Platform")}
                  value={platform}
                  options={["抖音", "小红书", "快手", "视频号"]}
                  onChange={setPlatform}
                />
                <div style={{ display: "flex", alignItems: "center", gap: 6, color: C.faint, fontSize: 12 }}>
                  {t("比例 9:16", "Ratio 9:16")}
                </div>
              </div>

              <NavRow
                right={
                  sourceTab === "script"
                    ? { label: t("下一步：改写 →", "Next: Rewrite →"), onClick: handleUsePastedScript, disabled: !pastedScript.trim(), hint: !pastedScript.trim() ? t("请先粘贴文案", "Paste a script first") : undefined }
                    : sourceTab === "media"
                      ? { label: t("识别并继续 →", "Transcribe & continue →"), onClick: handleExtractFromMedia, disabled: !(sampleAudio || clip), hint: !(sampleAudio || clip) ? t("请先上传视频或音频", "Upload a video or audio first") : undefined }
                      : { label: t("解析并继续 →", "Parse & continue →"), onClick: handleExtractFromLink, disabled: !link.trim(), hint: !link.trim() ? t("请先粘贴链接", "Paste a link first") : undefined }
                }
              />
            </div>
          )}

          {/* ─────────── STEP 2 ─────────── */}
          {step === 2 && (
            <div className="spk-fade" key="s2">
              <SectionTitle n={2} title={t("文案改写（去重 · 原创化 · 套你的产品）", "Script Rewrite (de-duplicate · original · fit your product)")} />
              <Label>{t("原文案（只读）", "Original script (read-only)")}</Label>
              <div
                style={{
                  background: C.card,
                  border: `1px solid ${C.border}`,
                  borderRadius: 10,
                  padding: 12,
                  fontSize: 13,
                  color: C.sub,
                  maxHeight: 120,
                  overflowY: "auto",
                  whiteSpace: "pre-wrap",
                }}
              >
                {sourceScript || t("（无）", "(none)")}
              </div>

              <div style={{ height: 16 }} />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <Label>{t("改写结果（可编辑）", "Rewritten script (editable)")}</Label>
                <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  {clipDurationSec != null && (
                    <span style={{ color: C.primary, fontSize: 12 }}>
                      {t(`目标 ≈ ${clipDurationSec}s（匹配视频时长）`, `Target ≈ ${clipDurationSec}s (matched to clip)`)}
                    </span>
                  )}
                  {estSeconds != null && (
                    <span style={{ color: C.faint, fontSize: 12 }}>
                      {t(`约 ${rewritten.replace(/\s/g, "").length} 字 · ${estSeconds}s`, `~${rewritten.replace(/\s/g, "").length} chars · ${estSeconds}s`)}
                    </span>
                  )}
                </div>
              </div>
              <textarea
                className="spk-focus"
                value={rewritten}
                onChange={(e) => updateRewritten(e.target.value)}
                placeholder={t("点击下方「开始改写」生成，或手动编辑…", 'Click "Start rewrite" below, or type manually…')}
                style={taStyle(160)}
              />
              <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                <GhostBtn onClick={() => handleRewrite("default")}>
                  {rewritten ? t("重新改写", "Rewrite again") : t("开始改写", "Start rewrite")}
                </GhostBtn>
                <GhostBtn onClick={() => handleRewrite("casual")} disabled={!canRewrite}>
                  {t("更口语", "More casual")}
                </GhostBtn>
                <GhostBtn onClick={() => handleRewrite("shorter")} disabled={!canRewrite}>
                  {t("更短", "Shorter")}
                </GhostBtn>
              </div>

              <NavRow
                left={{ label: t("← 上一步", "← Back"), onClick: () => goStep(1) }}
                right={{ label: t("下一步：配音 →", "Next: Voice →"), onClick: () => goStep(3), disabled: !rewritten.trim(), hint: !rewritten.trim() ? t("请先生成或填写文案", "Generate or write a script first") : undefined }}
              />
            </div>
          )}

          {/* ─────────── STEP 3 ─────────── */}
          {step === 3 && (
            <div className="spk-fade" key="s3">
              <SectionTitle n={3} title={t("配音 (TTS)", "Voice (TTS)")} />
              <TabRow
                tabs={[
                  { id: "preset", label: t("预置音色", "Preset voice") },
                  { id: "clone", label: t("克隆我的声音 (+15)", "Clone my voice (+15)") },
                ]}
                active={voiceMode}
                onChange={(id) => {
                  selectVoiceMode(id as typeof voiceMode);
                }}
              />

              {voiceMode === "preset" && (
                <div style={{ marginTop: 12 }}>
                  <Label>{t("音色", "Voice")}</Label>
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    {TTS_VOICES.map((v) => (
                      <VoiceCard
                        key={v.id}
                        label={v.label}
                        gender={v.gender}
                        selected={voiceId === v.id}
                        onClick={() => selectPresetVoice(v.id)}
                      />
                    ))}
                  </div>
                </div>
              )}

              {voiceMode === "clone" && (
                <div style={{ marginTop: 12 }}>
                  <p style={{ color: C.sub, fontSize: 12, lineHeight: 1.6, marginBottom: 10 }}>
                    {t(
                      "可用你上传的样本来克隆音色，建议准备一段 10 秒以上、说话清楚的人声素材。请确保你已获授权使用该声音。",
                      "Clone a voice from your uploaded sample. A clear speech clip longer than 10 seconds works best. Make sure you have the rights to use this voice."
                    )}
                  </p>
                  <GhostBtn onClick={handleCloneVoice} disabled={voiceClonePending}>
                    {voiceClonePending
                      ? t("克隆中…", "Cloning…")
                      : clonedVoiceId
                      ? t("重新克隆", "Re-clone")
                      : t("开始克隆", "Start cloning")}
                  </GhostBtn>
                  {clonedVoiceId && (
                    <span style={{ marginLeft: 12, color: C.ok, fontSize: 12 }}>
                      {t("✓ 已克隆", "✓ Cloned")}
                    </span>
                  )}
                  {voicePreviewUrl && (
                    <div style={{ marginTop: 10 }}>
                      <audio src={voicePreviewUrl} controls style={{ width: "100%", height: 38 }} />
                    </div>
                  )}
                </div>
              )}

              <div style={{ height: 18 }} />
              <Label>{t("配音语言", "Dubbing language")}</Label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {TTS_LANGS.map((l) => (
                  <button
                    key={l.id}
                    onClick={() => selectTtsLanguage(l.id)}
                    style={{
                      padding: "8px 14px",
                      borderRadius: 999,
                      border: `1px solid ${ttsLang === l.id ? C.primary : "rgba(var(--et-ink-rgb),0.16)"}`,
                      background: ttsLang === l.id ? "var(--et-accent-soft)" : C.card,
                      color: ttsLang === l.id ? "var(--et-accent)" : "var(--et-text-muted)",
                      fontSize: 13,
                      cursor: "pointer",
                      fontFamily: FONT,
                    }}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
              {ttsLang !== "中文" && (
                <p style={{ color: C.faint, fontSize: 11, marginTop: 6, lineHeight: 1.5 }}>
                  {t(
                    `将把口播文案翻译为${TTS_LANGS.find((l) => l.id === ttsLang)?.label}后配音。`,
                    `The script will be translated to ${TTS_LANGS.find((l) => l.id === ttsLang)?.label} before dubbing.`
                  )}
                </p>
              )}

              <div style={{ height: 18 }} />
              <Label>{t("语速", "Speech rate")}</Label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {SPEED_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    onClick={() => selectSpeechSpeed(p.value)}
                    style={{
                      padding: "8px 18px",
                      borderRadius: 999,
                      border: `1px solid ${speed === p.value ? C.primary : "rgba(var(--et-ink-rgb),0.16)"}`,
                      background: speed === p.value ? "rgba(var(--et-accent-rgb),0.18)" : C.card,
                      color: speed === p.value ? "var(--et-accent-soft)" : "var(--et-text-muted)",
                      fontSize: 13,
                      cursor: "pointer",
                      fontFamily: FONT,
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div style={{ height: 18 }} />
              <GhostBtn onClick={handleTTS} disabled={!canTTS}>
                {ttsAudioUrl ? t("重新生成配音", "Regenerate voice") : t("生成配音", "Generate voice")}
              </GhostBtn>
              {ttsAudioUrl && (
                <div style={{ marginTop: 12 }}>
                  <audio src={ttsAudioUrl} controls style={{ width: "100%", height: 40 }} />
                </div>
              )}
              {ttsTranslatedText && ttsLang !== "中文" && (
                <div style={{ marginTop: 12 }}>
                  <Label>{t(`配音文本（${TTS_LANGS.find((l) => l.id === ttsLang)?.label}）`, `Dubbed text (${TTS_LANGS.find((l) => l.id === ttsLang)?.label})`)}</Label>
                  <div
                    style={{
                      background: C.card,
                      border: `1px solid ${C.border}`,
                      borderRadius: 10,
                      padding: 12,
                      fontSize: 13,
                      color: C.sub,
                      maxHeight: 140,
                      overflowY: "auto",
                      whiteSpace: "pre-wrap",
                      lineHeight: 1.6,
                    }}
                  >
                    {ttsTranslatedText}
                  </div>
                </div>
              )}

              <NavRow
                left={{ label: t("← 上一步", "← Back"), onClick: () => goStep(2) }}
                right={{ label: t("下一步：数字人 →", "Next: Avatar →"), onClick: () => goStep(4), disabled: !ttsAudioUrl, hint: !ttsAudioUrl ? t("请先生成配音", "Generate the voice first") : undefined }}
              />
            </div>
          )}

          {/* ─────────── STEP 4 ─────────── */}
          {step === 4 && (
            <div className="spk-fade" key="s4">
              <SectionTitle n={4} title={t("选择数字人", "Choose Avatar")} />
              {clip ? (
                <div
                  style={{
                    background: "rgba(var(--et-accent-rgb),0.08)",
                    border: `1px solid ${C.primary}`,
                    borderRadius: 14,
                    padding: 18,
                    display: "flex",
                    gap: 14,
                    alignItems: "center",
                    boxShadow: GLOW.soft,
                  }}
                >
                  <div
                    style={{
                      width: 56,
                      height: 72,
                      borderRadius: 10,
                      background: "var(--et-accent-soft)",
                      border: `1px solid ${C.primary}`,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 24,
                      overflow: "hidden",
                      flexShrink: 0,
                      boxShadow: GLOW.ring,
                    }}
                  >
                    {clipThumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={clipThumb}
                        alt={t("口播片段封面", "Clip thumbnail")}
                        style={{ width: "100%", height: "100%", objectFit: "cover" }}
                      />
                    ) : (
                      "🎬"
                    )}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{t("你上传的片段就是你的数字人形象", "Your uploaded clip is your avatar")}</div>
                    <div style={{ color: C.sub, fontSize: 12, marginTop: 4 }}>
                      {clip.name} · {t("将用第③步的配音对口型生成最自然的成片", "Lip-synced with your step-③ voice for the most natural result")}
                    </div>
                  </div>
                  <div style={{ marginLeft: "auto", color: C.ok, fontSize: 12, flexShrink: 0 }}>
                    {avatarMode === "clip" ? t("✓ 已选", "✓ Selected") : ""}
                  </div>
                </div>
              ) : (
                // missing state — must NOT show a fake "✓ 已选"
                <div
                  style={{
                    background: "rgba(255,84,112,0.08)",
                    border: `1px solid ${C.danger}`,
                    borderRadius: 14,
                    padding: 18,
                    display: "flex",
                    gap: 14,
                    alignItems: "center",
                  }}
                >
                  <div style={{ fontSize: 24 }}>🎬</div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{t("还没有口播片段", "No talking clip yet")}</div>
                    <div style={{ color: C.sub, fontSize: 12, marginTop: 4 }}>
                      {t("请回到第①步上传你出镜说话的片段 —— 它就是你的数字人形象。", "Go back to step ① and upload a clip of you talking — it becomes your avatar.")}
                    </div>
                  </div>
                  <div style={{ marginLeft: "auto", flexShrink: 0 }}>
                    <GhostBtn onClick={() => goStep(1)}>{t("去上传", "Upload")}</GhostBtn>
                  </div>
                </div>
              )}
              <p style={{ color: C.faint, fontSize: 11, marginTop: 10, lineHeight: 1.5 }}>
                {t("更多预置形象即将上线。", "More preset avatars coming soon.")}
              </p>

              <div style={{ marginTop: 22, borderTop: `1px solid ${C.border}`, paddingTop: 18 }}>
                <div style={{ fontWeight: 800, fontSize: 15 }}>{t("背景设置", "Background")}</div>
                <p style={{ color: C.sub, fontSize: 12, lineHeight: 1.6, margin: "6px 0 12px" }}>
                  {t("保留原片人物动作和口型，可上传图片或视频，也可用 AI 生成静态图片背景。", "Keep the original motion and lip-sync. Upload an image or video, or generate a static image background with AI.")}
                </p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {([
                    ["original", t("保留原背景", "Original background")],
                    ["color", t("纯色背景", "Solid color")],
                    ["image", t("图片背景", "Image background")],
                    ["video", t("视频背景", "Video background")],
                  ] as const).map(([mode, label]) => {
                    const selected = backgroundChoice.mode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setBackgroundMode(mode)}
                        style={{
                          border: `1px solid ${selected ? C.primary : C.border}`,
                          background: selected ? "rgba(var(--et-accent-rgb),0.14)" : C.card,
                          color: selected ? C.text : C.sub,
                          padding: "9px 12px",
                          borderRadius: 9,
                          fontFamily: FONT,
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={openAiBackgroundDialog}
                    style={{
                      border: `1px solid ${C.primary}`,
                      background: "rgba(var(--et-accent-rgb),0.10)",
                      color: C.text,
                      padding: "9px 12px",
                      borderRadius: 9,
                      fontFamily: FONT,
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {t("AI 生成背景", "AI background")}
                  </button>
                </div>

                {backgroundChoice.mode === "color" && (
                  <label style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 14, color: C.sub, fontSize: 12 }}>
                    {t("选择颜色", "Choose color")}
                    <input
                      type="color"
                      value={backgroundChoice.color}
                      onChange={(event) => setBackgroundChoice({ mode: "color", color: event.target.value.toUpperCase() })}
                      style={{ width: 44, height: 32, padding: 2, border: `1px solid ${C.border}`, borderRadius: 7, background: C.card, cursor: "pointer" }}
                    />
                    <span>{backgroundChoice.color}</span>
                  </label>
                )}

                {(backgroundChoice.mode === "image" || backgroundChoice.mode === "video") && (
                  <div style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                    <label style={{ display: "inline-flex", alignItems: "center", cursor: backgroundUploading ? "wait" : "pointer" }}>
                      <input
                        type="file"
                        accept={backgroundChoice.mode === "image" ? "image/jpeg,image/png,image/webp" : "video/mp4,video/quicktime,video/webm"}
                        disabled={backgroundUploading}
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) uploadBackground(file, backgroundChoice.mode);
                          event.currentTarget.value = "";
                        }}
                        style={{ display: "none" }}
                      />
                      <span style={{ border: `1px solid ${C.primary}`, color: C.text, padding: "9px 12px", borderRadius: 9, fontSize: 12, fontWeight: 700 }}>
                        {backgroundUploading ? t("上传中…", "Uploading…") : backgroundChoice.url ? t("更换素材", "Replace media") : t("上传素材", "Upload media")}
                      </span>
                    </label>
                    {backgroundChoice.url && backgroundChoice.mode === "image" && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={backgroundChoice.url} alt={t("背景预览", "Background preview")} style={{ width: 88, height: 54, objectFit: "cover", borderRadius: 8, border: `1px solid ${C.border}` }} />
                    )}
                    {backgroundChoice.url && backgroundChoice.mode === "video" && (
                      <video src={backgroundChoice.url} muted playsInline style={{ width: 88, height: 54, objectFit: "cover", borderRadius: 8, border: `1px solid ${C.border}` }} />
                    )}
                    {!backgroundChoice.url && <span style={{ fontSize: 12, color: C.faint }}>{t("请先上传背景素材", "Upload a background file first")}</span>}
                  </div>
                )}
              </div>

              {/* running credit estimate (wired to the real render cost) */}
              <div data-tour="spk-credit" style={{ marginTop: 16 }}>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "7px 14px",
                    borderRadius: 999,
                    background: "rgba(var(--et-accent-rgb),0.12)",
                    border: "1px solid rgba(var(--et-accent-rgb),0.32)",
                    color: "var(--et-accent-soft)",
                    fontSize: 12.5,
                    fontWeight: 600,
                  }}
                >
                  ⚡ {t(`本次出片约 ${RENDER_CREDIT_COST} 算力（实际以生成结果为准）`, `~${RENDER_CREDIT_COST} credits for this render (actual billed on completion)`)}
                </span>
                {voiceMode === "clone" && (
                  <div style={{ color: C.faint, fontSize: 11, marginTop: 6 }}>
                    {t(`音色克隆另计 +${VOICE_CLONE_SURCHARGE} 算力（在配音步骤扣除）`, `Voice clone adds +${VOICE_CLONE_SURCHARGE} credits (charged at the voice step)`)}
                  </div>
                )}
              </div>

              <NavRow
                left={{ label: t("← 上一步", "← Back"), onClick: () => goStep(3) }}
                right={{
                  label: t("生成视频 →", "Generate video →"),
                  onClick: () => setShowRenderConfirm(true),
                  disabled: !canRender,
                  hint: !canRender ? renderBlockReason() : undefined,
                  dataTour: "spk-render",
                }}
              />
            </div>
          )}

          {/* ─────────── STEP 5 ─────────── */}
          {step === 5 && (
            <div className="spk-fade" key="s5" style={{ textAlign: "center", padding: "30px 0" }}>
              <SectionTitle n={5} title={t("生成口播视频", "Generating Video")} center />
              <GenerationProgress
                status={renderStatus}
                startedAt={renderStartedAt}
                previewUrl={clip?.url}
              />
              <p style={{ color: C.faint, fontSize: 12, marginTop: 18 }}>
                {renderStage === "cutout"
                  ? t("正在抠像人物，请勿关闭页面。", "Removing the background around the person. Please keep this page open.")
                  : renderStage === "compositing"
                    ? t("正在合成新背景，请勿关闭页面。", "Compositing the new background. Please keep this page open.")
                    : t("正在生成口型，请勿关闭页面。", "Generating lip-sync. Please keep this page open.")}
              </p>
              {trimNotice && (
                <div style={{
                  margin: "14px auto 0", maxWidth: 460, padding: "10px 14px", textAlign: "left",
                  background: "rgba(var(--et-accent-rgb),0.10)", border: "1px solid rgba(var(--et-accent-rgb),0.35)",
                  borderRadius: 10, color: C.sub, fontSize: 12.5, lineHeight: 1.6,
                }}>
                  ⓘ {trimNotice}
                </div>
              )}
              {renderStatus === "FAILED" && (
                <div style={{ marginTop: 16 }}>
                  <GhostBtn onClick={() => { goStep(4); }}>{t("返回重试", "Go back & retry")}</GhostBtn>
                </div>
              )}
            </div>
          )}

          {/* ─────────── STEP 6 ─────────── */}
          {step === 6 && (
            <div className="spk-fade" key="s6" style={{ textAlign: "center" }}>
              <SectionTitle n={6} title={t("完成 🎉", "Done 🎉")} center />
              {resultUrl ? (
                <div style={{ marginTop: 12 }}>
                  <PhoneFrame isMobile={isMobile}>
                    <video src={resultUrl} controls style={{ width: "100%", display: "block", background: "#000" }} />
                  </PhoneFrame>
                  <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 16, flexWrap: "wrap" }}>
                    <PrimaryBtn onClick={() => void handleVideoDownload(resultUrl, "result")} disabled={downloadingVideo !== null}>{downloadingVideo === "result" ? t("下载中...", "Downloading...") : t("下载视频", "Download Video")}</PrimaryBtn>
                    {chromaKeyUrl && (
                      <GhostBtn onClick={() => void handleVideoDownload(chromaKeyUrl, "chroma")} disabled={downloadingVideo !== null}>{downloadingVideo === "chroma" ? t("下载中...", "Downloading...") : t("下载色键绿素材", "Download green-screen asset")}</GhostBtn>
                    )}
                    <GhostBtn onClick={resetAll}>{t("再做一条", "Make another")}</GhostBtn>
                    <GhostBtn onClick={() => goStep(2)}>{t("微调文案重做", "Tweak script & redo")}</GhostBtn>
                  </div>

                  {composition && resultAssetId && (
                    <div style={{
                      maxWidth: 700,
                      margin: "24px auto 0",
                      padding: isMobile ? 16 : 22,
                      textAlign: "left",
                      borderRadius: 16,
                      border: `1px solid ${C.border}`,
                      background: C.card,
                      boxShadow: HAIRLINE,
                    }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
                        <div>
                          <h3 style={{ margin: 0, color: C.text, fontSize: 17 }}>
                            {t("调整人物与背景", "Adjust person and background")}
                          </h3>
                          <p style={{ margin: "6px 0 0", color: C.faint, fontSize: 12.5, lineHeight: 1.6 }}>
                            {t("只重新合成画面，不会再次调用 HeyGen、Bria 或扣除算力。", "This only recomposes the saved layers. It does not call HeyGen or Bria again, or charge credits.")}
                          </p>
                        </div>
                        <GhostBtn
                          disabled={!autoComposition || recomposing}
                          onClick={() => autoComposition && setComposition(autoComposition)}
                        >
                          {t("恢复智能构图", "Restore smart layout")}
                        </GhostBtn>
                      </div>

                      <div style={{
                        display: "grid",
                        gridTemplateColumns: isMobile ? "1fr" : "repeat(2, minmax(0, 1fr))",
                        gap: "16px 22px",
                        marginTop: 20,
                      }}>
                        <CompositionSlider
                          label={t("人物大小", "Person size")}
                          value={composition.scale}
                          min={0.45}
                          max={1.05}
                          step={0.01}
                          disabled={recomposing}
                          onChange={(value) => setComposition({ ...composition, mode: "manual", scale: value })}
                        />
                        <CompositionSlider
                          label={t("左右位置", "Horizontal position")}
                          value={composition.x}
                          min={0}
                          max={1}
                          step={0.01}
                          disabled={recomposing}
                          onChange={(value) => setComposition({ ...composition, mode: "manual", x: value })}
                        />
                        <CompositionSlider
                          label={t("上下位置", "Vertical position")}
                          value={composition.y}
                          min={0}
                          max={1}
                          step={0.01}
                          disabled={recomposing}
                          onChange={(value) => setComposition({ ...composition, mode: "manual", y: value })}
                        />
                        <CompositionSlider
                          label={t("边缘柔化", "Edge feather")}
                          value={composition.edgeFeather}
                          min={0}
                          max={2}
                          step={0.1}
                          disabled={recomposing}
                          onChange={(value) => setComposition({ ...composition, mode: "manual", edgeFeather: value })}
                        />
                      </div>

                      <div style={{ display: "flex", gap: 10, marginTop: 20, flexWrap: "wrap", alignItems: "center" }}>
                        <GhostBtn
                          disabled={recomposing}
                          onClick={() => setComposition({ ...composition, mode: "manual", flipX: !composition.flipX })}
                        >
                          {t("左右翻转", "Flip horizontally")}：{composition.flipX ? t("已开启", "On") : t("未开启", "Off")}
                        </GhostBtn>
                        <button
                          type="button"
                          onClick={handleRecompose}
                          disabled={recomposing}
                          style={{
                            padding: "11px 20px",
                            border: "none",
                            borderRadius: 12,
                            background: recomposing ? "rgba(var(--et-accent-rgb),0.3)" : C.primary,
                            color: "#fff",
                            fontFamily: FONT,
                            fontSize: 13,
                            fontWeight: 700,
                            cursor: recomposing ? "wait" : "pointer",
                            boxShadow: recomposing ? "none" : GLOW.btn,
                          }}
                        >
                          {recomposing ? t("重新合成中…", "Recomposing…") : t("应用调整", "Apply adjustments")}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <p style={{ color: C.sub, marginTop: 16 }}>{t("结果生成中…", "Generating result…")}</p>
              )}
            </div>
          )}
        </div>
      </div>

      {showAiBackgroundDialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t("AI 生成背景", "AI background")}
          onClick={(event) => {
            if (event.target === event.currentTarget && !aiBackgroundGenerating) {
              setShowAiBackgroundDialog(false);
            }
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1400,
            background: "rgba(8,8,18,0.68)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
            fontFamily: FONT,
          }}
        >
          <div
            style={{
              width: "min(620px, 100%)",
              maxHeight: "calc(100vh - 40px)",
              overflowY: "auto",
              background: C.panel,
              border: `1px solid ${C.border}`,
              borderRadius: 18,
              padding: 22,
              boxShadow: `${GLOW.panel}, ${HAIRLINE}`,
              color: C.text,
            }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 18 }}>
              <div>
                <div style={{ fontSize: 18, fontWeight: 800 }}>{t("AI 生成背景", "AI background")}</div>
                <p style={{ margin: "7px 0 0", color: C.sub, fontSize: 13, lineHeight: 1.65 }}>
                  {t("描述你想要的背景，先生成预览，确认后再应用到数字人视频。", "Describe the background, preview it, then apply it to the spokesperson video.")}
                </p>
              </div>
              <button
                type="button"
                aria-label={t("关闭", "Close")}
                disabled={aiBackgroundGenerating}
                onClick={() => setShowAiBackgroundDialog(false)}
                style={{
                  width: 30,
                  height: 30,
                  border: `1px solid ${C.border}`,
                  borderRadius: "50%",
                  background: C.card,
                  color: C.sub,
                  cursor: aiBackgroundGenerating ? "wait" : "pointer",
                  fontSize: 17,
                  lineHeight: 1,
                }}
              >
                ×
              </button>
            </div>

            <label style={{ display: "block", marginTop: 20, color: C.text, fontSize: 13, fontWeight: 700 }}>
              {t("描述你想要的背景", "Describe the background you want")}
              <textarea
                value={aiBackgroundPrompt}
                maxLength={600}
                disabled={aiBackgroundGenerating}
                placeholder={t("例如：温暖通透的咖啡馆落地窗，浅木色桌面，留出中下方人物出镜区域", "Example: a warm cafe window with a light wood table and open space for the speaker")}
                onChange={(event) => updateAiBackgroundPrompt(event.target.value)}
                style={{
                  display: "block",
                  width: "100%",
                  minHeight: 108,
                  marginTop: 8,
                  resize: "vertical",
                  boxSizing: "border-box",
                  border: `1px solid ${C.border}`,
                  borderRadius: 12,
                  background: C.card,
                  color: C.text,
                  padding: 12,
                  fontFamily: FONT,
                  fontSize: 13,
                  lineHeight: 1.6,
                  outline: "none",
                }}
              />
            </label>
            <div style={{ marginTop: 6, color: C.faint, fontSize: 11, textAlign: "right" }}>{aiBackgroundPrompt.length}/600</div>
            <div style={{ marginTop: 12, border: `1px solid rgba(var(--et-accent-rgb),0.32)`, background: "rgba(var(--et-accent-rgb),0.08)", borderRadius: 11, padding: "10px 12px", color: C.sub, fontSize: 12, lineHeight: 1.6 }}>
              {t("将生成 9:16 静态背景，不生成或修改人物、口型或产品主体。", "Creates a static 9:16 background only. It does not generate or modify people, lip-sync, or the product subject.")}
            </div>

            {aiBackgroundPreviewUrl && (
              <div style={{ marginTop: 18 }}>
                <div style={{ marginBottom: 8, color: C.sub, fontSize: 12, fontWeight: 700 }}>{t("背景预览", "Background preview")}</div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={aiBackgroundPreviewUrl}
                  alt={t("AI 生成的背景预览", "AI-generated background preview")}
                  style={{ display: "block", width: "min(260px, 100%)", aspectRatio: "9 / 16", objectFit: "cover", borderRadius: 12, border: `1px solid ${C.border}`, background: C.card }}
                />
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginTop: 22, flexWrap: "wrap", alignItems: "center" }}>
              <div style={{ color: C.faint, fontSize: 12 }}>{t(`本次生成约 ${AI_BACKGROUND_CREDIT_COST} 算力`, `About ${AI_BACKGROUND_CREDIT_COST} credits`)}</div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "flex-end" }}>
                <GhostBtn disabled={aiBackgroundGenerating} onClick={() => setShowAiBackgroundDialog(false)}>{t("取消", "Cancel")}</GhostBtn>
                <PrimaryBtn
                  disabled={aiBackgroundGenerating || !aiBackgroundPrompt.trim()}
                  onClick={() => void generateAiBackground(Boolean(aiBackgroundPreviewUrl))}
                >
                  {aiBackgroundGenerating
                    ? t("生成中…", "Generating…")
                    : aiBackgroundPreviewUrl ? t("重新生成", "Regenerate") : t("生成背景", "Generate background")}
                </PrimaryBtn>
                {aiBackgroundPreviewUrl && (
                  <PrimaryBtn disabled={aiBackgroundGenerating} onClick={useAiBackground}>{t("使用此背景", "Use this background")}</PrimaryBtn>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* confirm-before-spend dialog — honest no-refund copy (mirrors HeyGen) */}
      {showRenderConfirm && (
        <ConfirmDialog
          title={t("确认生成？", "Generate now?")}
          body={t(
            `将消耗约 ${RENDER_CREDIT_COST} 算力生成一条 9:16 口播视频。生成失败不退还算力，请确认片段与配音无误后再生成。`,
            `This will use ~${RENDER_CREDIT_COST} credits for one 9:16 video. Credits are NOT refunded if a render fails — please double-check your clip and voice before generating.`
          )}
          confirmLabel={t("确认生成", "Confirm")}
          cancelLabel={t("取消", "Cancel")}
          onConfirm={handleRender}
          onCancel={() => setShowRenderConfirm(false)}
        />
      )}

      {/* first-time guided tour (separate seenKey so it never collides with the
          global onboarding tour) */}
      <GuidedTour engine="spokesperson" steps={SPK_STEPS} seenKey="szyqai_tour_spokesperson_seen" isMobile={isMobile} />
    </div>
  );
}

// ── small presentational components (inline, brand-locked) ───────────────────

function Stepper({
  steps,
  step,
  maxStep,
  onJump,
  isMobile,
}: {
  steps: readonly { n: number; label: string }[];
  step: number;
  maxStep: number;
  onJump: (n: number) => void;
  isMobile: boolean;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", marginTop: 22, gap: isMobile ? 2 : 6 }}>
      {steps.map((s, i) => {
        const active = s.n === step;
        const reached = s.n <= maxStep;
        const done = s.n < step; // completed steps show a check
        return (
          <div key={s.n} style={{ display: "flex", alignItems: "center", flex: i < steps.length - 1 ? 1 : "0 0 auto" }}>
            <button
              onClick={() => reached && onJump(s.n)}
              disabled={!reached}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 7,
                background: "none",
                border: "none",
                cursor: reached ? "pointer" : "default",
                padding: 0,
                fontFamily: FONT,
              }}
            >
              <span
                className={active ? "spk-pulse" : undefined}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 12,
                  fontWeight: 700,
                  background: active ? C.primary : reached ? "rgba(var(--et-accent-rgb),0.18)" : C.card,
                  color: active ? "#fff" : reached ? "var(--et-accent-soft)" : C.faint,
                  border: `1px solid ${active || reached ? C.primary : C.border}`,
                  flexShrink: 0,
                  boxShadow: active ? GLOW.ring : "none",
                  transition: "background .25s ease, color .25s ease, border-color .25s ease",
                }}
              >
                {done ? "✓" : s.n}
              </span>
              {!isMobile && (
                <span style={{ fontSize: 13, color: active ? C.text : reached ? C.sub : C.faint, fontWeight: active ? 700 : 400, transition: "color .25s ease" }}>
                  {s.label}
                </span>
              )}
            </button>
            {i < steps.length - 1 && (
              <div
                style={{
                  flex: 1,
                  height: 2,
                  borderRadius: 2,
                  margin: isMobile ? "0 3px" : "0 8px",
                  background: C.border,
                  position: "relative",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    width: s.n < maxStep ? "100%" : "0%",
                    background: C.primary,
                    boxShadow: s.n < maxStep ? "0 0 10px rgba(var(--et-accent-rgb),0.6)" : "none",
                    transition: "width .4s ease",
                  }}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function SectionTitle({ n, title, center }: { n: number; title: string; center?: boolean }) {
  return (
    <h2
      style={{
        fontSize: 18,
        fontWeight: 700,
        margin: "0 0 16px",
        textAlign: center ? "center" : "left",
      }}
    >
      <span style={{ color: C.primary, marginRight: 8 }}>{`0${n}`}</span>
      {title}
    </h2>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <div style={{ fontSize: 13, color: C.sub, marginBottom: 8, fontWeight: 600 }}>{children}</div>;
}

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "11px 14px",
  background: C.card,
  border: `1px solid ${C.border}`,
  borderRadius: 10,
  color: C.text,
  fontSize: 14,
  fontFamily: FONT,
  outline: "none",
  boxSizing: "border-box",
};

function taStyle(h: number): React.CSSProperties {
  return { ...inputStyle, height: h, resize: "vertical", lineHeight: 1.6 };
}

// ── avatar picker row (truthful: one upload action + the one real clip) ───────
function AvatarRow({
  clip,
  onPickClip,
  t,
}: {
  clip: Uploaded | null;
  onPickClip: (fl: FileList | null) => void;
  t: (zh: string, en: string) => string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div
      style={{
        display: "flex",
        gap: 12,
        overflowX: "auto",
        paddingBottom: 6,
        WebkitOverflowScrolling: "touch",
      }}
    >
      <input ref={ref} type="file" accept="video/*" style={{ display: "none" }} onChange={(e) => onPickClip(e.target.files)} />
      {/* upload tile */}
      <AvatarCard variant="upload" onClick={() => ref.current?.click()} t={t} />
      {/* the user's clip = the active "avatar" */}
      <AvatarCard variant={clip ? "active" : "placeholder"} label={clip ? clip.name : t("你的片段", "Your clip")} t={t} />
    </div>
  );
}

function AvatarCard({
  variant,
  label,
  onClick,
  t,
}: {
  variant: "upload" | "active" | "placeholder";
  label?: string;
  onClick?: () => void;
  t: (zh: string, en: string) => string;
}) {
  const W = 96;
  const H = 116;
  const base: React.CSSProperties = {
    width: W,
    height: H,
    flexShrink: 0,
    borderRadius: 14,
    position: "relative",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    fontFamily: FONT,
    overflow: "hidden",
    boxSizing: "border-box",
  };

  if (variant === "upload") {
    return (
      <button
        className="spk-lift"
        onClick={onClick}
        style={{
          ...base,
          cursor: "pointer",
          background: C.card,
          border: `1px dashed ${C.border}`,
          color: C.sub,
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.borderColor = "var(--et-accent)";
          e.currentTarget.style.boxShadow = GLOW.soft;
          e.currentTarget.style.color = "var(--et-accent-soft)";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.borderColor = "var(--et-border)";
          e.currentTarget.style.boxShadow = "none";
          e.currentTarget.style.color = "var(--et-text-muted)";
        }}
      >
        <span style={{ fontSize: 22 }}>📷</span>
        <span style={{ fontSize: 11.5, fontWeight: 600 }}>{t("上传片段", "Upload clip")}</span>
      </button>
    );
  }

  if (variant === "active") {
    return (
      <div
        style={{
          ...base,
          background: "rgba(var(--et-accent-rgb),0.12)",
          border: `2px solid ${C.primary}`,
          boxShadow: GLOW.ring,
          color: C.text,
          padding: 8,
        }}
      >
        <span
          style={{
            position: "absolute",
            top: 6,
            right: 6,
            width: 20,
            height: 20,
            borderRadius: "50%",
            background: C.primary,
            color: "#fff",
            fontSize: 12,
            fontWeight: 800,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: GLOW.soft,
          }}
        >
          ✓
        </span>
        <span style={{ fontSize: 24 }}>🎬</span>
        <span
          style={{
            fontSize: 10.5,
            fontWeight: 600,
            maxWidth: "100%",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            textAlign: "center",
          }}
        >
          {label}
        </span>
      </div>
    );
  }

  // placeholder (no clip yet)
  return (
    <div style={{ ...base, background: C.card, border: `1px solid ${C.border}`, color: C.faint }}>
      <span style={{ fontSize: 22, opacity: 0.6 }}>🎬</span>
      <span style={{ fontSize: 10.5 }}>{label}</span>
    </div>
  );
}

// ── premium script box: language pill + live char counter + focus glow ───────
function ScriptBox({
  value,
  onChange,
  placeholder,
  height,
  max,
  t,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  height: number;
  max: number;
  t: (zh: string, en: string) => string;
}) {
  return (
    <div style={{ position: "relative" }}>
      <LanguagePill t={t} />
      <textarea
        className="spk-focus"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        style={{ ...taStyle(height), paddingTop: 40, paddingBottom: 26 }}
      />
      <CharCounter value={value.length} max={max} />
    </div>
  );
}

function LanguagePill({ t }: { t: (zh: string, en: string) => string }) {
  return (
    <div
      style={{
        position: "absolute",
        top: 10,
        right: 12,
        zIndex: 2,
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "5px 11px",
        borderRadius: 999,
        background: "rgba(var(--et-accent-rgb),0.12)",
        border: "1px solid rgba(var(--et-accent-rgb),0.32)",
        color: "var(--et-accent-soft)",
        fontSize: 11.5,
        fontWeight: 600,
        pointerEvents: "none",
      }}
    >
      🌐 {t("支持任意语言", "Any language")}
    </div>
  );
}

function CharCounter({ value, max }: { value: number; max: number }) {
  return (
    <span
      style={{
        position: "absolute",
        bottom: 12,
        right: 14,
        zIndex: 2,
        fontSize: 11.5,
        color: value > max * 0.9 ? "var(--et-accent-soft)" : C.faint,
        pointerEvents: "none",
      }}
    >
      {value}/{max}
    </span>
  );
}

// ── premium selectable voice card ────────────────────────────────────────────
function VoiceCard({
  label,
  gender,
  selected,
  onClick,
}: {
  label: string;
  gender: "male" | "female";
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className="spk-lift"
      onClick={onClick}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "12px 14px",
        minWidth: 150,
        borderRadius: 12,
        border: `1px solid ${selected ? C.primary : C.border}`,
        background: selected ? "rgba(var(--et-accent-rgb),0.14)" : C.card,
        boxShadow: selected ? GLOW.ring : "none",
        color: selected ? C.text : C.sub,
        fontSize: 13,
        fontWeight: 600,
        cursor: "pointer",
        fontFamily: FONT,
        textAlign: "left",
      }}
    >
      <span
        style={{
          width: 30,
          height: 30,
          borderRadius: "50%",
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 15,
          background: selected ? C.primary : "rgba(var(--et-ink-rgb),0.06)",
        }}
      >
        {gender === "female" ? "🎙" : "🎤"}
      </span>
      {label}
    </button>
  );
}

// ── 9:16 device frame for the result video + the header demo ──────────────────
function PhoneFrame({ children, isMobile, width }: { children: React.ReactNode; isMobile: boolean; width?: number }) {
  const innerWidth = width ?? (isMobile ? "min(78vw, 280px)" : 280);
  return (
    <div
      style={{
        display: "inline-block",
        padding: 8,
        borderRadius: 28,
        background: C.card,
        border: `1px solid ${C.border}`,
        boxShadow: `${GLOW.soft}, ${HAIRLINE}`,
      }}
    >
      <div
        style={{
          width: innerWidth,
          borderRadius: 22,
          overflow: "hidden",
          background: "#000",
          lineHeight: 0,
        }}
      >
        {children}
      </div>
    </div>
  );
}

function UploadRow({
  accept,
  label,
  done,
  onPick,
}: {
  accept: string;
  label: string;
  done: boolean;
  onPick: (fl: FileList | null) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div>
      <input
        ref={ref}
        type="file"
        accept={accept}
        style={{ display: "none" }}
        onChange={(e) => onPick(e.target.files)}
      />
      <button
        className="spk-lift"
        onClick={() => ref.current?.click()}
        style={{
          width: "100%",
          padding: "14px 16px",
          background: done ? "rgba(61,220,151,0.08)" : C.card,
          border: `1px dashed ${done ? C.ok : C.border}`,
          borderRadius: 10,
          color: done ? C.ok : C.sub,
          fontSize: 13,
          cursor: "pointer",
          fontFamily: FONT,
          textAlign: "left",
        }}
      >
        {done ? `✓ ${label}` : `＋ ${label}`}
      </button>
    </div>
  );
}

// Segmented "pill group" tab row. A tab may be `muted` (visually subordinate —
// used to de-emphasize the beta link source).
function TabRow({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: string; label: string; muted?: boolean }[];
  active: string;
  onChange: (id: string) => void;
}) {
  return (
    <div
      style={{
        display: "inline-flex",
        gap: 4,
        flexWrap: "wrap",
        padding: 4,
        borderRadius: 12,
        background: C.card,
        border: `1px solid ${C.border}`,
      }}
    >
      {tabs.map((tab) => {
        const on = active === tab.id;
        return (
          <button
            key={tab.id}
            onClick={() => onChange(tab.id)}
            style={{
              padding: "8px 16px",
              borderRadius: 9,
              border: `1px solid ${on ? C.primary : "transparent"}`,
              background: on ? "rgba(var(--et-accent-rgb),0.18)" : "transparent",
              boxShadow: on ? GLOW.soft : "none",
              color: on ? C.text : tab.muted ? C.faint : C.sub,
              fontSize: 13,
              fontWeight: on ? 700 : tab.muted ? 400 : 500,
              cursor: "pointer",
              fontFamily: FONT,
              transition: "all .18s ease",
            }}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

function SelectPill({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
      <span style={{ color: C.faint, fontSize: 12 }}>{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          padding: "7px 10px",
          background: C.card,
          border: `1px solid ${C.border}`,
          borderRadius: 8,
          color: C.text,
          fontSize: 13,
          fontFamily: FONT,
          cursor: "pointer",
        }}
      >
        {options.map((o) => (
          <option key={o} value={o} style={{ background: C.card }}>
            {o}
          </option>
        ))}
      </select>
    </div>
  );
}

function NavRow({
  left,
  right,
}: {
  left?: { label: string; onClick: () => void };
  right?: { label: string; onClick: () => void; disabled?: boolean; hint?: string; dataTour?: string };
}) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", marginTop: 26, gap: 12 }}>
      <div>{left && <GhostBtn onClick={left.onClick}>{left.label}</GhostBtn>}</div>
      <div style={{ textAlign: "right" }}>
        {right && (
          <div data-tour={right.dataTour}>
            <PrimaryBtn onClick={right.onClick} disabled={right.disabled} title={right.disabled ? right.hint : undefined}>
              {right.label}
            </PrimaryBtn>
            {right.disabled && right.hint && (
              <div style={{ color: C.faint, fontSize: 12, marginTop: 8 }}>{right.hint}</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function CompositionSlider({
  label,
  value,
  min,
  max,
  step,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <label style={{ display: "grid", gap: 8, color: C.sub, fontSize: 12.5 }}>
      <span style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
        <span>{label}</span>
        <strong style={{ color: C.text }}>{value.toFixed(step < 0.1 ? 2 : 1)}</strong>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        style={{ width: "100%", accentColor: C.primary, cursor: disabled ? "wait" : "pointer" }}
      />
    </label>
  );
}

function PrimaryBtn({
  children,
  onClick,
  disabled,
  title,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      style={{
        padding: "12px 24px",
        background: disabled ? "rgba(var(--et-accent-rgb),0.30)" : C.primary,
        border: "none",
        borderRadius: 12,
        color: "#fff",
        fontSize: 14,
        fontWeight: 700,
        cursor: disabled ? "not-allowed" : "pointer",
        fontFamily: FONT,
        opacity: disabled ? 0.7 : 1,
        boxShadow: disabled ? "none" : GLOW.btn,
        transition: "transform .18s ease, box-shadow .18s ease",
      }}
      onMouseEnter={(e) => {
        if (disabled) return;
        e.currentTarget.style.transform = "translateY(-2px)";
        e.currentTarget.style.boxShadow = GLOW.btnHover;
      }}
      onMouseLeave={(e) => {
        if (disabled) return;
        e.currentTarget.style.transform = "none";
        e.currentTarget.style.boxShadow = GLOW.btn;
      }}
    >
      {children}
    </button>
  );
}

function GhostBtn({
  children,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        padding: "11px 18px",
        background: "transparent",
        border: `1px solid ${C.border}`,
        borderRadius: 12,
        color: disabled ? C.faint : C.text,
        fontSize: 13,
        fontWeight: 600,
        cursor: disabled ? "not-allowed" : "pointer",
        fontFamily: FONT,
        opacity: disabled ? 0.6 : 1,
        transition: "border-color .18s ease, background .18s ease",
      }}
      onMouseEnter={(e) => {
        if (disabled) return;
        e.currentTarget.style.borderColor = "var(--et-accent)";
        e.currentTarget.style.background = "rgba(var(--et-accent-rgb),0.10)";
      }}
      onMouseLeave={(e) => {
        if (disabled) return;
        e.currentTarget.style.borderColor = "var(--et-border)";
        e.currentTarget.style.background = "transparent";
      }}
    >
      {children}
    </button>
  );
}

// ── confirm-before-spend dialog (reuses the page's overlay style) ─────────────
function ConfirmDialog({
  title,
  body,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onCancel(); }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1400,
        background: "rgba(8,8,18,0.6)",
        backdropFilter: "blur(3px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
        fontFamily: FONT,
      }}
    >
      <div
        style={{
          width: "min(420px, 100%)",
          background: C.panel,
          border: `1px solid ${C.border}`,
          borderRadius: 16,
          padding: 22,
          boxShadow: `${GLOW.panel}, ${HAIRLINE}`,
          color: C.text,
        }}
      >
        <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 10 }}>{title}</div>
        <div style={{ fontSize: 13.5, lineHeight: 1.65, color: C.sub, marginBottom: 20 }}>{body}</div>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
          <GhostBtn onClick={onCancel}>{cancelLabel}</GhostBtn>
          <PrimaryBtn onClick={onConfirm}>{confirmLabel}</PrimaryBtn>
        </div>
      </div>
    </div>
  );
}

function BusyOverlay({ msg }: { msg: string }) {
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: "rgba(13,13,26,0.72)",
        borderRadius: 20,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 5,
        backdropFilter: "blur(2px)",
      }}
    >
      <div
        className="spk-spin"
        style={{
          width: 34,
          height: 34,
          border: `3px solid ${C.border}`,
          borderTopColor: C.primary,
          borderRadius: "50%",
        }}
      />
      <p style={{ color: C.sub, fontSize: 13, marginTop: 14 }}>{msg || "…"}</p>
    </div>
  );
}
