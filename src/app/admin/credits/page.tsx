"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Card, Table, Th, Td, Pager, PageTitle, Button, Input, StatCard,
  fmtDate, MUTED, PURPLE_LITE,
} from "@/components/Admin/ui";

interface LedgerRow {
  id: string;
  user_id: string;
  delta: number;
  balance_after: number;
  reason: string;
  ref: string | null;
  created_at: string;
}
interface Stats {
  totalCreditsOutstanding: number;
  creditsIssued: number;
  creditsConsumed: number;
}

export default function CreditsPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [rows, setRows] = useState<LedgerRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 50;
  const [loading, setLoading] = useState(true);

  // filters
  const [fUser, setFUser] = useState("");
  const [fReason, setFReason] = useState("");
  const [fSince, setFSince] = useState("");
  const [fUntil, setFUntil] = useState("");
  const [applied, setApplied] = useState({ userId: "", reason: "", since: "", until: "" });

  useEffect(() => {
    fetch("/api/admin/stats").then((r) => r.json()).then((d) => setStats(d.stats ?? null)).catch(() => {});
  }, []);

  const load = useCallback(() => {
    setLoading(true);
    const q = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (applied.userId) q.set("userId", applied.userId);
    if (applied.reason) q.set("reason", applied.reason);
    if (applied.since) q.set("since", new Date(applied.since).toISOString());
    if (applied.until) q.set("until", new Date(applied.until).toISOString());
    fetch(`/api/admin/ledger?${q}`)
      .then((r) => r.json())
      .then((d) => { setRows(d.rows ?? []); setTotal(d.total ?? 0); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [page, applied]);

  useEffect(() => { load(); }, [load]);

  const apply = () => {
    setPage(1);
    setApplied({ userId: fUser.trim(), reason: fReason.trim(), since: fSince, until: fUntil });
  };
  const reset = () => {
    setFUser(""); setFReason(""); setFSince(""); setFUntil("");
    setPage(1);
    setApplied({ userId: "", reason: "", since: "", until: "" });
  };

  return (
    <>
      <PageTitle title="算力管理" subtitle="全局算力统计与流水审计" />

      {stats && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16, marginBottom: 24 }}>
          <StatCard label="算力余额总量" value={stats.totalCreditsOutstanding.toLocaleString()} accent />
          <StatCard label="累计发放算力" value={stats.creditsIssued.toLocaleString()} />
          <StatCard label="累计消耗算力" value={stats.creditsConsumed.toLocaleString()} />
        </div>
      )}

      <Card style={{ marginBottom: 18 }}>
        <h3 style={{ fontSize: 14, fontWeight: 700, color: "#fff", margin: "0 0 14px" }}>流水筛选</h3>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <Input placeholder="用户 ID" value={fUser} onChange={(e) => setFUser(e.target.value)} style={{ width: 220 }} />
          <Input placeholder="原因（模糊）" value={fReason} onChange={(e) => setFReason(e.target.value)} style={{ width: 180 }} />
          <Input type="date" value={fSince} onChange={(e) => setFSince(e.target.value)} />
          <Input type="date" value={fUntil} onChange={(e) => setFUntil(e.target.value)} />
          <Button onClick={apply}>筛选</Button>
          <Button variant="ghost" onClick={reset}>重置</Button>
        </div>
      </Card>

      <Card>
        {loading ? (
          <p style={{ color: MUTED }}>加载中…</p>
        ) : rows.length === 0 ? (
          <p style={{ color: MUTED }}>无流水记录</p>
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>时间</Th>
                  <Th>用户 ID</Th>
                  <Th>原因</Th>
                  <Th style={{ textAlign: "right" }}>变动</Th>
                  <Th style={{ textAlign: "right" }}>余额</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((l) => (
                  <tr key={l.id}>
                    <Td style={{ color: MUTED }}>{fmtDate(l.created_at)}</Td>
                    <Td style={{ fontFamily: "monospace", fontSize: 11 }}>{l.user_id.slice(0, 12)}…</Td>
                    <Td>{l.reason}</Td>
                    <Td style={{ textAlign: "right", color: l.delta >= 0 ? PURPLE_LITE : "#ff6b6b", fontWeight: 700 }}>
                      {l.delta >= 0 ? "+" : ""}{l.delta.toLocaleString()}
                    </Td>
                    <Td style={{ textAlign: "right" }}>{l.balance_after.toLocaleString()}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pager page={page} pageSize={pageSize} total={total} onPage={setPage} />
          </>
        )}
      </Card>
    </>
  );
}
