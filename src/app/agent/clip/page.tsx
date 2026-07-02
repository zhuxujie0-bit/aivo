"use client";

import { useEffect, useRef, useState } from "react";

const CLIP_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
const POLL_INTERVAL_MS = 3000;

type ClipResult = {
  id?: string;
  url: string;
  title?: string;
  transcript?: string;
  thumbnailUrl?: string;
  startSeconds?: number;
  endSeconds?: number;
  durationSeconds?: number;
};

type ClipStatusResponse = {
  status?: string;
  progress?: number;
  clips?: ClipResult[];
  error?: string;
};

type Generation = {
  id: string;
  thumbnail_url?: string | null;
  media_type?: string;
  prompt_preview?: string;
  video_url?: string | null;
  video_urls?: string[];
  meta?: Record<string, unknown> | null;
  context?: string;
  created_at?: string;
};

function clipListFromGeneration(item: Generation): ClipResult[] {
  const metaClips = item.meta?.clips;
  if (Array.isArray(metaClips)) {
    const clips = metaClips.filter((clip): clip is ClipResult => {
      return !!clip && typeof clip === "object" && typeof (clip as ClipResult).url === "string";
    });
    if (clips.length > 0) return clips;
  }

  const urls = Array.isArray(item.video_urls) && item.video_urls.length > 0
    ? item.video_urls
    : item.video_url
      ? [item.video_url]
      : [];
  return urls.map((url, index) => ({ id: `${item.id}-${index}`, url }));
}

function firstUploadUrl(data: unknown): string {
  const payload = data as { url?: unknown; files?: Array<{ url?: unknown; kind?: unknown }> };
  if (typeof payload.url === "string" && payload.url) return payload.url;
  const video = payload.files?.find((file) => file.kind === "video" && typeof file.url === "string");
  return typeof video?.url === "string" ? video.url : "";
}

export default function ClipStudioPage() {
  const [clipCount, setClipCount] = useState(5);
  const [sourceUrl, setSourceUrl] = useState("");
  const [sourceName, setSourceName] = useState("");
  const [localPreviewUrl, setLocalPreviewUrl] = useState("");
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [aspectRatio, setAspectRatio] = useState<"9:16" | "1:1" | "16:9">("9:16");
  const [captions, setCaptions] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState("Ready when your source video is.");
  const [requestId, setRequestId] = useState("");
  const [clips, setClips] = useState<ClipResult[]>([]);
  const [history, setHistory] = useState<Array<{ id: string; title: string; clips: ClipResult[]; createdAt?: string }>>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearPoll = () => {
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    void loadHistory();
    return () => {
      clearPoll();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    };
  }, [localPreviewUrl]);

  async function loadHistory() {
    setHistoryLoading(true);
    try {
      const res = await fetch("/api/generations");
      const data = await res.json().catch(() => ({}));
      const generations = Array.isArray(data.generations) ? data.generations as Generation[] : [];
      const clipPacks = generations
        .filter((item) => item.context === "heygen-clip" && item.media_type === "video")
        .map((item) => ({
          id: item.id,
          title: item.prompt_preview || "Clip pack",
          clips: clipListFromGeneration(item),
          createdAt: item.created_at,
        }))
        .filter((item) => item.clips.length > 0);
      setHistory(clipPacks);
    } catch {
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  }

  async function uploadSource(file: File) {
    clearPoll();
    setError("");
    setClips([]);
    setRequestId("");
    setProgress(0);

    if (!file.type.startsWith("video/")) {
      setSourceUrl("");
      setSourceName("");
      setLocalPreviewUrl("");
      setStatusText("Ready when your source video is.");
      setError("Source must be a video file.");
      return;
    }

    setStatusText("Uploading source video...");
    setUploading(true);

    const previewUrl = URL.createObjectURL(file);
    setLocalPreviewUrl(previewUrl);
    setSourceName(file.name);

    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { error?: string }).error || "Upload failed");
      const uploadedUrl = firstUploadUrl(data);
      if (!uploadedUrl) throw new Error("Upload did not return a video URL");
      setSourceUrl(uploadedUrl);
      setStatusText("Source video is ready. Pick a clip count and generate.");
    } catch (err) {
      setSourceUrl("");
      setStatusText("Ready when your source video is.");
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function pollClipStatus(nextRequestId: string, requestedCount: number) {
    try {
      const res = await fetch(`/api/clip-status?requestId=${encodeURIComponent(nextRequestId)}`);
      const data = await res.json().catch(() => ({})) as ClipStatusResponse;
      if (!res.ok) throw new Error(data.error || `Status check failed (${res.status})`);

      if (data.status === "completed") {
        const completedClips = Array.isArray(data.clips) ? data.clips.filter((clip) => clip.url) : [];
        setClips(completedClips);
        setProgress(100);
        setSubmitting(false);
        setStatusText(`Generated ${completedClips.length} of up to ${requestedCount} clips.`);
        clearPoll();
        void loadHistory();
        return;
      }

      if (data.status === "failed") {
        throw new Error(data.error || "Clip generation failed");
      }

      setProgress(typeof data.progress === "number" ? Math.max(0, Math.min(99, data.progress)) : 0);
      setStatusText("Clipping is running. You can leave this page and check recent clip packs later.");
      pollTimerRef.current = setTimeout(() => {
        void pollClipStatus(nextRequestId, requestedCount);
      }, POLL_INTERVAL_MS);
    } catch (err) {
      setSubmitting(false);
      clearPoll();
      setError(err instanceof Error ? err.message : "Clip generation failed");
      setStatusText("Generation stopped before clips were ready.");
    }
  }

  async function submitClipJob() {
    const videoUrl = sourceUrl.trim();
    if (!videoUrl || uploading || submitting) return;

    clearPoll();
    setError("");
    setClips([]);
    setProgress(0);
    setSubmitting(true);
    setStatusText("Preparing source video. Short clips are extended automatically.");

    try {
      const res = await fetch("/api/clip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          videoUrl,
          clipCount,
          title: title.trim() || undefined,
          prompt: prompt.trim() || undefined,
          aspectRatio,
          captions,
        }),
      });
      const data = await res.json().catch(() => ({})) as { requestId?: string; clipJobId?: string; error?: string };
      if (!res.ok) throw new Error(data.error || `Clip request failed (${res.status})`);
      const nextRequestId = data.requestId || data.clipJobId || "";
      if (!nextRequestId) throw new Error("Clip request did not return a job id");
      setRequestId(nextRequestId);
      setStatusText("Clip job submitted. Waiting for the first status update...");
      await pollClipStatus(nextRequestId, clipCount);
    } catch (err) {
      setSubmitting(false);
      setStatusText("Ready when your source video is.");
      setError(err instanceof Error ? err.message : "Clip request failed");
    }
  }

  const sourceReady = !!sourceUrl.trim();
  const previewSrc = localPreviewUrl || sourceUrl.trim();
  const activeCount = clips.length;

  return (
    <main className="clipStudio">
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        className="clipHiddenInput"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void uploadSource(file);
          event.currentTarget.value = "";
        }}
      />

      <section className="clipHero">
        <div>
          <p className="clipEyebrow">AI Clip Studio</p>
          <h1>Turn one source video into a clip pack</h1>
          <p className="clipLead">
            Upload a source video, choose how many highlights you want, and the backend will prep short footage before clipping.
          </p>
        </div>
        <div className="clipMetric" aria-label="Recommended source duration">
          <strong>30s+</strong>
          <span>Recommended source length</span>
        </div>
      </section>

      <section className="clipGrid">
        <div className="clipPanel controlsPanel">
          <div className="clipSectionHeader">
            <span>Source</span>
            <small>Video file or public video URL</small>
          </div>

          <button
            type="button"
            className="uploadZone"
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              const file = event.dataTransfer.files?.[0];
              if (file) void uploadSource(file);
            }}
          >
            <span className="uploadIcon">+</span>
            <strong>Upload source video</strong>
            <small>{sourceName || "Drop an MP4/MOV here, or click to browse."}</small>
          </button>

          <label className="fieldBlock">
            <span>Paste a video link</span>
            <input
              value={sourceUrl}
              onChange={(event) => {
                clearPoll();
                setSourceUrl(event.target.value);
                setSourceName("");
                setClips([]);
                setRequestId("");
                setError("");
                setStatusText(event.target.value.trim() ? "Source link added. Pick a clip count and generate." : "Ready when your source video is.");
              }}
              placeholder="https://cdn.example.com/source.mp4"
            />
          </label>

          <div className="noticeRow">
            <span>Recommended: 30s+ source video</span>
            <small>Short source? We&apos;ll prep it automatically before clipping.</small>
          </div>

          <div className="clipSectionHeader">
            <span>How many clips do you want?</span>
            <small>Pick 1-10. The final count depends on usable highlights.</small>
          </div>
          <div className="countGrid" role="group" aria-label="Clip count">
            {CLIP_OPTIONS.map((n) => (
              <button
                key={n}
                type="button"
                className={n === clipCount ? "countButton active" : "countButton"}
                onClick={() => setClipCount(n)}
                aria-pressed={n === clipCount}
              >
                {n}
              </button>
            ))}
          </div>
          <p className="helperCopy">We&apos;ll generate up to {clipCount} clips. Shorter videos may produce fewer usable highlights.</p>

          <label className="fieldBlock">
            <span>Clip pack title</span>
            <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Optional title for this clip pack" />
          </label>

          <label className="fieldBlock">
            <span>Optional direction</span>
            <textarea
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              rows={3}
              placeholder="Example: prioritize hooks, product moments, and direct calls to action."
            />
          </label>

          <div className="optionRow">
            <label>
              <span>Format</span>
              <select value={aspectRatio} onChange={(event) => setAspectRatio(event.target.value as "9:16" | "1:1" | "16:9")}>
                <option value="9:16">9:16 vertical</option>
                <option value="1:1">1:1 square</option>
                <option value="16:9">16:9 wide</option>
              </select>
            </label>
            <label className="captionToggle">
              <input type="checkbox" checked={captions} onChange={(event) => setCaptions(event.target.checked)} />
              <span>Captions</span>
            </label>
          </div>

          {error && <div className="errorBox">{error}</div>}

          <button
            type="button"
            className="generateButton"
            disabled={!sourceReady || uploading || submitting}
            onClick={() => void submitClipJob()}
          >
            {uploading ? "Uploading..." : submitting ? "Generating clips..." : `Generate up to ${clipCount} clips`}
          </button>
        </div>

        <div className="clipPanel previewPanel">
          <div className="clipSectionHeader">
            <span>Output</span>
            <small>{requestId ? `Job ${requestId}` : "Generated clips appear here"}</small>
          </div>

          <div className="previewFrame">
            {previewSrc ? (
              <video src={previewSrc} controls muted playsInline />
            ) : (
              <div className="emptyPreview">
                <strong>No source selected</strong>
                <span>Upload source video or paste a public video URL to start.</span>
              </div>
            )}
          </div>

          <div className="statusCard">
            <div>
              <strong>Generated {activeCount} of up to {clipCount} clips</strong>
              <span>{statusText}</span>
            </div>
            <div className="progressTrack" aria-label="Clip progress">
              <span style={{ width: `${progress}%` }} />
            </div>
          </div>

          <div className="resultGrid">
            {clips.map((clip, index) => (
              <article className="clipCard" key={clip.id || clip.url}>
                <video src={clip.url} controls playsInline poster={clip.thumbnailUrl} />
                <div>
                  <strong>{clip.title || `Clip ${index + 1}`}</strong>
                  {clip.durationSeconds ? <span>{Math.round(clip.durationSeconds)}s</span> : null}
                  <a href={clip.url} target="_blank" rel="noreferrer">Open clip</a>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="clipPanel historyPanel">
        <div className="clipSectionHeader">
          <span>Recent clip packs</span>
          <small>{historyLoading ? "Loading..." : `${history.length} saved packs`}</small>
        </div>
        {history.length === 0 ? (
          <p className="historyEmpty">Completed clip packs will appear here after generation finishes.</p>
        ) : (
          <div className="historyGrid">
            {history.map((pack) => (
              <article className="historyCard" key={pack.id}>
                <div>
                  <strong>{pack.title}</strong>
                  <span>{pack.clips.length} clips{pack.createdAt ? ` · ${new Date(pack.createdAt).toLocaleDateString()}` : ""}</span>
                </div>
                <div className="historyClips">
                  {pack.clips.slice(0, 4).map((clip, index) => (
                    <video key={clip.id || `${pack.id}-${index}`} src={clip.url} controls playsInline poster={clip.thumbnailUrl} />
                  ))}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <style>{`
        .clipStudio {
          min-height: 100vh;
          padding: 28px;
          color: #fff;
          font-family: 'Noto Sans SC', sans-serif;
        }
        .clipHiddenInput {
          position: fixed;
          left: -9999px;
          top: -9999px;
          opacity: 0;
          pointer-events: none;
        }
        .clipHero {
          display: flex;
          justify-content: space-between;
          gap: 24px;
          align-items: stretch;
          margin-bottom: 22px;
        }
        .clipEyebrow {
          color: rgba(255,255,255,0.42);
          font-size: 12px;
          font-weight: 800;
          letter-spacing: 0.16em;
          text-transform: uppercase;
          margin-bottom: 10px;
        }
        .clipHero h1 {
          max-width: 760px;
          font-size: clamp(34px, 6vw, 70px);
          line-height: 0.92;
          letter-spacing: -0.06em;
          margin: 0;
        }
        .clipLead {
          max-width: 680px;
          color: rgba(255,255,255,0.62);
          font-size: 15px;
          line-height: 1.6;
          margin-top: 16px;
        }
        .clipMetric {
          min-width: 180px;
          border: 1px solid rgba(255,255,255,0.1);
          border-radius: 22px;
          padding: 20px;
          background:
            radial-gradient(circle at 20% 10%, rgba(107,78,255,0.34), transparent 44%),
            rgba(13,13,26,0.78);
          display: flex;
          flex-direction: column;
          justify-content: flex-end;
        }
        .clipMetric strong {
          font-size: 44px;
          line-height: 1;
          letter-spacing: -0.06em;
        }
        .clipMetric span {
          color: rgba(255,255,255,0.58);
          font-size: 12px;
          margin-top: 8px;
        }
        .clipGrid {
          display: grid;
          grid-template-columns: minmax(320px, 410px) minmax(0, 1fr);
          gap: 18px;
          align-items: start;
        }
        .clipPanel {
          border: 1px solid rgba(255,255,255,0.09);
          border-radius: 24px;
          background: rgba(17,17,24,0.82);
          box-shadow: 0 24px 80px rgba(0,0,0,0.28);
          backdrop-filter: blur(18px);
        }
        .controlsPanel,
        .previewPanel,
        .historyPanel {
          padding: 18px;
        }
        .clipSectionHeader {
          display: flex;
          justify-content: space-between;
          gap: 16px;
          align-items: baseline;
          margin-bottom: 12px;
        }
        .clipSectionHeader span {
          font-size: 14px;
          font-weight: 800;
        }
        .clipSectionHeader small {
          color: rgba(255,255,255,0.38);
          font-size: 11px;
          text-align: right;
        }
        .uploadZone {
          width: 100%;
          min-height: 138px;
          border: 1px dashed rgba(255,255,255,0.18);
          border-radius: 18px;
          background:
            linear-gradient(135deg, rgba(107,78,255,0.15), rgba(95,223,223,0.06)),
            rgba(255,255,255,0.035);
          color: #fff;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 8px;
          cursor: pointer;
          transition: border-color 160ms ease, transform 160ms ease, background 160ms ease;
        }
        .uploadZone:hover {
          border-color: rgba(107,78,255,0.8);
          transform: translateY(-1px);
        }
        .uploadIcon {
          width: 42px;
          height: 42px;
          display: grid;
          place-items: center;
          border-radius: 50%;
          background: #6B4EFF;
          font-size: 26px;
          font-weight: 500;
        }
        .uploadZone small,
        .helperCopy,
        .historyEmpty {
          color: rgba(255,255,255,0.46);
          font-size: 12px;
          line-height: 1.5;
        }
        .fieldBlock {
          display: flex;
          flex-direction: column;
          gap: 8px;
          margin-top: 14px;
        }
        .fieldBlock span,
        .optionRow span {
          color: rgba(255,255,255,0.62);
          font-size: 12px;
          font-weight: 700;
        }
        .fieldBlock input,
        .fieldBlock textarea,
        .optionRow select {
          width: 100%;
          border: 1px solid rgba(255,255,255,0.1);
          border-radius: 12px;
          background: rgba(255,255,255,0.055);
          color: #fff;
          font: inherit;
          font-size: 13px;
          outline: none;
          padding: 11px 12px;
        }
        .fieldBlock textarea {
          resize: vertical;
          min-height: 82px;
        }
        .noticeRow {
          margin: 14px 0;
          border: 1px solid rgba(95,223,223,0.2);
          border-radius: 14px;
          background: rgba(95,223,223,0.07);
          padding: 12px;
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .noticeRow span {
          color: #B8FFFF;
          font-size: 13px;
          font-weight: 800;
        }
        .noticeRow small {
          color: rgba(255,255,255,0.52);
          font-size: 12px;
        }
        .countGrid {
          display: grid;
          grid-template-columns: repeat(10, minmax(0, 1fr));
          gap: 6px;
        }
        .countButton {
          border: 1px solid rgba(255,255,255,0.1);
          border-radius: 12px;
          background: rgba(255,255,255,0.05);
          color: rgba(255,255,255,0.68);
          cursor: pointer;
          font-weight: 800;
          height: 38px;
        }
        .countButton.active {
          border-color: rgba(107,78,255,0.8);
          background: #6B4EFF;
          color: #fff;
          box-shadow: 0 10px 24px rgba(107,78,255,0.28);
        }
        .helperCopy {
          margin-top: 10px;
        }
        .optionRow {
          display: grid;
          grid-template-columns: 1fr auto;
          gap: 12px;
          align-items: end;
          margin-top: 14px;
        }
        .optionRow label {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .captionToggle {
          min-height: 43px;
          border: 1px solid rgba(255,255,255,0.1);
          border-radius: 12px;
          padding: 0 12px;
          background: rgba(255,255,255,0.05);
          flex-direction: row !important;
          align-items: center;
        }
        .errorBox {
          margin-top: 14px;
          border: 1px solid rgba(255,84,112,0.35);
          border-radius: 12px;
          background: rgba(255,84,112,0.1);
          color: #ff9bad;
          font-size: 12px;
          padding: 10px 12px;
        }
        .generateButton {
          width: 100%;
          margin-top: 16px;
          border: 0;
          border-radius: 14px;
          background: linear-gradient(135deg, #6B4EFF, #9B6BFF);
          color: #fff;
          cursor: pointer;
          font-size: 14px;
          font-weight: 900;
          padding: 14px 16px;
          box-shadow: 0 16px 34px rgba(107,78,255,0.32);
        }
        .generateButton:disabled {
          background: rgba(255,255,255,0.09);
          color: rgba(255,255,255,0.34);
          box-shadow: none;
          cursor: not-allowed;
        }
        .previewFrame {
          min-height: 430px;
          border-radius: 20px;
          overflow: hidden;
          background:
            linear-gradient(135deg, rgba(255,255,255,0.06), transparent),
            #080812;
          display: grid;
          place-items: center;
        }
        .previewFrame video,
        .clipCard video,
        .historyClips video {
          width: 100%;
          height: 100%;
          object-fit: contain;
          background: #05050b;
          display: block;
        }
        .emptyPreview {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 8px;
          color: rgba(255,255,255,0.5);
          text-align: center;
          padding: 24px;
        }
        .emptyPreview strong {
          color: #fff;
        }
        .statusCard {
          margin-top: 14px;
          border-radius: 16px;
          background: rgba(255,255,255,0.05);
          padding: 14px;
        }
        .statusCard div:first-child {
          display: flex;
          justify-content: space-between;
          gap: 16px;
          align-items: center;
        }
        .statusCard strong {
          font-size: 14px;
        }
        .statusCard span {
          color: rgba(255,255,255,0.48);
          font-size: 12px;
          text-align: right;
        }
        .progressTrack {
          height: 6px;
          border-radius: 999px;
          background: rgba(255,255,255,0.08);
          overflow: hidden;
          margin-top: 12px;
        }
        .progressTrack span {
          display: block;
          height: 100%;
          border-radius: inherit;
          background: linear-gradient(90deg, #5FDFDF, #6B4EFF);
          transition: width 220ms ease;
        }
        .resultGrid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
          gap: 12px;
          margin-top: 14px;
        }
        .clipCard {
          border: 1px solid rgba(255,255,255,0.08);
          border-radius: 16px;
          overflow: hidden;
          background: rgba(255,255,255,0.045);
        }
        .clipCard video {
          aspect-ratio: 9 / 16;
        }
        .clipCard div {
          display: grid;
          gap: 4px;
          padding: 10px;
        }
        .clipCard strong,
        .historyCard strong {
          font-size: 13px;
        }
        .clipCard span,
        .historyCard span,
        .clipCard a {
          color: rgba(255,255,255,0.46);
          font-size: 12px;
          text-decoration: none;
        }
        .historyPanel {
          margin-top: 18px;
        }
        .historyGrid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
          gap: 12px;
        }
        .historyCard {
          border: 1px solid rgba(255,255,255,0.08);
          border-radius: 18px;
          background: rgba(255,255,255,0.04);
          padding: 12px;
        }
        .historyCard > div:first-child {
          display: flex;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 10px;
        }
        .historyClips {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 6px;
        }
        .historyClips video {
          aspect-ratio: 9 / 16;
          border-radius: 10px;
        }
        @media (max-width: 980px) {
          .clipStudio {
            padding: 18px 14px 80px;
          }
          .clipHero,
          .clipGrid {
            grid-template-columns: 1fr;
            display: grid;
          }
          .clipMetric {
            min-width: 0;
          }
          .countGrid {
            grid-template-columns: repeat(5, 1fr);
          }
          .previewFrame {
            min-height: 320px;
          }
          .statusCard div:first-child,
          .historyCard > div:first-child {
            flex-direction: column;
            align-items: flex-start;
          }
          .statusCard span,
          .clipSectionHeader small {
            text-align: left;
          }
        }
      `}</style>
    </main>
  );
}
