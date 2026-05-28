"use client";

import { useState, useRef, useCallback } from "react";
import Link from "next/link";

const CARD = { background: "#111118", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 12 };
const FONT = { fontFamily: "'Noto Sans SC', sans-serif" };

const SCENE_PRESETS = [
  "白色简约摄影棚，柔和打光",
  "现代木质桌面，自然光",
  "户外绿植花园，阳光明媚",
  "海边沙滩，蓝天白云",
  "城市街景夜晚，霓虹灯效果",
  "极简黑色背景，专业产品摄影",
];

export default function ScenePage() {
  const [preview, setPreview] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback(async (file: File) => {
    setError(null);
    setResult(null);
    setPreview(URL.createObjectURL(file));
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (data.url) setImageUrl(data.url);
      else setError("上传失败");
    } catch { setError("上传失败"); }
    setUploading(false);
  }, []);

  const openFilePicker = useCallback(async () => {
    if (typeof window !== "undefined" && "showOpenFilePicker" in window) {
      try {
        const [handle] = await (window as Window & { showOpenFilePicker: (o: unknown) => Promise<FileSystemFileHandle[]> }).showOpenFilePicker({
          types: [{ description: "Images", accept: { "image/*": [".jpg", ".jpeg", ".png", ".webp", ".heic"] } }],
          multiple: false,
        });
        handleFile(await handle.getFile());
        return;
      } catch (err) { if ((err as Error).name === "AbortError") return; }
    }
    fileInputRef.current?.click();
  }, [handleFile]);

  const handleGenerate = async () => {
    if (!imageUrl || !prompt.trim() || loading) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/ai-tool/scene", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl, prompt: prompt.trim() }),
      });
      const data = await res.json();
      if (data.url) setResult(data.url);
      else setError(data.error || "生成失败");
    } catch (e) { setError(String(e)); }
    setLoading(false);
  };

  const handleDownload = async () => {
    if (!result) return;
    const res = await fetch("/api/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageUrl: result, format: "jpg", quality: 95 }),
    });
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "scene-replaced.jpg";
    a.click();
  };

  return (
    <div style={{ minHeight: "100vh", background: "#0d0d1a", ...FONT }}>
      <div style={{ borderBottom: "1px solid rgba(255,255,255,0.06)", padding: "14px 24px", display: "flex", alignItems: "center", gap: 16 }}>
        <Link href="/agent/aiTool" style={{ display: "flex", alignItems: "center", gap: 6, color: "rgba(255,255,255,0.45)", textDecoration: "none", fontSize: 13 }}>
          <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M19 12H5M12 5l-7 7 7 7" /></svg>
          全部工具
        </Link>
        <span style={{ color: "rgba(255,255,255,0.15)" }}>·</span>
        <span style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>场景替换</span>
        <span style={{ fontSize: 12, color: "rgba(255,255,255,0.35)", marginLeft: 4 }}>AI 智能替换产品背景场景</span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "340px 1fr", gap: 24, padding: 24, height: "calc(100vh - 57px)" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16, overflowY: "auto" }}>
          <div
            onClick={openFilePicker}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) handleFile(f); }}
            style={{ ...CARD, minHeight: 200, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", cursor: "pointer", overflow: "hidden" }}
          >
            {preview ? (
              <img src={preview} alt="upload preview" style={{ width: "100%", height: 200, objectFit: "contain", display: "block" }} />
            ) : (
              <>
                <div style={{ width: 48, height: 48, borderRadius: "50%", background: "rgba(107,78,255,0.12)", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 12 }}>
                  <svg width="22" height="22" fill="none" stroke="#6B4EFF" strokeWidth="2" viewBox="0 0 24 24">
                    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12" />
                  </svg>
                </div>
                <p style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", marginBottom: 4 }}>上传产品图片</p>
                <p style={{ fontSize: 11, color: "rgba(255,255,255,0.25)" }}>AI 会保留商品，替换背景</p>
              </>
            )}
          </div>

          {preview && (
            <button onClick={openFilePicker} style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 8, color: "rgba(255,255,255,0.5)", fontSize: 12, padding: "8px 0", cursor: "pointer" }}>
              重新上传
            </button>
          )}

          <div style={{ ...CARD, padding: 14 }}>
            <p style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", marginBottom: 10 }}>场景描述</p>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="描述你想要的背景场景，例如：白色摄影棚，柔和自然光"
              rows={3}
              style={{ width: "100%", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, color: "#fff", fontSize: 13, padding: "8px 10px", resize: "none", outline: "none", boxSizing: "border-box", ...FONT }}
            />
            <p style={{ fontSize: 11, color: "rgba(255,255,255,0.25)", marginTop: 6 }}>支持中文或英文描述</p>
          </div>

          <div style={{ ...CARD, padding: 14 }}>
            <p style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", marginBottom: 10 }}>快速选择场景</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {SCENE_PRESETS.map((p) => (
                <button
                  key={p}
                  onClick={() => setPrompt(p)}
                  style={{ padding: "5px 10px", background: prompt === p ? "rgba(107,78,255,0.2)" : "rgba(255,255,255,0.05)", border: `1px solid ${prompt === p ? "rgba(107,78,255,0.5)" : "rgba(255,255,255,0.08)"}`, borderRadius: 6, color: prompt === p ? "#c4b5ff" : "rgba(255,255,255,0.5)", fontSize: 11, cursor: "pointer", ...FONT }}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          {uploading && <div style={{ fontSize: 12, color: "rgba(107,78,255,0.8)", textAlign: "center" }}>上传中...</div>}
          {error && <div style={{ fontSize: 12, color: "#ef4444", background: "rgba(239,68,68,0.1)", borderRadius: 8, padding: "8px 12px" }}>{error}</div>}

          <button
            onClick={handleGenerate}
            disabled={!imageUrl || !prompt.trim() || loading || uploading}
            style={{ padding: "12px 0", background: (!imageUrl || !prompt.trim() || loading || uploading) ? "rgba(107,78,255,0.2)" : "#6B4EFF", border: "none", borderRadius: 10, color: (!imageUrl || !prompt.trim() || loading || uploading) ? "rgba(255,255,255,0.35)" : "#fff", fontSize: 14, fontWeight: 700, cursor: (!imageUrl || !prompt.trim() || loading || uploading) ? "not-allowed" : "pointer", ...FONT }}
          >
            {loading ? "替换中..." : "开始替换场景"}
          </button>
        </div>

        <div style={{ ...CARD, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", position: "relative", overflow: "hidden" }}>
          {loading ? (
            <div style={{ textAlign: "center" }}>
              <div style={{ width: 48, height: 48, border: "3px solid rgba(107,78,255,0.2)", borderTopColor: "#6B4EFF", borderRadius: "50%", animation: "spin 1s linear infinite", margin: "0 auto 16px" }} />
              <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 13 }}>AI 正在生成新场景...</p>
              <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
            </div>
          ) : result ? (
            <>
              <img src={result} alt="scene result" style={{ maxWidth: "100%", maxHeight: "calc(100% - 60px)", objectFit: "contain", display: "block" }} />
              <div style={{ height: 60, display: "flex", alignItems: "center", justifyContent: "center", gap: 12, borderTop: "1px solid rgba(255,255,255,0.06)", width: "100%" }}>
                <button
                  onClick={() => setResult(null)}
                  style={{ padding: "8px 16px", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, color: "rgba(255,255,255,0.6)", fontSize: 13, cursor: "pointer", ...FONT }}
                >
                  重新生成
                </button>
                <button
                  onClick={handleDownload}
                  style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 20px", background: "#6B4EFF", border: "none", borderRadius: 8, color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer", ...FONT }}
                >
                  <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" /></svg>
                  下载图片
                </button>
              </div>
            </>
          ) : (
            <div style={{ textAlign: "center" }}>
              <div style={{ width: 80, height: 80, borderRadius: "50%", background: "rgba(107,78,255,0.08)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
                <svg width="36" height="36" fill="none" stroke="rgba(107,78,255,0.5)" strokeWidth="1.5" viewBox="0 0 24 24">
                  <rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><polyline points="21 15 16 10 5 21" />
                </svg>
              </div>
              <p style={{ fontSize: 14, color: "rgba(255,255,255,0.4)", marginBottom: 6 }}>上传图片并描述目标场景</p>
              <p style={{ fontSize: 12, color: "rgba(255,255,255,0.2)" }}>保留商品主体，智能替换背景</p>
            </div>
          )}
        </div>
      </div>

      <input ref={fileInputRef} type="file" accept="image/*,.heic,.heif" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} style={{ position: "fixed", top: -200, left: -200, width: 1, height: 1, opacity: 0 }} />
    </div>
  );
}
