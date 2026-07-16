"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Card, Table, Th, Td, Pager, PageTitle, Button, Input, Badge, Toast,
  TableSkeleton, EmptyState, ErrorState, useDebounced,
  fmtDate, fenToYuan, MUTED, MUTED_2, BG, FONT, PURPLE_LITE,
} from "@/components/Admin/ui";
import { OrderStatus } from "@/components/Admin/OrderStatus";

interface UserRow {
  id: string;
  phone: string | null;
  nickname: string | null;
  credits: number;
  created_at: string;
  openid: string | null;
  disabled: boolean;
  isMember: boolean;
  membershipOverride: boolean | null;
}
interface Ledger {
  id: string;
  delta: number;
  balance_after: number;
  reason: string;
  created_at: string;
}
interface Order {
  id: string;
  out_trade_no: string;
  amount_fen: number;
  credits: number;
  status: string;
  created_at: string;
  paid_at: string | null;
}

export default function UsersPage() {
  const [rows, setRows] = useState<UserRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [searchInput, setSearchInput] = useState("");
  const search = useDebounced(searchInput.trim(), 350);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [membershipBusy, setMembershipBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; kind: "ok" | "bad" }>({ msg: "", kind: "ok" });

  const showToast = (msg: string, kind: "ok" | "bad" = "ok") => {
    setToast({ msg, kind });
    setTimeout(() => setToast({ msg: "", kind }), 2400);
  };

  // 防抖搜索变更时回到第一页。
  useEffect(() => { setPage(1); }, [search]);

  const load = useCallback(() => {
    setLoading(true);
    setError(false);
    const q = new URLSearchParams({ page: String(page), pageSize: String(pageSize), search });
    fetch(`/api/admin/users?${q}`)
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((d) => {
        setRows(d.rows ?? []);
        setTotal(d.total ?? 0);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [page, search]);

  useEffect(() => { load(); }, [load]);

  const setMembership = async (user: UserRow, isMember: boolean) => {
    if (membershipBusy === user.id || user.isMember === isMember) return;
    setMembershipBusy(user.id);
    try {
      const res = await fetch(`/api/admin/users/${user.id}/membership`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isMember }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "会员状态更新失败", "bad");
        return;
      }
      const updated = d.user as UserRow | undefined;
      setRows((list) => list.map((row) => (
        row.id === user.id
          ? { ...row, ...(updated ?? { isMember, membershipOverride: isMember }) }
          : row
      )));
      showToast(isMember ? "已设为会员" : "已设为非会员");
    } catch {
      showToast("会员状态更新失败", "bad");
    } finally {
      setMembershipBusy(null);
    }
  };

  return (
    <>
      <PageTitle
        title="用户管理"
        subtitle="查看 / 搜索全部用户，调整算力、会员、封禁解封"
        right={
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <div style={{ position: "relative" }}>
              <Input
                placeholder="搜索手机号 / 昵称 / ID"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                style={{ width: 260, paddingRight: searchInput ? 30 : 12 }}
              />
              {searchInput && (
                <button
                  onClick={() => setSearchInput("")}
                  aria-label="清空搜索"
                  style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", color: MUTED, cursor: "pointer", fontSize: 16 }}
                >×</button>
              )}
            </div>
          </div>
        }
      />

      <Card>
        {loading ? (
          <TableSkeleton rows={8} cols={7} />
        ) : error ? (
          <ErrorState onRetry={load} />
        ) : rows.length === 0 ? (
          <EmptyState title={search ? "没有匹配的用户" : "暂无用户"} hint={search ? "试试其它关键词" : undefined} />
        ) : (
          <>
            <div style={{ fontSize: 12, color: MUTED, marginBottom: 12 }}>共 {total.toLocaleString()} 位用户{search && ` · 匹配 “${search}”`}</div>
            <Table>
              <thead>
                <tr>
                  <Th>手机号</Th>
                  <Th>昵称</Th>
                  <Th style={{ textAlign: "right" }}>算力</Th>
                  <Th>注册时间</Th>
                  <Th>状态</Th>
                  <Th>会员状态</Th>
                  <Th style={{ textAlign: "right" }}>操作</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id}>
                    <Td>{u.phone || <span style={{ color: MUTED_2 }}>微信用户</span>}</Td>
                    <Td>{u.nickname || "—"}</Td>
                    <Td style={{ textAlign: "right", fontWeight: 700 }}>{u.credits.toLocaleString()}</Td>
                    <Td style={{ color: MUTED }}>{fmtDate(u.created_at)}</Td>
                    <Td>{u.disabled ? <Badge kind="bad">已封禁</Badge> : <Badge kind="ok">正常</Badge>}</Td>
                    <Td>
                      <MembershipSelect
                        isMember={u.isMember}
                        disabled={membershipBusy === u.id}
                        onChange={(next) => void setMembership(u, next)}
                      />
                    </Td>
                    <Td style={{ textAlign: "right" }}>
                      <Button small variant="ghost" onClick={() => setSelected(u.id)}>详情</Button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pager page={page} pageSize={pageSize} total={total} onPage={setPage} />
          </>
        )}
      </Card>

      {selected && (
        <UserDrawer
          userId={selected}
          onClose={() => setSelected(null)}
          onChanged={() => { load(); }}
          showToast={showToast}
        />
      )}

      <Toast msg={toast.msg} kind={toast.kind} />
    </>
  );
}

function UserDrawer({
  userId, onClose, onChanged, showToast,
}: {
  userId: string;
  onClose: () => void;
  onChanged: () => void;
  showToast: (m: string, k?: "ok" | "bad") => void;
}) {
  const [user, setUser] = useState<UserRow | null>(null);
  const [ledger, setLedger] = useState<Ledger[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState("");

  const load = useCallback(() => {
    setLoading(true);
    setError(false);
    fetch(`/api/admin/users/${userId}`)
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((d) => {
        setUser(d.user ?? null);
        setLedger(d.ledger ?? []);
        setOrders(d.orders ?? []);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [userId]);

  useEffect(() => { load(); }, [load]);

  // ESC 关闭抽屉。
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);

  const adjust = async () => {
    const n = Number(delta);
    if (!Number.isInteger(n) || n === 0) { showToast("请输入非零整数", "bad"); return; }
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}/credits`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ delta: n, reason: reason.trim() || undefined }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { showToast(d.error || "调整失败", "bad"); return; }
      showToast(`已${n > 0 ? "充值" : "扣减"} ${Math.abs(n)} 算力`);
      setDelta(""); setReason("");
      load(); onChanged();
    } finally { setBusy(false); }
  };

  const toggleBan = async () => {
    if (!user) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}/disabled`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ disabled: !user.disabled }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { showToast(d.error || "操作失败", "bad"); return; }
      showToast(user.disabled ? "已解封" : "已封禁");
      load(); onChanged();
    } finally { setBusy(false); }
  };

  return (
    <div
      onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(6,6,7,0.7)", backdropFilter: "blur(3px)", display: "flex", justifyContent: "flex-end", fontFamily: FONT }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ width: "min(560px, 96vw)", height: "100%", background: "var(--et-bg)", borderLeft: "1px solid var(--et-border-strong)", overflowY: "auto", padding: "26px 28px" }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
          <h2 style={{ fontSize: 19, fontWeight: 800, color: "var(--et-text)", margin: 0 }}>用户详情</h2>
          <button onClick={onClose} aria-label="关闭" style={{ background: "none", border: "none", color: MUTED, fontSize: 24, cursor: "pointer" }}>×</button>
        </div>

        {loading ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <TableSkeleton rows={4} cols={2} />
            <TableSkeleton rows={4} cols={4} />
          </div>
        ) : error ? (
          <ErrorState onRetry={load} />
        ) : !user ? (
          <EmptyState title="用户不存在" />
        ) : (
          <>
            <Card style={{ marginBottom: 18 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, fontSize: 13 }}>
                <Field label="手机号" value={user.phone || "—"} />
                <Field label="昵称" value={user.nickname || "—"} />
                <Field label="当前算力" value={user.credits.toLocaleString()} accent />
                <Field label="状态" value={user.disabled ? "已封禁" : "正常"} />
                <Field label="会员状态" value={user.isMember ? "会员" : "非会员"} />
                <Field label="注册时间" value={fmtDate(user.created_at)} />
                <Field label="OpenID" value={user.openid || "—"} />
                <Field label="用户 ID" value={user.id} mono />
              </div>
            </Card>

            {/* 调整算力 */}
            <Card style={{ marginBottom: 18 }}>
              <h3 style={{ fontSize: 14, fontWeight: 700, color: "var(--et-text)", margin: "0 0 12px" }}>调整算力</h3>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <Input type="number" placeholder="数量 (正充值 / 负扣减)" value={delta} onChange={(e) => setDelta(e.target.value)} style={{ width: 180 }} />
                <Input placeholder="原因（可选）" value={reason} onChange={(e) => setReason(e.target.value)} style={{ flex: 1, minWidth: 140 }} />
                <Button onClick={adjust} disabled={busy}>确认</Button>
              </div>
              <p style={{ fontSize: 11, color: MUTED, margin: "10px 0 0" }}>
                调整通过幂等 RPC 写入算力流水并记审计日志。reason 默认 admin-adjust。
              </p>
            </Card>

            <Button variant={user.disabled ? "primary" : "danger"} onClick={toggleBan} disabled={busy}>
              {user.disabled ? "解封该用户" : "封禁该用户"}
            </Button>

            {/* 算力流水 */}
            <h3 style={{ fontSize: 14, fontWeight: 700, color: "var(--et-text)", margin: "26px 0 12px" }}>算力流水</h3>
            {ledger.length === 0 ? (
              <p style={{ color: MUTED, fontSize: 13 }}>暂无流水</p>
            ) : (
              <Table>
                <thead>
                  <tr><Th>时间</Th><Th>原因</Th><Th style={{ textAlign: "right" }}>变动</Th><Th style={{ textAlign: "right" }}>余额</Th></tr>
                </thead>
                <tbody>
                  {ledger.map((l) => (
                    <tr key={l.id}>
                      <Td style={{ color: MUTED }}>{fmtDate(l.created_at)}</Td>
                      <Td>{l.reason}</Td>
                      <Td style={{ textAlign: "right", color: l.delta >= 0 ? PURPLE_LITE : "#ff6b6b", fontWeight: 700 }}>
                        {l.delta >= 0 ? "+" : ""}{l.delta.toLocaleString()}
                      </Td>
                      <Td style={{ textAlign: "right" }}>{l.balance_after.toLocaleString()}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}

            {/* 订单 */}
            <h3 style={{ fontSize: 14, fontWeight: 700, color: "var(--et-text)", margin: "26px 0 12px" }}>订单</h3>
            {orders.length === 0 ? (
              <p style={{ color: MUTED, fontSize: 13 }}>暂无订单</p>
            ) : (
              <Table>
                <thead>
                  <tr><Th>订单号</Th><Th style={{ textAlign: "right" }}>金额</Th><Th>状态</Th><Th>时间</Th></tr>
                </thead>
                <tbody>
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <Td style={{ fontFamily: "monospace", fontSize: 11 }}>{o.out_trade_no}</Td>
                      <Td style={{ textAlign: "right" }}>{fenToYuan(o.amount_fen)}</Td>
                      <Td><OrderStatus status={o.status} /></Td>
                      <Td style={{ color: MUTED }}>{fmtDate(o.created_at)}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Field({ label, value, accent, mono }: { label: string; value: string; accent?: boolean; mono?: boolean }) {
  return (
    <div>
      <div style={{ fontSize: 11, color: MUTED, marginBottom: 4 }}>{label}</div>
      <div style={{ color: accent ? PURPLE_LITE : "var(--et-text)", fontWeight: accent ? 700 : 500, fontFamily: mono ? "monospace" : FONT, fontSize: mono ? 11 : 13, wordBreak: "break-all" }}>
        {value}
      </div>
    </div>
  );
}

function MembershipSelect({
  isMember,
  disabled,
  onChange,
}: {
  isMember: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <select
      aria-label="会员状态"
      value={isMember ? "member" : "non_member"}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value === "member")}
      style={{
        minWidth: 96,
        height: 32,
        borderRadius: 8,
        border: "1px solid var(--et-border-strong)",
        background: "var(--et-surface-2)",
        color: isMember ? PURPLE_LITE : MUTED,
        fontFamily: FONT,
        fontSize: 13,
        fontWeight: 700,
        padding: "0 10px",
        outline: "none",
        cursor: disabled ? "wait" : "pointer",
        opacity: disabled ? 0.6 : 1,
      }}
    >
      <option value="member">会员</option>
      <option value="non_member">非会员</option>
    </select>
  );
}
