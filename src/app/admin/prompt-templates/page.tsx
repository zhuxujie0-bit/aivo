"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Card, PageTitle, Button, Badge, Toast,
  TableSkeleton, EmptyState, ErrorState,
  MUTED, PURPLE, PURPLE_LITE, BG, BORDER, FONT,
} from "@/components/Admin/ui";

interface Template {
  id: string;
  platform?: string;
  deliverable?: string;
  mode?: string; // image | video
  zh: string;
  en: string;
  label?: string;
}

// 宽松解析：后端字段缺失时降级，保证不崩。
function normalize(raw: unknown): Template[] {
  const arr = Array.isArray((raw as { templates?: unknown })?.templates)
    ? (raw as { templates: unknown[] }).templates
    : Array.isArray(raw)
    ? (raw as unknown[])
    : [];
  return arr.map((t, i) => {
    const o = (t ?? {}) as Record<string, unknown>;
    return {
      id: String(o.id ?? `tpl_${i}`),
      platform: o.platform != null ? String(o.platform) : undefined,
      deliverable: o.deliverable != null ? String(o.deliverable) : undefined,
      mode: o.mode != null ? String(o.mode) : undefined,
      zh: typeof o.zh === "string" ? o.zh : "",
      en: typeof o.en === "string" ? o.en : "",
      label: o.label != null ? String(o.label) : undefined,
    };
  });
}

const modeLabel = (m?: string) => (m === "video" ? "视频" : m === "image" ? "图片" : m || "通用");
const tplTitle = (t: Template) => t.label || [t.platform, t.deliverable].filter(Boolean).join(" · ") || t.id;

export default function PromptTemplatesPage() {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [notReady, setNotReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { zh: string; en: string }>>({});
  const [toast, setToast] = useState<{ msg: string; kind: "ok" | "bad" }>({ msg: "", kind: "ok" });

  const showToast = (msg: string, kind: "ok" | "bad" = "ok") => {
    setToast({ msg, kind });
    setTimeout(() => setToast({ msg: "", kind }), 2200);
  };

  const load = useCallback(() => {
    setLoading(true);
    setError(false);
    setNotReady(false);
    fetch("/api/admin/prompt-templates")
      .then((r) => {
        if (r.status === 404 || r.status === 501) { setNotReady(true); return null; }
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then((d) => {
        if (!d) { setTemplates([]); return; }
        const list = normalize(d);
        setTemplates(list);
        setDrafts({});
        setActiveId((prev) => (prev && list.some((t) => t.id === prev) ? prev : list[0]?.id ?? null));
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const merged = useMemo(
    () => templates.map((t) => ({ ...t, ...drafts[t.id] })),
    [templates, drafts]
  );

  // 左栏分组：平台 → 交付物 → 图/视频
  const groups = useMemo(() => {
    const byPlatform = new Map<string, Template[]>();
    for (const t of merged) {
      const k = t.platform || "通用";
      if (!byPlatform.has(k)) byPlatform.set(k, []);
      byPlatform.get(k)!.push(t);
    }
    return Array.from(byPlatform.entries());
  }, [merged]);

  const active = merged.find((t) => t.id === activeId) || null;
  const isDirty = (id: string) => drafts[id] !== undefined;
  const dirtyIds = Object.keys(drafts);

  const setField = (id: string, field: "zh" | "en", value: string) => {
    const base = templates.find((t) => t.id === id);
    if (!base) return;
    setDrafts((s) => {
      const cur = s[id] ?? { zh: base.zh, en: base.en };
      return { ...s, [id]: { ...cur, [field]: value } };
    });
  };

  // PUT 全量；后端宽松，失败仅 Toast。
  const persist = useCallback(async (next: Template[], okMsg: string, savedIds: string[]) => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/prompt-templates", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templates: next }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || (res.status === 404 ? "后端未就绪，无法保存" : "保存失败"), "bad");
        return;
      }
      showToast(okMsg);
      // 用服务端回写（若有）更新基线，并清掉已保存项的草稿。
      const returned = (d && (Array.isArray(d.templates) || Array.isArray(d))) ? normalize(d) : next;
      setTemplates(returned);
      setDrafts((s) => {
        const c = { ...s };
        for (const id of savedIds) delete c[id];
        return c;
      });
    } catch {
      showToast("网络错误，保存失败", "bad");
    } finally {
      setBusy(false);
    }
  }, []);

  const saveOne = (id: string) => {
    if (!isDirty(id)) return;
    persist(merged.map((t) => ({ ...t })), "已保存", [id]);
  };

  const saveAll = () => {
    if (dirtyIds.length === 0) { showToast("没有改动", "bad"); return; }
    persist(merged.map((t) => ({ ...t })), `已保存 ${dirtyIds.length} 项`, dirtyIds);
  };

  return (
    <>
      <PageTitle
        title="兜底提示词管理"
        subtitle="按平台 / 交付物 / 图文·视频维护各场景的中英文兜底提示词。AI 优化失败或留空时即用此处模板。"
        right={
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {dirtyIds.length > 0 && <Badge kind="warn">{dirtyIds.length} 项未保存</Badge>}
            <Button onClick={saveAll} disabled={busy || dirtyIds.length === 0}>全部保存</Button>
          </div>
        }
      />

      {loading ? (
        <Card><TableSkeleton rows={6} cols={2} /></Card>
      ) : error ? (
        <Card><ErrorState onRetry={load} /></Card>
      ) : notReady ? (
        <Card>
          <EmptyState
            icon="⏳"
            title="后端未就绪"
            hint="兜底提示词接口尚未上线（feat/admin-backend-v2 合并后生效）。界面已就位，合并后即可读写。"
          />
        </Card>
      ) : merged.length === 0 ? (
        <Card><EmptyState title="暂无兜底提示词" hint="后端返回为空，合并后将载入各平台模板" /></Card>
      ) : (
        <div style={{ display: "flex", gap: 18, alignItems: "flex-start", flexWrap: "wrap" }}>
          {/* 左栏分组 */}
          <Card style={{ width: 260, flexShrink: 0, padding: 12, maxHeight: 620, overflowY: "auto" }}>
            {groups.map(([platform, items]) => (
              <div key={platform} style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: 0.4, padding: "0 8px 8px" }}>
                  {platform}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {items.map((t) => {
                    const on = t.id === activeId;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setActiveId(t.id)}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          padding: "9px 10px",
                          borderRadius: 9,
                          fontSize: 13,
                          fontWeight: 600,
                          textAlign: "left",
                          color: on ? "#fff" : "rgba(255,255,255,0.7)",
                          background: on ? "rgba(107,78,255,0.16)" : "transparent",
                          border: on ? "1px solid rgba(107,78,255,0.3)" : "1px solid transparent",
                          cursor: "pointer",
                          fontFamily: FONT,
                        }}
                      >
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {t.deliverable || t.label || t.id}
                        </span>
                        <span style={{ display: "inline-flex", gap: 5, alignItems: "center", flexShrink: 0 }}>
                          {isDirty(t.id) && <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#ffb020" }} />}
                          <span style={{ fontSize: 10, color: on ? PURPLE_LITE : MUTED, opacity: 0.85 }}>{modeLabel(t.mode)}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </Card>

          {/* 右栏编辑 */}
          <Card style={{ flex: 1, minWidth: 320 }}>
            {active ? (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
                  <div>
                    <h3 style={{ fontSize: 16, fontWeight: 700, color: "#fff", margin: 0 }}>{tplTitle(active)}</h3>
                    <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                      {active.platform && <Badge kind="muted">{active.platform}</Badge>}
                      {active.deliverable && <Badge kind="muted">{active.deliverable}</Badge>}
                      <Badge kind="ok">{modeLabel(active.mode)}</Badge>
                    </div>
                  </div>
                  <Button onClick={() => saveOne(active.id)} disabled={busy || !isDirty(active.id)}>保存</Button>
                </div>

                <FieldLabel>中文提示词（zh）</FieldLabel>
                <PromptArea
                  value={active.zh}
                  onChange={(v) => setField(active.id, "zh", v)}
                  placeholder="输入中文兜底提示词…"
                />

                <div style={{ height: 16 }} />

                <FieldLabel>英文提示词（en）</FieldLabel>
                <PromptArea
                  value={active.en}
                  onChange={(v) => setField(active.id, "en", v)}
                  placeholder="Enter English fallback prompt…"
                />

                <p style={{ fontSize: 11, color: MUTED, margin: "14px 0 0" }}>
                  中文用于国内电商场景，英文用于跨境（international）场景。留空则该语言回退到全局默认模板。
                </p>
              </>
            ) : (
              <EmptyState title="请选择左侧模板" hint="从左栏选择一个场景以编辑其中英文提示词" />
            )}
          </Card>
        </div>
      )}

      <Toast msg={toast.msg} kind={toast.kind} />
    </>
  );
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <div style={{ fontSize: 12, fontWeight: 600, color: PURPLE_LITE, marginBottom: 8 }}>{children}</div>;
}

function PromptArea({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      spellCheck={false}
      style={{
        width: "100%",
        minHeight: 150,
        resize: "vertical",
        padding: "12px 14px",
        borderRadius: 12,
        background: BG,
        border: BORDER,
        color: "#fff",
        fontSize: 13,
        lineHeight: 1.7,
        fontFamily: FONT,
        outline: "none",
        boxSizing: "border-box",
      }}
      onFocus={(e) => { e.currentTarget.style.border = `1px solid ${PURPLE}`; }}
      onBlur={(e) => { e.currentTarget.style.border = BORDER; }}
    />
  );
}
