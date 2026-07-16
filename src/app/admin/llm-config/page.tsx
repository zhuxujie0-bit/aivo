"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Card, Table, Th, Td, PageTitle, Button, Input, Badge, Toast,
  TableSkeleton, EmptyState, ErrorState,
  MUTED, PURPLE_LITE, BG, BORDER, FONT,
} from "@/components/Admin/ui";

interface Provider {
  id: string;
  label: string;
  baseURL: string;
  model: string;
  apiKeyEnv: string;
  enabled: boolean;
  order: number;
}

type Draft = Pick<Provider, "label" | "baseURL" | "model" | "apiKeyEnv">;

const EMPTY_DRAFT: Draft = {
  label: "OpenAI Local",
  baseURL: "https://api.openai.com/v1",
  model: "gpt-4o-mini",
  apiKeyEnv: "OPENAI_API_KEY",
};

export default function LlmConfigPage() {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [notReady, setNotReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [edits, setEdits] = useState<Record<string, Partial<Provider>>>({});
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [toast, setToast] = useState<{ msg: string; kind: "ok" | "bad" }>({ msg: "", kind: "ok" });

  const showToast = (msg: string, kind: "ok" | "bad" = "ok") => {
    setToast({ msg, kind });
    setTimeout(() => setToast({ msg: "", kind }), 2200);
  };

  const load = useCallback(() => {
    setLoading(true);
    setError(false);
    setNotReady(false);
    fetch("/api/admin/llm-config")
      .then((r) => {
        // 后端未合并时 (404/501) 走"后端未就绪"占位，而非红色错误态。
        if (r.status === 404 || r.status === 501) { setNotReady(true); return null; }
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then((d) => {
        if (!d) { setProviders([]); return; }
        const list: Provider[] = Array.isArray(d?.providers) ? d.providers : [];
        setProviders([...list].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)));
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  // 统一全量保存（PUT），失败仅 Toast 提示，绝不崩页。
  const save = useCallback(async (next: Provider[], okMsg: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/llm-config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providers: next }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || (res.status === 404 ? "后端未就绪，无法保存" : "保存失败"), "bad");
        return false;
      }
      showToast(okMsg);
      const list: Provider[] = Array.isArray(d?.providers) ? d.providers : next;
      setProviders([...list].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)));
      setEdits({});
      return true;
    } catch {
      showToast("网络错误，保存失败", "bad");
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  const setEdit = (id: string, field: keyof Provider, value: string | boolean) =>
    setEdits((s) => ({ ...s, [id]: { ...s[id], [field]: value } }));

  const merged = useMemo(
    () => providers.map((p) => ({ ...p, ...edits[p.id] })),
    [providers, edits]
  );
  const dirty = Object.keys(edits).length > 0;

  const saveRow = (id: string) => {
    const next = merged.map((p) => ({ ...p }));
    if (!next.find((p) => p.id === id)?.label.trim()) { showToast("名称不能为空", "bad"); return; }
    save(next, "已保存");
  };

  const toggleEnabled = (id: string) => {
    const next = merged.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : { ...p }));
    save(next, "状态已更新");
  };

  const move = (id: string, dir: -1 | 1) => {
    const arr = merged.map((p) => ({ ...p }));
    const i = arr.findIndex((p) => p.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    arr.forEach((p, idx) => { p.order = idx; });
    save(arr, "顺序已更新");
  };

  const addRow = () => {
    if (!draft.label.trim() || !draft.model.trim()) { showToast("名称与模型为必填", "bad"); return; }
    const next: Provider[] = [
      ...merged.map((p) => ({ ...p })),
      {
        id: `prov_${Date.now().toString(36)}`,
        label: draft.label.trim(),
        baseURL: draft.baseURL.trim(),
        model: draft.model.trim(),
        apiKeyEnv: draft.apiKeyEnv.trim(),
        enabled: true,
        order: merged.length,
      },
    ];
    save(next, "已新增").then((ok) => { if (ok) setDraft(EMPTY_DRAFT); });
  };

  const remove = (id: string) => {
    const next = merged.filter((p) => p.id !== id).map((p, idx) => ({ ...p, order: idx }));
    save(next, "已删除");
  };

  const subtitle = "配置 LLM 服务商及回退优先级。顺序越靠前优先级越高，主服务商异常时按 ▲▼ 顺序自动回退。";

  return (
    <>
      <PageTitle
        title="LLM 模型配置"
        subtitle={subtitle}
        right={dirty ? <Badge kind="warn">有未保存改动</Badge> : null}
      />

      <Card style={{ marginBottom: 18 }}>
        {loading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : error ? (
          <ErrorState onRetry={load} />
        ) : notReady ? (
          <EmptyState
            icon="⏳"
            title="后端未就绪"
            hint="LLM 配置接口尚未上线（feat/admin-backend-v2 合并后生效）。界面已就位，合并后即可读写。"
          />
        ) : merged.length === 0 ? (
          <EmptyState title="暂无服务商" hint="使用下方表单新增第一个 LLM 服务商" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th style={{ width: 78 }}>优先级</Th>
                <Th>名称</Th>
                <Th>Base URL</Th>
                <Th>模型</Th>
                <Th>密钥环境变量</Th>
                <Th>状态</Th>
                <Th style={{ textAlign: "right" }}>操作</Th>
              </tr>
            </thead>
            <tbody>
              {merged.map((p, idx) => (
                <tr key={p.id}>
                  <Td>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span style={{ color: PURPLE_LITE, fontWeight: 700, fontSize: 12, width: 16 }}>{idx + 1}</span>
                      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        <ArrowBtn label="上移" disabled={idx === 0 || busy} onClick={() => move(p.id, -1)}>▲</ArrowBtn>
                        <ArrowBtn label="下移" disabled={idx === merged.length - 1 || busy} onClick={() => move(p.id, 1)}>▼</ArrowBtn>
                      </div>
                    </div>
                  </Td>
                  <Td>
                    <Input
                      value={p.label}
                      onChange={(e) => setEdit(p.id, "label", e.target.value)}
                      style={{ width: 120 }}
                      placeholder="如 火山 Ark"
                    />
                  </Td>
                  <Td>
                    <Input
                      value={p.baseURL}
                      onChange={(e) => setEdit(p.id, "baseURL", e.target.value)}
                      style={{ width: 220, fontFamily: "monospace", fontSize: 12 }}
                      placeholder="https://..."
                    />
                  </Td>
                  <Td>
                    <Input
                      value={p.model}
                      onChange={(e) => setEdit(p.id, "model", e.target.value)}
                      style={{ width: 150, fontFamily: "monospace", fontSize: 12 }}
                      placeholder="模型 ID"
                    />
                  </Td>
                  <Td>
                    {/* apiKeyEnv = 环境变量"名称"，绝不展示/录入真实密钥值。 */}
                    <Input
                      value={p.apiKeyEnv}
                      onChange={(e) => setEdit(p.id, "apiKeyEnv", e.target.value)}
                      style={{ width: 160, fontFamily: "monospace", fontSize: 12 }}
                      placeholder="ARK_API_KEY"
                    />
                  </Td>
                  <Td>{p.enabled ? <Badge kind="ok">启用</Badge> : <Badge kind="muted">停用</Badge>}</Td>
                  <Td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    <div style={{ display: "inline-flex", gap: 6 }}>
                      {edits[p.id] && <Button small onClick={() => saveRow(p.id)} disabled={busy}>保存</Button>}
                      <Button
                        small
                        variant={p.enabled ? "ghost" : "primary"}
                        onClick={() => toggleEnabled(p.id)}
                        disabled={busy}
                      >
                        {p.enabled ? "停用" : "启用"}
                      </Button>
                      <Button small variant="danger" onClick={() => remove(p.id)} disabled={busy}>删除</Button>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}

        <p style={{ fontSize: 11, color: PURPLE_LITE, margin: "14px 0 0", opacity: 0.78 }}>
          密钥存服务器环境变量，后台不显示 / 不录入 —— 此处仅填环境变量名称（如{" "}
          <code style={{ fontFamily: "monospace" }}>OPENAI_API_KEY</code>）。
        </p>
      </Card>

      {/* 新增服务商表单 */}
      <Card>
        <h3 style={{ fontSize: 14, fontWeight: 700, color: "var(--et-text)", margin: "0 0 14px" }}>新增服务商</h3>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end" }}>
          <DraftField label="名称 *">
            <Input value={draft.label} onChange={(e) => setDraft((s) => ({ ...s, label: e.target.value }))} placeholder="OpenAI Local" style={{ width: 140 }} />
          </DraftField>
          <DraftField label="Base URL">
            <Input value={draft.baseURL} onChange={(e) => setDraft((s) => ({ ...s, baseURL: e.target.value }))} placeholder="https://api.openai.com/v1" style={{ width: 240, fontFamily: "monospace", fontSize: 12 }} />
          </DraftField>
          <DraftField label="模型 *">
            <Input value={draft.model} onChange={(e) => setDraft((s) => ({ ...s, model: e.target.value }))} placeholder="gpt-4o-mini" style={{ width: 160, fontFamily: "monospace", fontSize: 12 }} />
          </DraftField>
          <DraftField label="密钥环境变量">
            <Input value={draft.apiKeyEnv} onChange={(e) => setDraft((s) => ({ ...s, apiKeyEnv: e.target.value }))} placeholder="OPENAI_API_KEY" style={{ width: 170, fontFamily: "monospace", fontSize: 12 }} />
          </DraftField>
          <Button onClick={addRow} disabled={busy || notReady}>新增</Button>
        </div>
        <p style={{ fontSize: 11, color: MUTED, margin: "12px 0 0" }}>
          新增的服务商默认排在末尾、状态为启用，可在上表用 ▲▼ 调整回退优先级。
        </p>
      </Card>

      <Toast msg={toast.msg} kind={toast.kind} />
    </>
  );
}

function ArrowBtn({ children, onClick, disabled, label }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      style={{
        width: 22,
        height: 16,
        lineHeight: "14px",
        fontSize: 9,
        borderRadius: 5,
        border: BORDER,
        background: "var(--et-surface-3)",
        color: disabled ? "var(--et-text-faint)" : PURPLE_LITE,
        cursor: disabled ? "not-allowed" : "pointer",
        fontFamily: FONT,
        padding: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {children}
    </button>
  );
}

function DraftField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
      <span style={{ fontSize: 11, color: MUTED, fontWeight: 600 }}>{label}</span>
      {children}
    </div>
  );
}
