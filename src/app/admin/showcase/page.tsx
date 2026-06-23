"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Card, PageTitle, Button, Toast, TableSkeleton, ErrorState,
  MUTED, PURPLE_LITE, BORDER, BG, FONT,
} from "@/components/Admin/ui";
import { Field, FieldGrid, Section, ArrayEditor } from "@/components/Admin/SiteEditorFields";
import { DEFAULT_SHOWCASE, type ShowcaseCard } from "@/lib/showcase-content";

// 后台「展示画廊」编辑器。读 /api/admin/showcase → 编辑整组卡片 → PUT 保存。
// 改造的是「创意」页 (/agent/create) 的瀑布流画廊；外观沿用 App 后台品牌锁。
// 复用 SiteEditorFields 的 ArrayEditor（自带 增/删/上下移）+ Field 等原语。

export default function ShowcasePage() {
  const [cards, setCards] = useState<ShowcaseCard[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [toast, setToast] = useState<{ msg: string; kind: "ok" | "bad" }>({ msg: "", kind: "ok" });

  const showToast = (msg: string, kind: "ok" | "bad" = "ok") => {
    setToast({ msg, kind });
    setTimeout(() => setToast({ msg: "", kind }), 2400);
  };

  const load = useCallback(() => {
    setLoading(true);
    setError(false);
    fetch("/api/admin/showcase")
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((d) => { setCards(Array.isArray(d.cards) ? d.cards : DEFAULT_SHOWCASE); setDirty(false); })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const update = (next: ShowcaseCard[]) => {
    setCards(next);
    setDirty(true);
  };

  const save = async () => {
    if (!cards) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/showcase", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cards }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { showToast(d.error || "保存失败", "bad"); return; }
      // 服务端裁剪后回传（可能丢弃了 src 非法的卡片）—— 以服务端结果为准。
      setCards(Array.isArray(d.cards) ? d.cards : cards);
      setDirty(false);
      showToast("已保存，创意页即时生效");
    } catch {
      showToast("保存失败（网络错误）", "bad");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <>
        <PageTitle title="展示画廊" subtitle="编辑「创意」页瀑布流画廊的卡片 —— 改完点保存即时生效。" />
        <Card><TableSkeleton rows={6} cols={2} /></Card>
      </>
    );
  }
  if (error || !cards) {
    return (
      <>
        <PageTitle title="展示画廊" />
        <Card><ErrorState onRetry={load} /></Card>
      </>
    );
  }

  const videoCount = cards.filter((c) => c.video).length;
  const imageCount = cards.length - videoCount;

  return (
    <>
      <PageTitle
        title="展示画廊"
        subtitle="编辑「创意」页 (/agent/create) 的瀑布流画廊卡片：图片、文案、宽高比、视频标记，以及增删与排序。改完点「保存」，创意页下次访问即更新。"
        right={
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <a
              href="/agent/create"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                fontSize: 13, fontWeight: 600, color: PURPLE_LITE, textDecoration: "none",
                padding: "10px 16px", borderRadius: 10, border: BORDER,
              }}
            >
              预览创意页 ↗
            </a>
            <Button onClick={save} disabled={saving || !dirty}>
              {saving ? "保存中…" : dirty ? "保存修改" : "已保存"}
            </Button>
          </div>
        }
      />

      <Section
        title="画廊卡片"
        desc={`共 ${cards.length} 张（图片 ${imageCount} · 视频 ${videoCount}）。「视频」标记的卡片会出现在创意页「视频」筛选并显示播放角标。宽高比 (ratio) = 宽/高，驱动瀑布流列高，常用 0.6–1.8。`}
      >
        <ArrayEditor<ShowcaseCard>
          items={cards}
          onChange={update}
          makeNew={() => ({ src: "", ratio: 1.0, caption: "", video: false })}
          addLabel="新增卡片"
          itemLabel={(i) => `卡片 ${i + 1}`}
          renderItem={(it, _i, patch) => (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <ImageField
                value={it.src}
                onChange={(src) => patch({ src })}
                onError={(m) => showToast(m, "bad")}
              />
              {it.src && (
                <Thumb src={it.src} ratio={it.ratio} />
              )}
              <Field
                label="文案 (caption，可留空)"
                value={it.caption ?? ""}
                onChange={(v) => patch({ caption: v })}
                placeholder="如：极简美学，沉浸生活。"
              />
              <FieldGrid cols={2}>
                <RatioField value={it.ratio} onChange={(v) => patch({ ratio: v })} />
                <VideoToggle value={!!it.video} onChange={(v) => patch({ video: v })} />
              </FieldGrid>
              <Field
                label="视频地址 videoSrc（可留空；http/https 或 /public 本地资源）"
                value={it.videoSrc ?? ""}
                onChange={(v) => patch({ videoSrc: v })}
                placeholder="如：/videos/gallery-1.mp4 —— 鼠标悬停时静音播放，上方图片作为封面"
              />
            </div>
          )}
        />
      </Section>

      {/* 底部保存栏（长表单 sticky） */}
      <div
        style={{
          position: "sticky", bottom: 0, marginTop: 8,
          padding: "14px 0", background: `linear-gradient(transparent, ${BG} 40%)`,
          display: "flex", justifyContent: "flex-end", gap: 12,
        }}
      >
        <Button variant="ghost" onClick={load} disabled={saving}>放弃修改</Button>
        <Button onClick={save} disabled={saving || !dirty}>
          {saving ? "保存中…" : dirty ? "保存修改" : "已保存"}
        </Button>
      </div>

      <Toast msg={toast.msg} kind={toast.kind} />
    </>
  );
}

// ── 每卡的图片字段：URL 输入 + 上传（经 /api/upload，同 site-content logo 流程）──
function ImageField({
  value,
  onChange,
  onError,
}: {
  value: string;
  onChange: (src: string) => void;
  onError: (msg: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);

  const onUpload = async (file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.url) { onError(d.error || "上传失败"); return; }
      onChange(d.url);
    } catch {
      onError("上传失败");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <Field
        label="图片地址 (http/https 或 /public 本地资源)"
        value={value}
        onChange={onChange}
        placeholder="https://… 或 /enterprise/xxx.jpg"
      />
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          style={{ display: "none" }}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) onUpload(f); }}
        />
        <Button small variant="ghost" onClick={() => fileRef.current?.click()} disabled={uploading}>
          {uploading ? "上传中…" : "⬆ 上传图片"}
        </Button>
        <span style={{ fontSize: 11, color: MUTED, opacity: 0.7 }}>
          上传后自动填入图片地址（经 /api/upload 处理并存于 CDN）。
        </span>
      </div>
    </div>
  );
}

// 缩略预览：按 ratio 渲染，和创意页瀑布流一致的裁切观感。
function Thumb({ src, ratio }: { src: string; ratio: number }) {
  const r = Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
  return (
    <div
      style={{
        width: 132, borderRadius: 10, overflow: "hidden",
        border: BORDER, background: "var(--et-surface-3)",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        style={{ display: "block", width: "100%", aspectRatio: String(r), objectFit: "cover" }}
      />
    </div>
  );
}

// ratio 数字输入（带钳制；空/非法回退 1.0）。
function RatioField({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={{ fontSize: 12, color: MUTED, fontWeight: 600 }}>宽高比 ratio（宽/高，0.3–3）</span>
      <input
        type="number"
        step={0.05}
        min={0.3}
        max={3}
        value={value}
        onChange={(e) => {
          const n = Number(e.target.value);
          onChange(Number.isFinite(n) && n > 0 ? n : 1.0);
        }}
        style={{
          padding: "9px 12px", borderRadius: 9, background: "var(--et-surface-3)", border: BORDER,
          color: "var(--et-text)", fontSize: 13, fontFamily: FONT, outline: "none",
        }}
      />
    </label>
  );
}

// video 开关（复用 Button 做 toggle，保持品牌锁外观）。
function VideoToggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={{ fontSize: 12, color: MUTED, fontWeight: 600 }}>视频标记</span>
      <div>
        <Button
          small
          variant={value ? "primary" : "ghost"}
          onClick={() => onChange(!value)}
        >
          {value ? "✓ 视频（显示播放角标）" : "标为视频"}
        </Button>
      </div>
    </label>
  );
}
