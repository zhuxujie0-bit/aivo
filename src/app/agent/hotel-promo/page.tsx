"use client";

// 数字人主播 · 空间宣传片 — 4-step wizard.
//
// Flow: ① 空间照片(多传 + AI 自动识别空间类型)→ ② 主播 & 音色 → ③ 脚本(AI 编剧 + 编辑)
//       → ④ 生成 → 出片
//
// 酒店上传若干空间照,得到一支「数字人主播」串讲的电影感宣传片:主播口播镜(host)与每个
// 空间的纯音乐空镜 b-roll(space)交织成片。
//
// Brand-locked: ENGINTEL tokens (var(--et-*)), Noto Sans SC, inline styles, no component lib.
//
// Backbone (all wired to live routes):
//   ① /api/upload(多图)→ /api/hotel-promo/classify(自动打标)
//   ② /api/upload(头像/音频)+ /api/voice-clone(可选克隆音色)
//   ③ /api/video-storyboard(SSE,genreId=数字人宣传片,presenter=digital-host)→ 可编辑分镜
//   ④ /api/hotel-promo/generate(SSE,逐镜 clip 进度 → 拼接 → 成片)

import { useState, useRef, useCallback } from "react";
import { useIsMobile } from "@/hooks/useIsMobile";
import { TTS_VOICES, DEFAULT_VOICE_ID } from "@/lib/tts-voices";
import { PRESET_AVATARS } from "@/lib/avatar-library";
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

const STEPS = [
  { n: 1, label: "空间照片" },
  { n: 2, label: "主播音色" },
  { n: 3, label: "脚本" },
  { n: 4, label: "出片" },
] as const;

// 空间类型标签 — 与 /api/hotel-promo/classify 的 SPACE_LABELS 保持一致。"" = 未标注。
const HOTEL_SPACE_CHIPS = [
  "大堂", "客房", "餐厅", "宴会厅", "会议室", "泳池", "外观", "健身房", "SPA", "前台", "其他",
] as const;

// 时长预设(秒)— 默认 45s。
const DURATIONS = [30, 45, 60] as const;

// 垫乐 allowlist — id 与后端 BGM_ALLOWLIST 对齐("" = 无垫乐)。
const BGM_OPTIONS = [
  { id: "", label: "无垫乐" },
  { id: "calm", label: "舒缓" },
  { id: "uplift", label: "上扬" },
  { id: "elegant", label: "高雅" },
] as const;

// 视频题材 id(后端 video-genres 配置)+ 主播形态。
const GENRE_ID = "数字人宣传片";
const PRESENTER = "digital-host";

type UploadKind = "image" | "audio" | "video";
interface Uploaded {
  url: string;
  kind: UploadKind;
  mime?: string;
  name: string;
}

// 分镜(取自 /api/video-storyboard 的 batch.top[0].shots)。
interface Shot {
  index: number;
  kind?: "host" | "space";
  dialogue?: string;
  anchorHint?: string;
  camera?: string;
  scene?: string;
  durationS?: number;
}

interface StoryboardBatch {
  top?: { shots?: Shot[] }[];
}

// ④ 逐镜片段状态
type ClipStatus = "submitted" | "done" | "failed";

// upload one or more files → fal CDN urls (reuses /api/upload).
async function uploadFiles(files: File[]): Promise<Uploaded[]> {
  const fd = new FormData();
  files.forEach((f) => fd.append("files", f));
  const res = await fetch("/api/upload", { method: "POST", body: fd });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new Error((j as { error?: string })?.error || `上传失败 (${res.status})`);
  }
  const j = (await res.json()) as { files?: Uploaded[] };
  return j.files || [];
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

// 自动镜→图指派:space 镜按 (标签==anchorHint → 首个未用 → 兜底首张) 选一张照片当首帧,
// 并尽量保证每张照片至少被用 1 次。返回 { shot.index: photoUrl }。
function autoAssign(
  shots: Shot[],
  photos: Uploaded[],
  labels: Record<string, string>,
): Record<number, string> {
  const out: Record<number, string> = {};
  if (!photos.length) return out;
  const spaceShots = shots.filter((s) => s.kind !== "host");
  const used = new Set<string>();
  for (const s of spaceShots) {
    const hint = s.anchorHint || "";
    const pick =
      (hint && photos.find((p) => labels[p.url] === hint && !used.has(p.url))) ||
      photos.find((p) => !used.has(p.url)) ||
      (hint && photos.find((p) => labels[p.url] === hint)) ||
      photos[0];
    if (pick) {
      out[s.index] = pick.url;
      used.add(pick.url);
    }
  }
  // 确保每张照片至少出现一次:把未用到的照片塞到末尾的 space 镜里(best-effort)。
  const unused = photos.filter((p) => !used.has(p.url));
  if (unused.length && spaceShots.length) {
    unused.forEach((p, i) => {
      const target = spaceShots[spaceShots.length - 1 - i] || spaceShots[spaceShots.length - 1];
      if (target) out[target.index] = p.url;
    });
  }
  return out;
}

export default function HotelPromoPage() {
  const isMobile = useIsMobile();

  // wizard position
  const [step, setStep] = useState(1);
  const [maxStepReached, setMaxStepReached] = useState(1);

  // ① 空间照片
  const [photos, setPhotos] = useState<Uploaded[]>([]);
  const [labels, setLabels] = useState<Record<string, string>>({}); // photoUrl → 空间标签
  const [classifyStatus, setClassifyStatus] = useState("");
  const classifiedRef = useRef<Set<string>>(new Set()); // 已识别过的 photoUrl(手动改了也不覆盖)
  const [hotelDetails, setHotelDetails] = useState(""); // 酒店名/定位/卖点
  const [durationS, setDurationS] = useState<number>(45);

  // ② 主播 & 音色
  const [avatarUrl, setAvatarUrl] = useState("");
  const [voiceId, setVoiceId] = useState<string>(DEFAULT_VOICE_ID);
  const [clonedVoiceId, setClonedVoiceId] = useState("");
  const [bgm, setBgm] = useState<string>("");

  // ③ 脚本
  const [shots, setShots] = useState<Shot[]>([]);
  const [dialogueEdits, setDialogueEdits] = useState<Record<number, string>>({}); // shot.index → 台词
  const [assignments, setAssignments] = useState<Record<number, string>>({}); // shot.index → photoUrl
  const [scriptStatus, setScriptStatus] = useState("");

  // ④ 生成 / 出片
  const [genTotal, setGenTotal] = useState(0);
  const [clipState, setClipState] = useState<Record<number, { status: ClipStatus; message?: string }>>({});
  const [stitching, setStitching] = useState(false);
  const [videoUrl, setVideoUrl] = useState("");
  const [downloadingVideo, setDownloadingVideo] = useState(false);
  const [insufficient, setInsufficient] = useState<{ balance?: number; needed?: number } | null>(null);

  // shared
  const [busy, setBusy] = useState(false);
  const [busyMsg, setBusyMsg] = useState("");
  const [error, setError] = useState("");

  function goStep(n: number) {
    setError("");
    setStep(n);
    setMaxStepReached((m) => Math.max(m, n));
  }
  function fail(e: unknown) {
    setError(e instanceof Error ? e.message : String(e));
  }

  // ── ① 上传空间照片 + 自动识别空间类型 ────────────────────────────────────────
  const handleAddPhotos = useCallback(async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError("");
    setBusy(true);
    setBusyMsg("上传照片中…");
    try {
      const uploaded = await uploadFiles(Array.from(fileList));
      const imgs = uploaded.filter((u) => u.kind === "image");
      if (!imgs.length) throw new Error("请上传图片文件");
      setPhotos((prev) => [...prev, ...imgs]);

      // 仅对「新照片」触发识别 — 旧照片(可能已手动校正)不重打标。
      const fresh = imgs.filter((u) => !classifiedRef.current.has(u.url));
      if (fresh.length) {
        setClassifyStatus("AI 识别中…");
        try {
          const j = await postJSON<{ labels?: string[] }>("/api/hotel-promo/classify", {
            images: fresh.map((u) => u.url),
          });
          const got = j.labels || [];
          setLabels((prev) => {
            const next = { ...prev };
            fresh.forEach((u, i) => { next[u.url] = got[i] || ""; });
            return next;
          });
          fresh.forEach((u) => classifiedRef.current.add(u.url));
          setClassifyStatus("AI 自动识别,可手动校正");
        } catch {
          // 识别失败 → 留空标签,用户手动打标,不阻断。
          fresh.forEach((u) => classifiedRef.current.add(u.url));
          setClassifyStatus("识别未完成,请手动选择空间类型");
        }
      }
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
      setBusyMsg("");
    }
  }, []);

  function removePhoto(url: string) {
    setPhotos((prev) => prev.filter((p) => p.url !== url));
    setLabels((prev) => { const n = { ...prev }; delete n[url]; return n; });
    classifiedRef.current.delete(url);
  }

  // ── ② 上传头像 ───────────────────────────────────────────────────────────────
  const handleAvatarUpload = useCallback(async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError("");
    setBusy(true);
    setBusyMsg("上传头像中…");
    try {
      const [u] = await uploadFiles([fileList[0]]);
      if (!u) throw new Error("上传失败");
      setAvatarUrl(u.url);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
      setBusyMsg("");
    }
  }, []);

  // ── ② 克隆音色(上传音频样本 → /api/voice-clone)────────────────────────────
  const handleCloneVoice = useCallback(async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError("");
    setBusy(true);
    setBusyMsg("正在克隆音色…");
    try {
      const [u] = await uploadFiles([fileList[0]]);
      if (!u) throw new Error("上传失败");
      const j = await postJSON<{ voiceId: string }>("/api/voice-clone", { audioUrl: u.url });
      setClonedVoiceId(j.voiceId);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
      setBusyMsg("");
    }
  }, []);

  const effectiveVoiceId = clonedVoiceId || voiceId;

  // ── ③ AI 编剧分镜(SSE)──────────────────────────────────────────────────────
  async function handleStoryboard() {
    if (!hotelDetails.trim()) {
      setError("请先在第①步填写酒店信息");
      return;
    }
    setError("");
    setBusy(true);
    setBusyMsg("AI 编剧分镜中…");
    setScriptStatus("");
    try {
      const assetLabels = Array.from(
        new Set(Object.values(labels).map((l) => l.trim()).filter(Boolean)),
      );
      const res = await fetch("/api/video-storyboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brief: hotelDetails.trim(),
          subject: hotelDetails.trim(),
          assetLabels,
          sellingPoints: [],
          genreId: GENRE_ID,
          presenter: PRESENTER,
          durationS,
          language: "中文",
          candidates: 2,
          pick: 1,
        }),
      });
      if (!res.ok || !res.body) {
        let msg = "分镜生成失败";
        try { const j = await res.json(); if ((j as { error?: string })?.error) msg = (j as { error: string }).error; } catch { /* keep */ }
        throw new Error(msg);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let batch: StoryboardBatch | null = null;
      let errMsg = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() ?? "";
        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith("data:")) continue;
          let evt: Record<string, unknown>;
          try { evt = JSON.parse(line.slice(5).trim()); } catch { continue; }
          if (evt.type === "progress") {
            setScriptStatus(typeof evt.phase === "string" ? `编剧中:${evt.phase}` : "编剧中…");
          } else if (evt.type === "result") {
            batch = evt.batch as StoryboardBatch;
          } else if (evt.type === "error") {
            errMsg = (evt.error as string) || "分镜生成失败";
          }
        }
      }
      if (errMsg) throw new Error(errMsg);
      const newShots = batch?.top?.[0]?.shots;
      if (!newShots || !newShots.length) throw new Error("未能生成分镜,请调整酒店信息后重试");

      setShots(newShots);
      // 台词初值 = 分镜原台词;镜→图指派初值 = autoAssign。
      const dlg: Record<number, string> = {};
      newShots.forEach((s) => { if (s.kind === "host") dlg[s.index] = s.dialogue || ""; });
      setDialogueEdits(dlg);
      setAssignments(autoAssign(newShots, photos, labels));
      setScriptStatus("");
      goStep(3);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
      setBusyMsg("");
    }
  }

  // ── ④ 生成成片(SSE)─────────────────────────────────────────────────────────
  async function handleGenerate() {
    if (!avatarUrl) { setError("请先在第②步选择或上传主播头像"); return; }
    if (!effectiveVoiceId) { setError("请先在第②步选择音色"); return; }
    if (!shots.length) { setError("请先在第③步生成脚本"); return; }
    setError("");
    setInsufficient(null);
    setVideoUrl("");
    setClipState({});
    setStitching(false);
    setGenTotal(0);
    setBusy(true);
    setBusyMsg("正在提交生成…");

    // 组装 shots payload — host 用编辑后的台词;space 用照片指派的 frameUrl。
    const payloadShots = shots.map((s) => {
      const isHost = s.kind === "host";
      return {
        index: s.index,
        kind: s.kind ?? "space",
        dialogue: isHost ? (dialogueEdits[s.index] ?? s.dialogue ?? "") : undefined,
        frameUrl: isHost ? undefined : (assignments[s.index] || ""),
        camera: s.camera,
        scene: s.scene,
        durationS: s.durationS,
      };
    });

    try {
      const res = await fetch("/api/hotel-promo/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ratio: "16:9",
          avatarUrl,
          voiceId: effectiveVoiceId,
          speed: 1,
          targetLang: "中文",
          bgm,
          durationS,
          shots: payloadShots,
        }),
      });
      if (!res.ok || !res.body) {
        let msg = "生成失败";
        try { const j = await res.json(); if ((j as { error?: string })?.error) msg = (j as { error: string }).error; } catch { /* keep */ }
        throw new Error(msg);
      }
      goStep(4);
      setBusy(false);
      setBusyMsg("");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() ?? "";
        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith("data:")) continue;
          let evt: Record<string, unknown>;
          try { evt = JSON.parse(line.slice(5).trim()); } catch { continue; }
          const ev = evt.event;
          if (ev === "start") {
            setGenTotal(typeof evt.count === "number" ? evt.count : 0);
          } else if (ev === "clip") {
            const idx = evt.index as number;
            setClipState((prev) => ({
              ...prev,
              [idx]: { status: evt.status as ClipStatus, message: evt.message as string | undefined },
            }));
          } else if (ev === "stitching") {
            setStitching(true);
          } else if (ev === "done") {
            setStitching(false);
            if (typeof evt.videoUrl === "string") setVideoUrl(evt.videoUrl);
          } else if (ev === "error") {
            if (evt.code === "insufficient_credits") {
              setInsufficient({ balance: evt.balance as number | undefined, needed: evt.needed as number | undefined });
            } else {
              setError((evt.message as string) || "生成失败");
            }
          }
        }
      }
    } catch (e) {
      fail(e);
      setBusy(false);
      setBusyMsg("");
    }
  }

  function resetAll() {
    setStep(1);
    setMaxStepReached(1);
    setPhotos([]);
    setLabels({});
    classifiedRef.current = new Set();
    setClassifyStatus("");
    setHotelDetails("");
    setDurationS(45);
    setAvatarUrl("");
    setVoiceId(DEFAULT_VOICE_ID);
    setClonedVoiceId("");
    setBgm("");
    setShots([]);
    setDialogueEdits({});
    setAssignments({});
    setScriptStatus("");
    setGenTotal(0);
    setClipState({});
    setStitching(false);
    setVideoUrl("");
    setInsufficient(null);
    setError("");
  }

  // ── 派生 ────────────────────────────────────────────────────────────────────
  const canStoryboard = photos.length > 0 && !!hotelDetails.trim();
  const canGenerate = !!avatarUrl && !!effectiveVoiceId;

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
            数字人主播 · 空间宣传片
          </h1>
          <p style={{ color: C.sub, fontSize: 13, marginTop: 6, lineHeight: 1.6 }}>
            上传酒店/空间照片,AI 主播串讲 + 每个空间的电影感空镜,自动生成一支 16:9 宣传片。
          </p>
        </div>

        {/* stepper */}
        <Stepper step={step} maxStep={maxStepReached} onJump={goStep} isMobile={isMobile} />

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

          {/* ─────────── STEP 1 · 空间照片 ─────────── */}
          {step === 1 && (
            <div>
              <SectionTitle n={1} title="空间照片" />
              <Label>上传酒店/空间照片(可多选,AI 自动识别空间类型)</Label>
              <UploadRow
                accept="image/*"
                multiple
                label={photos.length ? `继续添加照片(已 ${photos.length} 张)` : "上传照片(jpg/png,可多选)"}
                done={photos.length > 0}
                onPick={handleAddPhotos}
              />
              {photos.length > 0 && (
                <div style={{ color: classifyStatus.includes("识别中") ? C.primary : C.faint, fontSize: 12, marginTop: 8 }}>
                  {classifyStatus || "AI 自动识别,可手动校正"}
                </div>
              )}

              {photos.length > 0 && (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(84px, 1fr))",
                    gap: 12,
                    marginTop: 14,
                  }}
                >
                  {photos.map((p) => (
                    <div key={p.url} style={{ width: "100%" }}>
                      <div
                        style={{
                          position: "relative",
                          width: "100%",
                          aspectRatio: "1 / 1",
                          borderRadius: 8,
                          overflow: "hidden",
                          border: `1px solid ${C.border}`,
                          background: C.card,
                        }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={p.url} alt={p.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                        <button
                          onClick={() => removePhoto(p.url)}
                          title="移除"
                          style={{
                            position: "absolute",
                            top: 2,
                            right: 2,
                            width: 18,
                            height: 18,
                            borderRadius: "50%",
                            border: "none",
                            background: "rgba(13,13,26,0.72)",
                            color: C.text,
                            fontSize: 11,
                            lineHeight: "18px",
                            cursor: "pointer",
                            padding: 0,
                          }}
                        >
                          ✕
                        </button>
                      </div>
                      <select
                        value={labels[p.url] ?? ""}
                        onChange={(e) => setLabels((prev) => ({ ...prev, [p.url]: e.target.value }))}
                        style={{
                          width: "100%",
                          marginTop: 6,
                          padding: "5px 6px",
                          background: C.card,
                          border: `1px solid ${C.border}`,
                          borderRadius: 6,
                          color: C.text,
                          fontSize: 12,
                          fontFamily: FONT,
                          cursor: "pointer",
                        }}
                      >
                        <option value="" style={{ background: C.card }}>未标注</option>
                        {HOTEL_SPACE_CHIPS.map((c) => (
                          <option key={c} value={c} style={{ background: C.card }}>{c}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              )}

              <div style={{ height: 20 }} />
              <Label>酒店信息(酒店名 / 定位 / 卖点 — 用于编剧)</Label>
              <textarea
                value={hotelDetails}
                onChange={(e) => setHotelDetails(e.target.value)}
                placeholder="例:宁波大酒店,城市核心五星商务酒店。主打江景行政房、米其林粤菜、3000㎡ 宴会厅、24h 健身泳池…"
                style={taStyle(110)}
              />

              <div style={{ height: 18 }} />
              <Label>成片时长</Label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {DURATIONS.map((d) => (
                  <Pill key={d} active={durationS === d} onClick={() => setDurationS(d)}>
                    {d}s
                  </Pill>
                ))}
              </div>

              <NavRow
                right={{ label: "下一步:主播 →", onClick: () => goStep(2), disabled: !canStoryboard }}
              />
            </div>
          )}

          {/* ─────────── STEP 2 · 主播 & 音色 ─────────── */}
          {step === 2 && (
            <div>
              <SectionTitle n={2} title="主播 & 音色" />

              <Label>主播头像</Label>
              {PRESET_AVATARS.length > 0 && (
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
                  {PRESET_AVATARS.map((a) => (
                    <button
                      key={a.id}
                      onClick={() => setAvatarUrl(a.imageUrl)}
                      style={{
                        width: 64,
                        height: 80,
                        borderRadius: 8,
                        overflow: "hidden",
                        border: `2px solid ${avatarUrl === a.imageUrl ? C.primary : C.border}`,
                        padding: 0,
                        cursor: "pointer",
                        background: C.card,
                      }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={a.imageUrl} alt={a.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    </button>
                  ))}
                </div>
              )}
              <UploadRow
                accept="image/*"
                label={avatarUrl ? "已选头像 · 点击重新上传" : "上传主播头像(单张,正脸清晰)"}
                done={!!avatarUrl}
                onPick={handleAvatarUpload}
              />
              {avatarUrl && (
                <div style={{ marginTop: 10 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={avatarUrl}
                    alt="主播头像"
                    style={{ width: 72, height: 90, objectFit: "cover", borderRadius: 8, border: `1px solid ${C.primary}` }}
                  />
                </div>
              )}

              <div style={{ height: 20 }} />
              <Label>音色</Label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {TTS_VOICES.map((v) => (
                  <Pill
                    key={v.id}
                    active={!clonedVoiceId && voiceId === v.id}
                    onClick={() => { setVoiceId(v.id); setClonedVoiceId(""); }}
                  >
                    {v.label}
                  </Pill>
                ))}
              </div>
              <div style={{ marginTop: 12 }}>
                <CloneRow
                  done={!!clonedVoiceId}
                  onPick={handleCloneVoice}
                />
                {clonedVoiceId && (
                  <span style={{ marginLeft: 0, marginTop: 6, display: "inline-block", color: C.ok, fontSize: 12 }}>
                    ✓ 已克隆音色(将优先使用)
                  </span>
                )}
              </div>

              <div style={{ height: 20 }} />
              <Label>背景垫乐(空镜段落使用)</Label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {BGM_OPTIONS.map((b) => (
                  <Pill key={b.id || "none"} active={bgm === b.id} onClick={() => setBgm(b.id)}>
                    {b.label}
                  </Pill>
                ))}
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 6, color: C.faint, fontSize: 12, marginTop: 16 }}>
                画面比例 16:9(固定)
              </div>

              <NavRow
                left={{ label: "← 上一步", onClick: () => goStep(1) }}
                right={{ label: "下一步:生成脚本 →", onClick: handleStoryboard, disabled: !canGenerate }}
              />
              {scriptStatus && (
                <div style={{ color: C.faint, fontSize: 12, marginTop: 10, textAlign: "right" }}>{scriptStatus}</div>
              )}
            </div>
          )}

          {/* ─────────── STEP 3 · 脚本 ─────────── */}
          {step === 3 && (
            <div>
              <SectionTitle n={3} title="脚本(可编辑)" />
              <p style={{ color: C.sub, fontSize: 12, lineHeight: 1.6, marginBottom: 14 }}>
                主播口播镜可改台词;空镜可选用哪张照片作首帧。改完即可生成。
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {shots.map((s) => {
                  const isHost = s.kind === "host";
                  return (
                    <div
                      key={s.index}
                      style={{
                        background: C.card,
                        border: `1px solid ${isHost ? C.primary : C.border}`,
                        borderRadius: 12,
                        padding: 14,
                      }}
                    >
                      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: isHost ? "var(--et-accent-soft)" : C.bg,
                            color: isHost ? "var(--et-accent)" : C.sub,
                            border: `1px solid ${isHost ? C.primary : C.border}`,
                          }}
                        >
                          {isHost ? "主播口播" : "空间空镜"}
                        </span>
                        <span style={{ color: C.faint, fontSize: 12 }}>镜 {s.index + 1}</span>
                        {s.durationS != null && (
                          <span style={{ color: C.faint, fontSize: 12 }}>· {s.durationS}s</span>
                        )}
                      </div>

                      {isHost ? (
                        <textarea
                          value={dialogueEdits[s.index] ?? s.dialogue ?? ""}
                          onChange={(e) => setDialogueEdits((prev) => ({ ...prev, [s.index]: e.target.value }))}
                          placeholder="主播口播台词…"
                          style={taStyle(70)}
                        />
                      ) : (
                        <div>
                          {(s.anchorHint || s.camera) && (
                            <div style={{ color: C.sub, fontSize: 12, marginBottom: 8, lineHeight: 1.5 }}>
                              {s.anchorHint && <span>空间:{s.anchorHint}　</span>}
                              {s.camera && <span>运镜:{s.camera}</span>}
                            </div>
                          )}
                          <span style={{ color: C.faint, fontSize: 12, marginRight: 8 }}>首帧照片</span>
                          <select
                            value={assignments[s.index] ?? ""}
                            onChange={(e) => setAssignments((prev) => ({ ...prev, [s.index]: e.target.value }))}
                            style={{
                              padding: "7px 10px",
                              background: C.bg,
                              border: `1px solid ${C.border}`,
                              borderRadius: 8,
                              color: C.text,
                              fontSize: 13,
                              fontFamily: FONT,
                              cursor: "pointer",
                              maxWidth: "100%",
                            }}
                          >
                            {photos.map((p, i) => (
                              <option key={p.url} value={p.url} style={{ background: C.card }}>
                                照片 {i + 1}{labels[p.url] ? ` · ${labels[p.url]}` : ""}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <NavRow
                left={{ label: "← 上一步", onClick: () => goStep(2) }}
                right={{ label: "生成视频 →", onClick: handleGenerate, disabled: !canGenerate || !shots.length }}
              />
            </div>
          )}

          {/* ─────────── STEP 4 · 出片 ─────────── */}
          {step === 4 && (
            <div>
              <SectionTitle n={4} title={videoUrl ? "完成 🎉" : "生成中…"} center={!!videoUrl} />

              {insufficient && (
                <div
                  style={{
                    margin: "0 0 16px",
                    padding: "14px 16px",
                    background: "rgba(255,84,112,0.1)",
                    border: `1px solid ${C.danger}`,
                    borderRadius: 10,
                    color: "#ffb3c0",
                    fontSize: 13,
                    lineHeight: 1.6,
                  }}
                >
                  算力不足,无法生成。
                  {insufficient.needed != null && <> 本次约需 {insufficient.needed} 算力</>}
                  {insufficient.balance != null && <>,当前余额 {insufficient.balance}。</>}
                  <div style={{ marginTop: 10 }}>
                    <GhostBtn onClick={() => goStep(3)}>返回脚本</GhostBtn>
                  </div>
                </div>
              )}

              {!videoUrl && !insufficient && (
                <div>
                  <p style={{ color: C.faint, fontSize: 12, marginBottom: 14 }}>
                    主播口播镜与空间空镜并行生成中,完成后自动拼接成片。失败会自动退还算力,请勿关闭页面。
                  </p>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {shots.map((s) => {
                      const cs = clipState[s.index];
                      const status = cs?.status;
                      const color = status === "done" ? C.ok : status === "failed" ? C.danger : C.sub;
                      const txt = status === "done" ? "✓ 完成" : status === "failed" ? "✕ 失败" : status === "submitted" ? "生成中…" : "等待中";
                      return (
                        <div
                          key={s.index}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            padding: "10px 14px",
                            background: C.card,
                            border: `1px solid ${C.border}`,
                            borderRadius: 10,
                            fontSize: 13,
                          }}
                        >
                          <span style={{ color: C.sub }}>
                            镜 {s.index + 1} · {s.kind === "host" ? "主播口播" : "空间空镜"}
                          </span>
                          <span style={{ color }}>{cs?.message || txt}</span>
                        </div>
                      );
                    })}
                  </div>
                  {stitching && (
                    <p style={{ color: C.primary, fontSize: 13, marginTop: 14, textAlign: "center" }}>
                      正在拼接成片…
                    </p>
                  )}
                  {genTotal > 0 && (
                    <p style={{ color: C.faint, fontSize: 12, marginTop: 12, textAlign: "center" }}>
                      共 {genTotal} 个镜头片段
                    </p>
                  )}
                </div>
              )}

              {videoUrl && (
                <div style={{ textAlign: "center", marginTop: 12 }}>
                  <video
                    src={videoUrl}
                    controls
                    style={{
                      width: "100%",
                      maxWidth: 720,
                      aspectRatio: "16 / 9",
                      borderRadius: 12,
                      border: `1px solid ${C.border}`,
                      background: "#000",
                    }}
                  />
                  <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 16, flexWrap: "wrap" }}>
                    <PrimaryBtn
                      onClick={() => {
                        if (downloadingVideo) return;
                        setDownloadingVideo(true);
                        setError("");
                        void downloadGeneratedVideo({ url: videoUrl, filename: `aivo-hotel-promo-${Date.now()}.mp4` })
                          .catch((downloadError) => setError(downloadError instanceof Error ? downloadError.message : "下载失败，请稍后重试"))
                          .finally(() => setDownloadingVideo(false));
                      }}
                      disabled={downloadingVideo}
                    >
                      {downloadingVideo ? "下载中..." : "下载视频"}
                    </PrimaryBtn>
                    <GhostBtn onClick={resetAll}>重新生成</GhostBtn>
                  </div>
                </div>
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
  step,
  maxStep,
  onJump,
  isMobile,
}: {
  step: number;
  maxStep: number;
  onJump: (n: number) => void;
  isMobile: boolean;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", marginTop: 18, gap: isMobile ? 2 : 6 }}>
      {STEPS.map((s, i) => {
        const active = s.n === step;
        const reached = s.n <= maxStep;
        return (
          <div key={s.n} style={{ display: "flex", alignItems: "center", flex: i < STEPS.length - 1 ? 1 : "0 0 auto" }}>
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
            {i < STEPS.length - 1 && (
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

function Pill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: "8px 16px",
        borderRadius: 999,
        border: `1px solid ${active ? C.primary : C.border}`,
        background: active ? "var(--et-accent-soft)" : C.card,
        color: active ? "var(--et-accent)" : C.sub,
        fontSize: 13,
        cursor: "pointer",
        fontFamily: FONT,
      }}
    >
      {children}
    </button>
  );
}

function UploadRow({
  accept,
  label,
  done,
  onPick,
  multiple,
}: {
  accept: string;
  label: string;
  done: boolean;
  onPick: (fl: FileList | null) => void;
  multiple?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div>
      <input
        ref={ref}
        type="file"
        accept={accept}
        multiple={multiple}
        style={{ display: "none" }}
        onChange={(e) => { onPick(e.target.files); if (ref.current) ref.current.value = ""; }}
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

function CloneRow({ done, onPick }: { done: boolean; onPick: (fl: FileList | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div>
      <input
        ref={ref}
        type="file"
        accept="audio/*"
        style={{ display: "none" }}
        onChange={(e) => { onPick(e.target.files); if (ref.current) ref.current.value = ""; }}
      />
      <GhostBtn onClick={() => ref.current?.click()}>
        {done ? "重新克隆音色" : "（可选）克隆我的音色"}
      </GhostBtn>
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
        background: disabled ? "var(--et-accent-soft)" : C.primary,
        border: "none",
        borderRadius: 10,
        color: "var(--et-text)",
        fontSize: 14,
        fontWeight: 700,
        cursor: disabled ? "not-allowed" : "pointer",
        fontFamily: FONT,
        opacity: disabled ? 0.6 : 1,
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
        border: `1px solid ${C.border}`,
        borderRadius: 10,
        color: disabled ? C.faint : C.text,
        fontSize: 13,
        cursor: disabled ? "not-allowed" : "pointer",
        fontFamily: FONT,
        opacity: disabled ? 0.6 : 1,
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
          animation: "hp-spin 0.8s linear infinite",
        }}
      />
      <p style={{ color: C.sub, fontSize: 13, marginTop: 14 }}>{msg || "处理中…"}</p>
      <style>{`@keyframes hp-spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}
