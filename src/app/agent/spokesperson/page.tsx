"use client";

// 口播数字人「一键复刻」向导 — 6-step wizard.
//
// Flow: ① 上传/来源 → ② 改写 → ③ 配音 → ④ 选数字人 → ⑤ 生成 → ⑥ 出片
// Brand-locked: bg #0d0d1a / panel #111118 / card #1a1a2e / primary var(--et-accent) /
// Noto Sans SC, inline styles, no component lib.
//
// Backbone is fully wired end-to-end TODAY via the manual path:
//   upload a clip → (paste OR ASR a script) → AI rewrite → TTS (preset or
//   cloned voice) → lipsync onto the clip (/api/generate-video) → poll → result.
// The 抖音/小红书 link auto-extract (/api/extract-video) is stubbed (501) with a
// clean fallback, so the wizard never blocks on it.

import { useState, useRef, useCallback, useEffect } from "react";
import { useIsMobile } from "@/hooks/useIsMobile";
import { TTS_VOICES, DEFAULT_VOICE_ID } from "@/lib/tts-voices";
import { pushProject, newProjectId } from "@/lib/projects";
import GenerationProgress from "@/components/GenerationProgress";
import { useI18n } from "@/components/uiPrefs";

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
}

// upload one or more files → fal CDN urls (reuses /api/upload).
async function uploadFiles(files: File[]): Promise<Uploaded[]> {
  const fd = new FormData();
  files.forEach((f) => fd.append("files", f));
  const res = await fetch("/api/upload", { method: "POST", body: fd });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j?.error || `上传失败 (${res.status})`);
  }
  const j = (await res.json()) as { files?: Uploaded[] };
  return j.files || [];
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

  // ② rewrite
  const [rewritten, setRewritten] = useState("");
  const [estSeconds, setEstSeconds] = useState<number | null>(null);

  // ③ voice / TTS
  const [voiceMode, setVoiceMode] = useState<"preset" | "clone">("preset");
  const [voiceId, setVoiceId] = useState<string>(DEFAULT_VOICE_ID);
  const [clonedVoiceId, setClonedVoiceId] = useState<string>("");
  const [speed, setSpeed] = useState(1.2); // 正常 preset (默认)
  const [ttsLang, setTtsLang] = useState<string>("中文"); // 配音语言 → sent as targetLang
  const [ttsAudioUrl, setTtsAudioUrl] = useState("");
  const [ttsDurationMs, setTtsDurationMs] = useState<number | undefined>(undefined);
  const [ttsTranslatedText, setTtsTranslatedText] = useState(""); // spoken text when translated
  const [voicePreviewUrl, setVoicePreviewUrl] = useState("");

  // ④ avatar — MVP primary path uses the user's own clip (lipsync). preset grid
  //   is empty until fal-hosted licensed portraits exist (see avatar-library.ts).
  const [avatarMode] = useState<"clip">("clip");

  // ⑤ render
  const [renderStatus, setRenderStatus] = useState("");
  // Wall-clock ms when the render was submitted — sole time origin for the
  // step-⑤ elapsed clock / simulated progress (backend gives no %/ETA).
  const [renderStartedAt, setRenderStartedAt] = useState(0);
  // Soft, non-blocking notice when we auto-trimmed audio/video to match durations.
  const [trimNotice, setTrimNotice] = useState("");

  // ⑥ result
  const [resultUrl, setResultUrl] = useState("");

  // shared
  const [busy, setBusy] = useState(false);
  const [busyMsg, setBusyMsg] = useState("");
  const [error, setError] = useState("");
  const jobIdRef = useRef<string>("");

  // create a persisted job on mount (fail-soft — null if table/Supabase absent)
  useEffect(() => {
    let cancelled = false;
    postJSON<{ job?: { id?: string } | null }>("/api/spokesperson/jobs", {})
      .then((j) => {
        if (!cancelled && j?.job?.id) jobIdRef.current = j.job.id;
      })
      .catch(() => {}); // in-memory flow if it fails
    return () => {
      cancelled = true;
    };
  }, []);

  // best-effort persist (never blocks the UI)
  const persist = useCallback((patch: Record<string, unknown>) => {
    const id = jobIdRef.current;
    if (!id) return;
    fetch(`/api/spokesperson/jobs/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ patch }),
    }).catch(() => {});
  }, []);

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

  // ── ① extract / resolve the original script ──────────────────────────────
  const handleUpload = useCallback(
    async (fileList: FileList | null, as: "clip" | "sample") => {
      if (!fileList || fileList.length === 0) return;
      setError("");
      setBusy(true);
      setBusyMsg(t("上传中…", "Uploading…"));
      try {
        const file = fileList[0];
        const [u] = await uploadFiles([file]);
        if (!u) throw new Error(t("上传失败", "Upload failed"));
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
          persist({ inputs: { clipUrl: u.url, clipDurationSec: durSec } });
        } else {
          setSampleAudio(u);
          persist({ inputs: { sampleAudioUrl: u.url } });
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
      const body =
        media.kind === "audio" ? { audioUrl: media.url } : { videoUrl: media.url };
      const j = await postJSON<{ script: string }>("/api/extract-script", body);
      setSourceScript(j.script);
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
      const j = await postJSON<{ videoUrl: string }>("/api/extract-video", { url: link.trim() });
      // got media → ASR it
      setBusyMsg(t("正在识别语音…", "Transcribing speech…"));
      const asr = await postJSON<{ script: string }>("/api/extract-script", { videoUrl: j.videoUrl });
      setSourceScript(asr.script);
      persist({ inputs: { sourceUrl: link.trim(), sourceScript: asr.script }, stage: "extracted" });
      goStep(2);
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
    setSourceScript(pastedScript.trim());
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
    setError("");
    setBusy(true);
    setBusyMsg(t("正在克隆音色…", "Cloning voice…"));
    try {
      const body =
        src.kind === "audio"
          ? { audioUrl: src.url, previewText: "这是用克隆音色生成的试听。" }
          : { videoUrl: src.url, previewText: "这是用克隆音色生成的试听。" };
      const j = await postJSON<{ voiceId: string; previewUrl?: string }>("/api/voice-clone", body);
      setClonedVoiceId(j.voiceId);
      setVoiceId(j.voiceId);
      if (j.previewUrl) setVoicePreviewUrl(j.previewUrl);
      persist({ outputs: { voiceId: j.voiceId, voicePreviewUrl: j.previewUrl } });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
      setBusyMsg("");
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
    setError("");
    setBusy(true);
    setBusyMsg(t("正在生成配音…", "Generating voice…"));
    try {
      const j = await postJSON<{ audioUrl: string; durationMs?: number; translatedText?: string; cost?: number }>("/api/tts", {
        text: rewritten,
        voiceId: useVoice,
        speed,
        targetLang: ttsLang,
      });
      setTtsAudioUrl(j.audioUrl);
      setTtsDurationMs(j.durationMs);
      // When dubbing in another language the backend returns the spoken
      // (translated) text — surface it so the user can see what was said.
      setTtsTranslatedText(j.translatedText || "");
      persist({ outputs: { audioUrl: j.audioUrl, voiceId: useVoice, ttsLang }, status: "tts", stage: "tts" });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
      setBusyMsg("");
    }
  }

  // ── ⑤ render (lipsync onto the user's clip) + poll ─────────────────────────
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Brief hold after COMPLETED so the 100%-snap + checkmark in GenerationProgress
  // can paint before we advance to step 6 (otherwise step 5 unmounts instantly).
  const completeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (pollRef.current) clearInterval(pollRef.current);
    if (completeTimerRef.current) clearTimeout(completeTimerRef.current);
  }, []);

  async function handleRender() {
    if (!ttsAudioUrl) {
      setError(t("请先在第③步生成配音", "Please generate a voice in step ③ first"));
      return;
    }
    if (!clip) {
      setError(t("请先上传你的口播片段（数字人形象来源）", "Please upload your talking-head clip (avatar source) first"));
      return;
    }
    setError("");
    setTrimNotice("");
    setBusy(true);
    setBusyMsg(t("正在提交渲染…", "Submitting render…"));
    setRenderStatus("");
    setResultUrl("");
    try {
      // video + audio → lipsync. We send the TTS audio length so the server can
      // auto-fit durations (trim the longer to match) instead of hard-failing.
      const j = await postJSON<{ requestId: string; model: string; kind: string; cost: number; trimmed?: "audio" | "video" | null }>(
        "/api/generate-video",
        { videoUrl: clip.url, audioUrl: ttsAudioUrl, ratio: "9:16", audioDurationMs: ttsDurationMs, videoDurationMs: clipDurationMs },
      );
      if (j.trimmed === "audio") setTrimNotice(t("配音比你的片段长，已自动裁剪配音末尾以匹配片段时长。想保留完整文案？请上传更长的口播片段。", "The voice was longer than your clip — the voice tail was trimmed to match the clip. Want to keep the full script? Upload a longer clip."));
      else if (j.trimmed === "video") setTrimNotice(t("你的片段比配音长，已自动裁剪片段末尾以匹配配音时长。", "Your clip was longer than the voice — the clip tail was trimmed to match the voice."));
      setRenderStatus("IN_QUEUE");
      setRenderStartedAt(Date.now()); // time origin for the step-⑤ elapsed clock
      persist({
        outputs: { falRequestId: j.requestId, falModel: j.model },
        status: "rendering",
        stage: "rendering",
        creditsDelta: j.cost,
      });
      goStep(5);
      startPolling(j.requestId, j.model);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
      setBusyMsg("");
    }
  }

  function startPolling(rid: string, model: string) {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/video-status?requestId=${encodeURIComponent(rid)}&model=${encodeURIComponent(model)}`,
        );
        const j = (await res.json()) as { status?: string; videoUrl?: string; error?: string };
        if (j.status) setRenderStatus(j.status);
        if (j.status === "COMPLETED" && j.videoUrl) {
          if (pollRef.current) clearInterval(pollRef.current);
          const videoUrl = j.videoUrl;
          setResultUrl(videoUrl);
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
          if (pollRef.current) clearInterval(pollRef.current);
          setError(j.error || t("渲染失败，算力已自动退还", "Render failed — credits have been refunded automatically"));
          persist({ status: "failed", error: j.error || "render failed" });
        }
      } catch {
        // transient — keep polling
      }
    }, 4000);
  }

  function resetAll() {
    if (pollRef.current) clearInterval(pollRef.current);
    if (completeTimerRef.current) clearTimeout(completeTimerRef.current);
    setStep(1);
    setMaxStepReached(1);
    setClip(null);
    setSampleAudio(null);
    setLink("");
    setPastedScript("");
    setSourceScript("");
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
    setVoiceMode("preset");
    setVoiceId(DEFAULT_VOICE_ID);
    setRenderStatus("");
    setRenderStartedAt(0);
    setTrimNotice("");
    setResultUrl("");
    setError("");
  }

  // ── render helpers ──────────────────────────────────────────────────────────
  // Real uploaded-clip length in whole seconds (derived from the in-browser probe).
  // Feeds the rewrite target so the script is budgeted to the video, not a circular estimate.
  const clipDurationSec = clipDurationMs != null ? Math.round(clipDurationMs / 1000) : null;
  const canRewrite = !!sourceScript;
  const canTTS = !!rewritten;
  const canRender = !!ttsAudioUrl && !!clip;

  return (
    <div style={{ minHeight: "100dvh", background: "transparent", fontFamily: FONT, color: C.text }}>
      <div
        style={{
          maxWidth: 960,
          margin: "0 auto",
          padding: isMobile ? "20px 16px 100px" : "32px 28px 80px",
        }}
      >
        {/* header */}
        <div style={{ marginBottom: 8 }}>
          <h1 style={{ fontSize: isMobile ? 22 : 28, fontWeight: 800, margin: 0, letterSpacing: 0.5 }}>
            {t("口播数字人 · 一键复刻", "AI Spokesperson · One-Click Clone")}
          </h1>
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

        {/* main work area */}
        <div
          style={{
            marginTop: 18,
            background: C.panel,
            border: `1px solid ${C.border}`,
            borderRadius: 16,
            padding: isMobile ? 16 : 28,
            minHeight: 320,
            position: "relative",
          }}
        >
          {busy && <BusyOverlay msg={busyMsg} />}

          {/* ─────────── STEP 1 ─────────── */}
          {step === 1 && (
            <div>
              <SectionTitle n={1} title={t("复刻来源", "Clone Source")} />
              <Label>{t("① 上传你的口播片段（5–15 秒，将用于「对口型」生成数字人）", "① Upload your talking-head clip (5–15 s, used for lip-sync)")}</Label>
              <UploadRow
                accept="video/*"
                label={clip ? t(`已上传：${clip.name}`, `Uploaded: ${clip.name}`) : t("上传视频 (mp4/mov)", "Upload video (mp4/mov)")}
                done={!!clip}
                onPick={(fl) => handleUpload(fl, "clip")}
              />
              {clip && clipDurationSec != null && (
                <div style={{ color: C.faint, fontSize: 12, marginTop: 6 }}>
                  {t(`视频时长 ≈ ${clipDurationSec}s · 改写文案将自动匹配此长度`, `Clip duration ≈ ${clipDurationSec}s · Script will be matched to this length`)}
                </div>
              )}
              <div style={{ height: 14 }} />
              <Label>{t("② 选择文案来源", "② Choose script source")}</Label>
              <TabRow
                tabs={[
                  { id: "script", label: t("✎ 直接粘贴文案", "✎ Paste script") },
                  { id: "media", label: t("⬆ 从视频/音频识别", "⬆ Transcribe from video/audio") },
                  { id: "link", label: t("🔗 粘贴链接 (beta)", "🔗 Paste link (beta)") },
                ]}
                active={sourceTab}
                onChange={(id) => setSourceTab(id as typeof sourceTab)}
              />

              {sourceTab === "script" && (
                <div style={{ marginTop: 12 }}>
                  <textarea
                    value={pastedScript}
                    onChange={(e) => setPastedScript(e.target.value)}
                    placeholder={t("粘贴参考口播脚本，或直接写你想说的内容…", "Paste a reference script, or write what you want to say…")}
                    style={taStyle(120)}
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
                    ? { label: t("下一步：改写 →", "Next: Rewrite →"), onClick: handleUsePastedScript, disabled: !pastedScript.trim() }
                    : sourceTab === "media"
                      ? { label: t("识别并继续 →", "Transcribe & continue →"), onClick: handleExtractFromMedia, disabled: !(sampleAudio || clip) }
                      : { label: t("解析并继续 →", "Parse & continue →"), onClick: handleExtractFromLink, disabled: !link.trim() }
                }
              />
            </div>
          )}

          {/* ─────────── STEP 2 ─────────── */}
          {step === 2 && (
            <div>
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
                value={rewritten}
                onChange={(e) => setRewritten(e.target.value)}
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
                right={{ label: t("下一步：配音 →", "Next: Voice →"), onClick: () => goStep(3), disabled: !rewritten.trim() }}
              />
            </div>
          )}

          {/* ─────────── STEP 3 ─────────── */}
          {step === 3 && (
            <div>
              <SectionTitle n={3} title={t("配音 (TTS)", "Voice (TTS)")} />
              <TabRow
                tabs={[
                  { id: "preset", label: t("预置音色", "Preset voice") },
                  { id: "clone", label: t("克隆我的声音 (+15)", "Clone my voice (+15)") },
                ]}
                active={voiceMode}
                onChange={(id) => setVoiceMode(id as typeof voiceMode)}
              />

              {voiceMode === "preset" && (
                <div style={{ marginTop: 12 }}>
                  <Label>{t("音色", "Voice")}</Label>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {TTS_VOICES.map((v) => (
                      <button
                        key={v.id}
                        onClick={() => setVoiceId(v.id)}
                        style={{
                          padding: "8px 14px",
                          borderRadius: 999,
                          border: `1px solid ${voiceId === v.id ? C.primary : "rgba(255,255,255,0.16)"}`,
                          background: voiceId === v.id ? "var(--et-accent-soft)" : C.card,
                          color: voiceId === v.id ? "var(--et-accent)" : "rgba(245,247,252,0.82)",
                          fontSize: 13,
                          cursor: "pointer",
                          fontFamily: FONT,
                        }}
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {voiceMode === "clone" && (
                <div style={{ marginTop: 12 }}>
                  <p style={{ color: C.sub, fontSize: 12, lineHeight: 1.6, marginBottom: 10 }}>
                    {t(
                      "用你上传的片段 / 音频克隆音色（需 ≥10 秒清晰人声）。请确保你已获授权使用该声音。",
                      "Clone a voice from your uploaded clip / audio (≥10 s of clear speech required). Make sure you have the rights to use this voice."
                    )}
                  </p>
                  <GhostBtn onClick={handleCloneVoice}>
                    {clonedVoiceId ? t("重新克隆", "Re-clone") : t("开始克隆", "Start cloning")}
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
                    onClick={() => setTtsLang(l.id)}
                    style={{
                      padding: "8px 14px",
                      borderRadius: 999,
                      border: `1px solid ${ttsLang === l.id ? C.primary : "rgba(255,255,255,0.16)"}`,
                      background: ttsLang === l.id ? "var(--et-accent-soft)" : C.card,
                      color: ttsLang === l.id ? "var(--et-accent)" : "rgba(245,247,252,0.82)",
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
                    onClick={() => setSpeed(p.value)}
                    style={{
                      padding: "8px 18px",
                      borderRadius: 999,
                      border: `1px solid ${speed === p.value ? C.primary : "rgba(255,255,255,0.16)"}`,
                      background: speed === p.value ? "rgba(107,78,255,0.18)" : C.card,
                      color: speed === p.value ? "#c4b5ff" : "rgba(245,247,252,0.82)",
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
                right={{ label: t("下一步：数字人 →", "Next: Avatar →"), onClick: () => goStep(4), disabled: !ttsAudioUrl }}
              />
            </div>
          )}

          {/* ─────────── STEP 4 ─────────── */}
          {step === 4 && (
            <div>
              <SectionTitle n={4} title={t("选择数字人", "Choose Avatar")} />
              <div
                style={{
                  background: C.card,
                  border: `1px solid ${C.border}`,
                  borderRadius: 12,
                  padding: 16,
                  display: "flex",
                  gap: 14,
                  alignItems: "center",
                }}
              >
                <div
                  style={{
                    width: 56,
                    height: 72,
                    borderRadius: 8,
                    background: "var(--et-accent-soft)",
                    border: `1px solid ${C.primary}`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 24,
                    overflow: "hidden",
                    flexShrink: 0,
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
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{t("你上传的口播片段", "Your uploaded clip")}</div>
                  <div style={{ color: C.sub, fontSize: 12, marginTop: 4 }}>
                    {clip ? clip.name : t("未上传", "Not uploaded")} · {t("将用第③步的配音对口型生成", "Lip-synced with the voice from step ③")}
                  </div>
                </div>
                <div style={{ marginLeft: "auto", color: C.ok, fontSize: 12 }}>
                  {avatarMode === "clip" && clip ? t("✓ 已选", "✓ Selected") : ""}
                </div>
              </div>
              <p style={{ color: C.faint, fontSize: 11, marginTop: 10, lineHeight: 1.5 }}>
                {t(
                  "预置数字人形象库即将上线（届时可用单张照片 + 配音生成）。当前使用你自己的片段对口型，效果最自然。",
                  "A preset avatar library is coming soon (generate from a single photo + voice). For now, using your own clip for lip-sync gives the most natural result."
                )}
              </p>

              <NavRow
                left={{ label: t("← 上一步", "← Back"), onClick: () => goStep(3) }}
                right={{ label: t("生成视频 →", "Generate video →"), onClick: handleRender, disabled: !canRender }}
              />
            </div>
          )}

          {/* ─────────── STEP 5 ─────────── */}
          {step === 5 && (
            <div style={{ textAlign: "center", padding: "30px 0" }}>
              <SectionTitle n={5} title={t("生成口播视频", "Generating Video")} center />
              <GenerationProgress
                status={renderStatus}
                startedAt={renderStartedAt}
                previewUrl={clip?.url}
              />
              <p style={{ color: C.faint, fontSize: 12, marginTop: 18 }}>
                {t("失败会自动退还算力。请勿关闭页面。", "Credits are refunded automatically on failure. Do not close this page.")}
              </p>
              {trimNotice && (
                <div style={{
                  margin: "14px auto 0", maxWidth: 460, padding: "10px 14px", textAlign: "left",
                  background: "rgba(107,78,255,0.10)", border: "1px solid rgba(107,78,255,0.35)",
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
            <div style={{ textAlign: "center" }}>
              <SectionTitle n={6} title={t("完成 🎉", "Done 🎉")} center />
              {resultUrl ? (
                <div style={{ marginTop: 12 }}>
                  <video
                    src={resultUrl}
                    controls
                    style={{
                      maxWidth: isMobile ? "100%" : 320,
                      width: "100%",
                      borderRadius: 12,
                      border: `1px solid ${C.border}`,
                      background: "#000",
                    }}
                  />
                  <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 16, flexWrap: "wrap" }}>
                    <a href={resultUrl} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}>
                      <PrimaryBtn>{t("下载 / 打开", "Download / Open")}</PrimaryBtn>
                    </a>
                    <GhostBtn onClick={resetAll}>{t("再做一条", "Make another")}</GhostBtn>
                    <GhostBtn onClick={() => goStep(2)}>{t("微调文案重做", "Tweak script & redo")}</GhostBtn>
                  </div>
                </div>
              ) : (
                <p style={{ color: C.sub, marginTop: 16 }}>{t("结果生成中…", "Generating result…")}</p>
              )}
            </div>
          )}
        </div>
      </div>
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
    <div style={{ display: "flex", alignItems: "center", marginTop: 18, gap: isMobile ? 2 : 6 }}>
      {steps.map((s, i) => {
        const active = s.n === step;
        const reached = s.n <= maxStep;
        return (
          <div key={s.n} style={{ display: "flex", alignItems: "center", flex: i < steps.length - 1 ? 1 : "0 0 auto" }}>
            <button
              onClick={() => reached && onJump(s.n)}
              disabled={!reached}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                background: "none",
                border: "none",
                cursor: reached ? "pointer" : "default",
                padding: 0,
                fontFamily: FONT,
              }}
            >
              <span
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 12,
                  fontWeight: 700,
                  background: active ? C.primary : reached ? "var(--et-accent-soft)" : C.card,
                  color: active ? "var(--et-text)" : reached ? "var(--et-accent)" : C.faint,
                  border: `1px solid ${active || reached ? C.primary : C.border}`,
                  flexShrink: 0,
                }}
              >
                {s.n}
              </span>
              {!isMobile && (
                <span style={{ fontSize: 13, color: active ? C.text : reached ? C.sub : C.faint, fontWeight: active ? 700 : 400 }}>
                  {s.label}
                </span>
              )}
            </button>
            {i < steps.length - 1 && (
              <div
                style={{
                  flex: 1,
                  height: 1,
                  margin: isMobile ? "0 3px" : "0 8px",
                  background: s.n < maxStep ? C.primary : C.border,
                }}
              />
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
        {label}
      </button>
    </div>
  );
}

function TabRow({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: string; label: string }[];
  active: string;
  onChange: (id: string) => void;
}) {
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {tabs.map((t) => (
        <button
          key={t.id}
          onClick={() => onChange(t.id)}
          style={{
            padding: "8px 14px",
            borderRadius: 8,
            border: `1px solid ${active === t.id ? C.primary : "rgba(255,255,255,0.16)"}`,
            background: active === t.id ? C.primary : "rgba(255,255,255,0.04)",
            color: active === t.id ? "#ffffff" : "rgba(245,247,252,0.82)",
            fontSize: 13,
            fontWeight: 600,
            cursor: "pointer",
            fontFamily: FONT,
            boxShadow: active === t.id ? "0 2px 10px rgba(124,139,255,0.30)" : "none",
            transition: "all 0.15s ease",
          }}
        >
          {t.label}
        </button>
      ))}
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
  right?: { label: string; onClick: () => void; disabled?: boolean };
}) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", marginTop: 26, gap: 12 }}>
      <div>{left && <GhostBtn onClick={left.onClick}>{left.label}</GhostBtn>}</div>
      <div>{right && <PrimaryBtn onClick={right.onClick} disabled={right.disabled}>{right.label}</PrimaryBtn>}</div>
    </div>
  );
}

function PrimaryBtn({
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
        padding: "11px 22px",
        background: disabled ? "rgba(124,139,255,0.30)" : C.primary,
        border: "none",
        borderRadius: 10,
        color: disabled ? "rgba(245,247,252,0.7)" : "#ffffff",
        fontSize: 14,
        fontWeight: 700,
        cursor: disabled ? "not-allowed" : "pointer",
        fontFamily: FONT,
        boxShadow: disabled ? "none" : "0 6px 18px rgba(124,139,255,0.35)",
        transition: "all 0.15s ease",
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
        padding: "10px 18px",
        background: "transparent",
        border: `1px solid rgba(255,255,255,0.16)`,
        borderRadius: 10,
        color: disabled ? "rgba(245,247,252,0.45)" : C.text,
        fontSize: 13,
        cursor: disabled ? "not-allowed" : "pointer",
        fontFamily: FONT,
        transition: "all 0.15s ease",
      }}
    >
      {children}
    </button>
  );
}

function BusyOverlay({ msg }: { msg: string }) {
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: "rgba(13,13,26,0.72)",
        borderRadius: 16,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 5,
        backdropFilter: "blur(2px)",
      }}
    >
      <div
        style={{
          width: 34,
          height: 34,
          border: `3px solid ${C.border}`,
          borderTopColor: C.primary,
          borderRadius: "50%",
          animation: "spk-spin 0.8s linear infinite",
        }}
      />
      <p style={{ color: C.sub, fontSize: 13, marginTop: 14 }}>{msg || "…"}</p>
      <style>{`@keyframes spk-spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}
