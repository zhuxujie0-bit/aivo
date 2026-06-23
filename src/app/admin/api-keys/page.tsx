"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Card, Table, Th, Td, PageTitle, Button, Badge, Toast,
  TableSkeleton, EmptyState, ErrorState,
  fmtDate, MUTED,
} from "@/components/Admin/ui";

interface KeyRow {
  userId: string;
  prefix: string | null;
  last4: string | null;
  createdAt: string | null;
  source: "file" | "db";
}

export default function ApiKeysPage() {
  const [keys, setKeys] = useState<KeyRow[]>([]);
  const [legacy, setLegacy] = useState<KeyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; kind: "ok" | "bad" }>({ msg: "", kind: "ok" });

  const showToast = (msg: string, kind: "ok" | "bad" = "ok") => {
    setToast({ msg, kind });
    setTimeout(() => setToast({ msg: "", kind }), 2200);
  };

  const load = useCallback(() => {
    setLoading(true);
    setError(false);
    fetch("/api/admin/api-keys")
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((d) => { setKeys(d.keys ?? []); setLegacy(d.legacyKeys ?? []); })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const revoke = async (userId: string, source: string) => {
    setBusy(userId + source);
    try {
      const res = await fetch(`/api/admin/api-keys?userId=${encodeURIComponent(userId)}&source=${source}`, { method: "DELETE" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { showToast(d.error || "吊销失败", "bad"); return; }
      showToast("已吊销");
      load();
    } finally { setBusy(null); }
  };

  const renderTable = (rows: KeyRow[], source: "file" | "db") => (
    <Table>
      <thead>
        <tr>
          <Th>用户</Th>
          <Th>密钥</Th>
          <Th>创建时间</Th>
          <Th style={{ textAlign: "right" }}>操作</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((k) => (
          <tr key={k.userId + source}>
            <Td style={{ fontFamily: "monospace", fontSize: 12 }}>{k.userId}</Td>
            <Td style={{ fontFamily: "monospace" }}>{k.prefix}····{k.last4}</Td>
            <Td style={{ color: MUTED }}>{fmtDate(k.createdAt)}</Td>
            <Td style={{ textAlign: "right" }}>
              <Button small variant="danger" onClick={() => revoke(k.userId, source)} disabled={busy === k.userId + source}>
                吊销
              </Button>
            </Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );

  return (
    <>
      <PageTitle title="接入方式" subtitle="管理 API 密钥（程序化接入）。密钥仅存哈希，控制台只展示前缀与后四位。" />

      <Card style={{ marginBottom: 18 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: "var(--et-text)", margin: 0 }}>当前密钥</h3>
          <Badge kind="ok">文件存储</Badge>
        </div>
        {loading ? (
          <TableSkeleton rows={4} cols={4} />
        ) : error ? (
          <ErrorState onRetry={load} />
        ) : keys.length === 0 ? (
          <EmptyState title="暂无密钥" hint="用户创建 API 密钥后将在此显示" />
        ) : (
          renderTable(keys, "file")
        )}
      </Card>

      {legacy.length > 0 && (
        <Card>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: "var(--et-text)", margin: 0 }}>遗留密钥</h3>
            <Badge kind="muted">Supabase api_keys 表</Badge>
          </div>
          {renderTable(legacy, "db")}
        </Card>
      )}

      <Toast msg={toast.msg} kind={toast.kind} />
    </>
  );
}
