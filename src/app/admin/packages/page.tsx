"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Card, Table, Th, Td, PageTitle, Button, Badge, Toast, StatCard,
  TableSkeleton, EmptyState, ErrorState,
  fmtDate, fenToYuan, MUTED, MUTED_2, BG, FONT, BORDER,
} from "@/components/Admin/ui";
import { OrderStatus } from "@/components/Admin/OrderStatus";

interface Pkg {
  id: string;
  title: string;
  package_type: "topup" | "plan";
  price_fen: number;
  credits: number;
  sort: number;
  active: boolean;
}
interface PlanOrder {
  id: string;
  out_trade_no: string;
  user_id: string;
  package_title: string | null;
  amount_fen: number;
  status: string;
  created_at: string;
  paid_at: string | null;
}

export default function PackagesPage() {
  const [pkgs, setPkgs] = useState<Pkg[]>([]);
  const [orders, setOrders] = useState<PlanOrder[]>([]);
  const [summary, setSummary] = useState<{ total: number; paid: number; revenueFen: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Pkg | null>(null);
  const [creating, setCreating] = useState(false);
  const [toast, setToast] = useState<{ msg: string; kind: "ok" | "bad" }>({ msg: "", kind: "ok" });

  const showToast = (msg: string, kind: "ok" | "bad" = "ok") => {
    setToast({ msg, kind });
    setTimeout(() => setToast({ msg: "", kind }), 2400);
  };

  const load = useCallback(() => {
    setLoading(true);
    setError(false);
    Promise.all([
      fetch("/api/admin/packages").then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }),
      fetch("/api/admin/plan-orders").then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }),
    ])
      .then(([p, o]) => {
        setPkgs(p.packages ?? []);
        setOrders(o.orders ?? []);
        setSummary(o.summary ?? null);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const toggleActive = async (pkg: Pkg) => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/packages", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: pkg.id, active: !pkg.active }),
      });
      if (!res.ok) { const d = await res.json().catch(() => ({})); showToast(d.error || "操作失败", "bad"); return; }
      showToast(pkg.active ? "已下架" : "已上架");
      load();
    } finally { setBusy(false); }
  };

  const topup = pkgs.filter((p) => p.package_type === "topup");
  const plan = pkgs.filter((p) => p.package_type === "plan");

  return (
    <>
      <PageTitle
        title="订阅情况"
        subtitle="管理算力包与订阅套餐，查看订阅订单与收入"
        right={<Button onClick={() => setCreating(true)}>新建套餐</Button>}
      />

      {summary && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16, marginBottom: 24 }}>
          <StatCard label="订阅订单总数" value={summary.total.toLocaleString()} />
          <StatCard label="已支付订阅" value={summary.paid.toLocaleString()} />
          <StatCard label="订阅收入" value={fenToYuan(summary.revenueFen)} accent />
        </div>
      )}

      {loading ? (
        <>
          <Card style={{ marginBottom: 18 }}><TableSkeleton rows={4} cols={6} /></Card>
          <Card style={{ marginBottom: 18 }}><TableSkeleton rows={4} cols={6} /></Card>
          <Card><TableSkeleton rows={5} cols={6} /></Card>
        </>
      ) : error ? (
        <Card><ErrorState onRetry={load} /></Card>
      ) : (
        <>
          <PkgTable title="订阅套餐 (plan)" rows={plan} onEdit={setEditing} onToggle={toggleActive} busy={busy} />
          <PkgTable title="算力包 (topup)" rows={topup} onEdit={setEditing} onToggle={toggleActive} busy={busy} />

          <Card style={{ marginTop: 8 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--et-text)", margin: "0 0 14px" }}>订阅订单</h3>
            {orders.length === 0 ? (
              <EmptyState title="暂无订阅订单" />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>订单号</Th><Th>用户 ID</Th><Th>套餐</Th>
                    <Th style={{ textAlign: "right" }}>金额</Th><Th>状态</Th><Th>时间</Th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <Td style={{ fontFamily: "monospace", fontSize: 11 }}>{o.out_trade_no}</Td>
                      <Td style={{ fontFamily: "monospace", fontSize: 11 }}>{o.user_id.slice(0, 10)}…</Td>
                      <Td>{o.package_title || "—"}</Td>
                      <Td style={{ textAlign: "right" }}>{fenToYuan(o.amount_fen)}</Td>
                      <Td><OrderStatus status={o.status} /></Td>
                      <Td style={{ color: MUTED }}>{fmtDate(o.paid_at || o.created_at)}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </>
      )}

      {(editing || creating) && (
        <PkgModal
          pkg={editing}
          onClose={() => { setEditing(null); setCreating(false); }}
          onSaved={() => { setEditing(null); setCreating(false); load(); showToast("已保存"); }}
          onError={(m) => showToast(m, "bad")}
        />
      )}

      <Toast msg={toast.msg} kind={toast.kind} />
    </>
  );
}

function PkgTable({
  title, rows, onEdit, onToggle, busy,
}: {
  title: string; rows: Pkg[]; onEdit: (p: Pkg) => void; onToggle: (p: Pkg) => void; busy: boolean;
}) {
  return (
    <Card style={{ marginBottom: 18 }}>
      <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--et-text)", margin: "0 0 14px" }}>{title}</h3>
      {rows.length === 0 ? (
        <p style={{ color: MUTED_2, fontSize: 13, padding: "8px 0" }}>暂无套餐</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>名称</Th><Th style={{ textAlign: "right" }}>价格</Th>
              <Th style={{ textAlign: "right" }}>算力</Th><Th>排序</Th><Th>状态</Th>
              <Th style={{ textAlign: "right" }}>操作</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <Td>{p.title}</Td>
                <Td style={{ textAlign: "right" }}>{fenToYuan(p.price_fen)}</Td>
                <Td style={{ textAlign: "right" }}>{p.credits.toLocaleString()}</Td>
                <Td>{p.sort}</Td>
                <Td>{p.active ? <Badge kind="ok">上架</Badge> : <Badge kind="muted">下架</Badge>}</Td>
                <Td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                  <Button small variant="ghost" onClick={() => onEdit(p)}>编辑</Button>{" "}
                  <Button small variant={p.active ? "danger" : "primary"} onClick={() => onToggle(p)} disabled={busy}>
                    {p.active ? "下架" : "上架"}
                  </Button>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}

function PkgModal({
  pkg, onClose, onSaved, onError,
}: {
  pkg: Pkg | null;
  onClose: () => void;
  onSaved: () => void;
  onError: (m: string) => void;
}) {
  const isEdit = !!pkg;
  const [title, setTitle] = useState(pkg?.title ?? "");
  const [type, setType] = useState<"topup" | "plan">(pkg?.package_type ?? "topup");
  const [priceYuan, setPriceYuan] = useState(pkg ? (pkg.price_fen / 100).toString() : "");
  const [credits, setCredits] = useState(pkg ? String(pkg.credits) : "");
  const [sort, setSort] = useState(pkg ? String(pkg.sort) : "0");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const price_fen = Math.round(Number(priceYuan) * 100);
    const creditsN = Number(credits);
    const sortN = Number(sort);
    if (!title.trim() || !(price_fen > 0) || !(creditsN > 0)) {
      onError("请填写完整：名称 / 价格 / 算力均须有效"); return;
    }
    setBusy(true);
    try {
      const body = isEdit
        ? { id: pkg!.id, title: title.trim(), price_fen, credits: creditsN, sort: sortN }
        : { title: title.trim(), package_type: type, price_fen, credits: creditsN, sort: sortN };
      const res = await fetch("/api/admin/packages", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) { const d = await res.json().catch(() => ({})); onError(d.error || "保存失败"); return; }
      onSaved();
    } finally { setBusy(false); }
  };

  const inputStyle: React.CSSProperties = {
    width: "100%", padding: "10px 12px", borderRadius: 10, background: "var(--et-surface-3)",
    border: BORDER, color: "var(--et-text)", fontSize: 14, fontFamily: FONT, outline: "none", boxSizing: "border-box",
  };

  return (
    <div
      onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(6,6,7,0.72)", backdropFilter: "blur(3px)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: FONT, padding: 20 }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ width: "min(440px, 94vw)", background: "var(--et-surface)", border: "1px solid var(--et-border-strong)", borderRadius: 18, padding: "26px 26px 28px" }}
      >
        <h2 style={{ fontSize: 18, fontWeight: 800, color: "var(--et-text)", margin: "0 0 20px" }}>
          {isEdit ? "编辑套餐" : "新建套餐"}
        </h2>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label style={{ fontSize: 12, color: MUTED, display: "block", marginBottom: 6 }}>名称</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} style={inputStyle} />
          </div>
          {!isEdit && (
            <div>
              <label style={{ fontSize: 12, color: MUTED, display: "block", marginBottom: 6 }}>类型</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as "topup" | "plan")}
                style={{ ...inputStyle, appearance: "auto" }}
              >
                <option value="topup">算力包 (topup)</option>
                <option value="plan">订阅套餐 (plan)</option>
              </select>
            </div>
          )}
          <div style={{ display: "flex", gap: 12 }}>
            <div style={{ flex: 1 }}>
              <label style={{ fontSize: 12, color: MUTED, display: "block", marginBottom: 6 }}>价格（元）</label>
              <input type="number" value={priceYuan} onChange={(e) => setPriceYuan(e.target.value)} style={inputStyle} />
            </div>
            <div style={{ flex: 1 }}>
              <label style={{ fontSize: 12, color: MUTED, display: "block", marginBottom: 6 }}>算力</label>
              <input type="number" value={credits} onChange={(e) => setCredits(e.target.value)} style={inputStyle} />
            </div>
            <div style={{ width: 80 }}>
              <label style={{ fontSize: 12, color: MUTED, display: "block", marginBottom: 6 }}>排序</label>
              <input type="number" value={sort} onChange={(e) => setSort(e.target.value)} style={inputStyle} />
            </div>
          </div>
        </div>

        <div style={{ display: "flex", gap: 10, marginTop: 24, justifyContent: "flex-end" }}>
          <Button variant="ghost" onClick={onClose}>取消</Button>
          <Button onClick={save} disabled={busy}>{busy ? "保存中…" : "保存"}</Button>
        </div>
      </div>
    </div>
  );
}
