"use client";

import { useState, useRef, useCallback } from "react";
import Link from "next/link";

const CARD = { background: "#111118", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 12 };
const FONT = { fontFamily: "'Noto Sans SC', sans-serif" };

const COLOR_PRESETS = [
  { label: "珠光白", prompt: "pearl white with subtle shimmer" },
  { label: "哑光黑", prompt: "matte black" },
  { label: "玫瑰金", prompt: "rose gold metallic" },
  { label: "深海蓝", prompt: "deep ocean blue" },
  { label: "森林绿", prompt: "forest green" },
  { label: "香槟金", prompt: "champagne gold" },
  { label: "丁香紫", prompt: "soft lilac purple" },
  { label: "珊瑚红", prompt: "coral red" },
];

export default function RecolorPage() {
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
      const res = await fetch("/api/ai-tool/recolor", {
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
    a.download = "recolored.jpg";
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
        <span style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>商品换色</span>
        <span style={{ fontSize: 12, color: "rgba(255,255,255,0.35)", marginLeft: 4 }}>智能改变产品颜色，保持材质光泽</span>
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
                <p style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", marginBottom: 4 }}>上传商品图片</p>
                <p style={{ fontSize: 11, color: "rgba(255,255,255,0.25)" }}>AI 会保留形状和材质，只改变颜色</p>
              </>
            )}
          </div>

          {preview && (
            <button onClick={openFilePicker} style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 8, color: "rgba(255,255,255,0.5)", fontSize: 12, padding: "8px 0", cursor: "pointer" }}>
              重新上传
            </button>
          )}

          <div style={{ ...CARD, padding: 14 }}>
            <p style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", marginBottom: 10 }}>目标颜色描述</p>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="例如：将产品改为深红色哑光质感 / change to deep matte red"
              rows={3}
              style={{ width: "100%", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, color: "#fff", fontSize: 13, padding: "8px 10px", resize: "none", outline: "none", boxSizing: "border-box", ...FONT }}
            />
          </div>

          <div style={{ ...CARD, padding: 14 }}>
            <p style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", marginBottom: 10 }}>热门颜色</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {COLOR_PRESETS.map((c) => (
                <button
                  key={c.label}
                  onClick={() => setPrompt(c.prompt)}
                  style={{ padding: "5px 12px", background: prompt === c.prompt ? "rgba(107,78,255,0.2)" : "rgba(255,255,255,0.05)", border: `1px solid ${prompt === c.prompt ? "rgba(107,78,255,0.5)" : "rgba(255,255,255,0.08)"}`, borderRadius: 6, color: prompt === c.prompt ? "#c4b5ff" : "rgba(255,255,255,0.5)", fontSize: 11, cursor: "pointer", ...FONT }}
                >
                  {c.label}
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
            {loading ? "换色中..." : "开始换色"}
          </button>
        </div>

        <div style={{ ...CARD, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", position: "relative", overflow: "hidden" }}>
          {loading ? (
            <div style={{ textAlign: "center" }}>
              <div style={{ width: 48, height: 48, border: "3px solid rgba(107,78,255,0.2)", borderTopColor: "#6B4EFF", borderRadius: "50%", animation: "spin 1s linear infinite", margin: "0 auto 16px" }} />
              <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 13 }}>AI 正在改变颜色...</p>
              <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
            </div>
          ) : result ? (
            <>
              <div style={{ display: "flex", gap: 16, maxWidth: "100%", maxHeight: "calc(100% - 60px)", padding: "0 24px", alignItems: "center", justifyContent: "center" }}>
                {preview && (
                  <div style={{ textAlign: "center", flex: "0 0 auto" }}>
                    <p style={{ fontSize: 11, color: "rgba(255,255,255,0.3)", marginBottom: 6 }}>原图</p>
                    <img src={preview} alt="original" style={{ maxWidth: 200, maxHeight: 300, objectFit: "contain", borderRadius: 8, border: "1px solid rgba(255,255,255,0.06)" }} />
                  </div>
                )}
                <div style={{ textAlign: "center", flex: "0 0 auto" }}>
                  <p style={{ fontSize: 11, color: "rgba(107,78,255,0.8)", marginBottom: 6 }}>换色后</p>
                  <img src={result} alt="recolored result" style={{ maxWidth: 280, maxHeight: 320, objectFit: "contain", borderRadius: 8, border: "1px solid rgba(107,78,255,0.2)" }} />
                </div>
              </div>
              <div style={{ height: 60, display: "flex", alignItems: "center", justifyContent: "center", gap: 12, borderTop: "1px solid rgba(255,255,255,0.06)", width: "100%" }}>
                <button onClick={() => setResult(null)} style={{ padding: "8px 16px", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, color: "rgba(255,255,255,0.6)", fontSize: 13, cursor: "pointer", ...FONT }}>
                  重新生成
                </button>
                <button onClick={handleDownload} style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 20px", background: "#6B4EFF", border: "none", borderRadius: 8, color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer", ...FONT }}>
                  <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" /></svg>
                  下载图片
                </button>
              </div>
            </>
          ) : (
            <div style={{ textAlign: "center" }}>
              <div style={{ width: 80, height: 80, borderRadius: "50%", background: "rgba(107,78,255,0.08)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
                <svg width="36" height="36" fill="none" stroke="rgba(107,78,255,0.5)" strokeWidth="1.5" viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="10" /><path d="M12 2a10 10 0 010 20" fill="rgba(107,78,255,0.15)" />
                  <path d="M12 6v12M6 12h12" />
                </svg>
              </div>
              <p style={{ fontSize: 14, color: "rgba(255,255,255,0.4)", marginBottom: 6 }}>上传商品图片并选择目标颜色</p>
              <p style={{ fontSize: 12, color: "rgba(255,255,255,0.2)" }}>保留材质光泽，智能色彩替换</p>
            </div>
          )}
        </div>
      </div>

      <input ref={fileInputRef} type="file" accept="image/*,.heic,.heif" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} style={{ position: "fixed", top: -200, left: -200, width: 1, height: 1, opacity: 0 }} />
    </div>
  );
}
