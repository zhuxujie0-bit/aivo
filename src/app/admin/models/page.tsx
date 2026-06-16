"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Card, Table, Th, Td, PageTitle, Button, Input, Badge, Toast,
  TableSkeleton, EmptyState, ErrorState,
  MUTED, PURPLE_LITE,
} from "@/components/Admin/ui";

interface Model {
  id: string;
  key: string;
  label: string;
  cost: number;
  enabled: boolean;
  sort: number;
}

export default function ModelsPage() {
  const [models, setModels] = useState<Model[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; kind: "ok" | "bad" }>({ msg: "", kind: "ok" });

  const showToast = (msg: string, kind: "ok" | "bad" = "ok") => {
    setToast({ msg, kind });
    setTimeout(() => setToast({ msg: "", kind }), 2200);
  };

  const load = useCallback(() => {
    setLoading(true);
    setError(false);
    fetch("/api/admin/models")
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((d) => setModels(d.models ?? []))
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const patch = async (key: string, body: Record<string, unknown>) => {
    setBusy(key);
    try {
      const res = await fetch("/api/admin/models", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, ...body }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { showToast(d.error || "更新失败", "bad"); return; }
      showToast("已更新");
      load();
    } finally { setBusy(null); }
  };

  const saveCost = (m: Model) => {
    const raw = edits[m.key];
    const n = Number(raw);
    if (raw === undefined || !Number.isInteger(n) || n < 0) { showToast("成本须为非负整数", "bad"); return; }
    patch(m.key, { cost: n });
    setEdits((e) => { const c = { ...e }; delete c[m.key]; return c; });
  };

  return (
    <>
      <PageTitle title="模型管理" subtitle="编辑各模型算力成本、启用 / 停用。修改后约 1 分钟内对生成路由生效。" />

      <Card>
        {loading ? (
          <TableSkeleton rows={8} cols={5} />
        ) : error ? (
          <ErrorState onRetry={load} />
        ) : models.length === 0 ? (
          <EmptyState title="暂无模型配置" hint="请确认 0006 迁移已执行" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>模型</Th>
                <Th>Key</Th>
                <Th style={{ width: 200 }}>算力成本</Th>
                <Th>状态</Th>
                <Th style={{ textAlign: "right" }}>操作</Th>
              </tr>
            </thead>
            <tbody>
              {models.map((m) => {
                const editing = edits[m.key] !== undefined;
                return (
                  <tr key={m.key}>
                    <Td>{m.label}</Td>
                    <Td style={{ fontFamily: "monospace", fontSize: 11, color: MUTED }}>{m.key}</Td>
                    <Td>
                      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                        <Input
                          type="number"
                          value={editing ? edits[m.key] : String(m.cost)}
                          onChange={(e) => setEdits((s) => ({ ...s, [m.key]: e.target.value }))}
                          style={{ width: 90 }}
                        />
                        {editing && (
                          <Button small onClick={() => saveCost(m)} disabled={busy === m.key}>保存</Button>
                        )}
                      </div>
                    </Td>
                    <Td>{m.enabled ? <Badge kind="ok">启用</Badge> : <Badge kind="muted">停用</Badge>}</Td>
                    <Td style={{ textAlign: "right" }}>
                      <Button
                        small
                        variant={m.enabled ? "danger" : "primary"}
                        onClick={() => patch(m.key, { enabled: !m.enabled })}
                        disabled={busy === m.key}
                      >
                        {m.enabled ? "停用" : "启用"}
                      </Button>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
        <p style={{ fontSize: 11, color: PURPLE_LITE, margin: "14px 0 0", opacity: 0.75 }}>
          成本来源：model_configs 表（读不到时回退 credit-costs.ts 常量），生成路由按表扣费。
        </p>
      </Card>

      <Toast msg={toast.msg} kind={toast.kind} />
    </>
  );
}
