"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Card, PageTitle, Button, Badge, Toast,
  TableSkeleton, EmptyState, ErrorState,
  MUTED, PURPLE_LITE, BORDER,
} from "@/components/Admin/ui";

interface HealthItem {
  id: string;
  kind: string; // llm | image | video
  ok: boolean;
  latencyMs?: number | null;
  error?: string | null;
}

const KIND_LABEL: Record<string, string> = { llm: "LLM 文本模型", image: "图片模型", video: "视频模型" };
const KIND_ORDER = ["llm", "image", "video"];

function normalize(raw: unknown): HealthItem[] {
  // Backend returns { checks: [...] }; tolerate a bare array or { models: [...] } too.
  const obj = raw as { checks?: unknown; models?: unknown };
  const arr = Array.isArray(raw)
    ? raw
    : Array.isArray(obj?.checks)
    ? obj.checks
    : Array.isArray(obj?.models)
    ? obj.models
    : [];
  return arr.map((m, i) => {
    const o = (m ?? {}) as Record<string, unknown>;
    const kindRaw = o.kind != null ? String(o.kind) : "llm";
    return {
      id: String(o.id ?? `model_${i}`),
      // backend kind "fal-image" → "image" so it maps to the 图片模型 group label.
      kind: kindRaw === "fal-image" ? "image" : kindRaw,
      ok: o.ok === true,
      latencyMs: typeof o.latencyMs === "number" ? o.latencyMs : null,
      error: o.error != null ? String(o.error) : null,
    };
  });
}

export default function ModelHealthPage() {
  const [items, setItems] = useState<HealthItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [notReady, setNotReady] = useState(false);
  const [toast, setToast] = useState<{ msg: string; kind: "ok" | "bad" }>({ msg: "", kind: "ok" });

  const showToast = (msg: string, kind: "ok" | "bad" = "ok") => {
    setToast({ msg, kind });
    setTimeout(() => setToast({ msg: "", kind }), 2200);
  };

  const load = useCallback((manual = false) => {
    setLoading(true);
    setError(false);
    setNotReady(false);
    fetch("/api/admin/model-health")
      .then((r) => {
        if (r.status === 404 || r.status === 501) { setNotReady(true); return null; }
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then((d) => {
        if (!d) { setItems([]); return; }
        setItems(normalize(d));
        if (manual) showToast("已刷新");
      })
      .catch(() => { setError(true); if (manual) showToast("刷新失败", "bad"); })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const groups = useMemo(() => {
    const map = new Map<string, HealthItem[]>();
    for (const it of items) {
      if (!map.has(it.kind)) map.set(it.kind, []);
      map.get(it.kind)!.push(it);
    }
    // 已知 kind 按固定顺序在前，其余追加在后。
    const keys = Array.from(map.keys()).sort((a, b) => {
      const ia = KIND_ORDER.indexOf(a), ib = KIND_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
    return keys.map((k) => [k, map.get(k)!] as const);
  }, [items]);

  const okCount = items.filter((i) => i.ok).length;

  return (
    <>
      <PageTitle
        title="模型健康"
        subtitle="各模型连通性实时探测：绿色为可用，红色为异常并附延迟与错误信息。"
        right={
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            {!loading && !error && !notReady && items.length > 0 && (
              <span style={{ fontSize: 12, color: MUTED }}>
                {okCount}/{items.length} 正常
              </span>
            )}
            <Button variant="ghost" onClick={() => load(true)} disabled={loading}>
              {loading ? "刷新中…" : "刷新"}
            </Button>
          </div>
        }
      />

      {loading ? (
        <Card><TableSkeleton rows={3} cols={3} /></Card>
      ) : error ? (
        <Card><ErrorState onRetry={() => load()} /></Card>
      ) : notReady ? (
        <Card>
          <EmptyState
            icon="⏳"
            title="后端未就绪"
            hint="模型健康探测接口尚未上线（feat/admin-backend-v2 合并后生效）。界面已就位，合并后即可探测。"
          />
        </Card>
      ) : items.length === 0 ? (
        <Card><EmptyState title="暂无模型" hint="后端未返回可探测的模型" /></Card>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          {groups.map(([kind, list]) => (
            <section key={kind}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
                <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--et-text)", margin: 0 }}>{KIND_LABEL[kind] || kind}</h3>
                <Badge kind="muted">{list.length}</Badge>
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
                  gap: 14,
                }}
              >
                {list.map((it) => (
                  <HealthCard key={it.id} item={it} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <Toast msg={toast.msg} kind={toast.kind} />
    </>
  );
}

function HealthCard({ item }: { item: HealthItem }) {
  const dotColor = item.ok ? "var(--et-accent)" : "#ff6b6b";
  return (
    <Card
      style={{
        padding: 16,
        borderColor: item.ok ? "var(--et-border)" : "rgba(255,77,79,0.3)",
        border: item.ok ? "1px solid var(--et-border)" : "1px solid rgba(255,77,79,0.3)",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
          <span style={{ width: 9, height: 9, borderRadius: "50%", background: dotColor, flexShrink: 0, boxShadow: `0 0 8px ${dotColor}` }} />
          <span
            style={{ fontSize: 13, fontWeight: 600, color: "var(--et-text)", fontFamily: "monospace", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
            title={item.id}
          >
            {item.id}
          </span>
        </div>
        {item.ok ? <Badge kind="ok">✓ 正常</Badge> : <Badge kind="bad">✗ 异常</Badge>}
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: BORDER, paddingTop: 10 }}>
        <span style={{ fontSize: 11, color: MUTED }}>延迟</span>
        <span style={{ fontSize: 12, fontWeight: 600, color: item.latencyMs != null ? PURPLE_LITE : MUTED }}>
          {item.latencyMs != null ? `${item.latencyMs} ms` : "—"}
        </span>
      </div>

      {!item.ok && item.error && (
        <div
          style={{
            fontSize: 11,
            color: "#ff8a8a",
            background: "rgba(255,77,79,0.08)",
            border: "1px solid rgba(255,77,79,0.18)",
            borderRadius: 8,
            padding: "8px 10px",
            lineHeight: 1.5,
            wordBreak: "break-word",
          }}
        >
          {item.error}
        </div>
      )}
    </Card>
  );
}
