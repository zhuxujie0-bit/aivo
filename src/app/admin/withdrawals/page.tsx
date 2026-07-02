"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  MUTED,
  MUTED_2,
  PageTitle,
  Pager,
  StatCard,
  Table,
  TableSkeleton,
  Td,
  Th,
  Toast,
  fenToYuan,
  fmtDate,
  useDebounced,
} from "@/components/Admin/ui";

type Row = {
  id: string;
  user_id: string;
  user_phone: string | null;
  user_nickname: string | null;
  amount_fen: number;
  payout_method: "alipay" | "bank";
  account_name: string;
  alipay_account: string | null;
  bank_name: string | null;
  bank_card_no: string | null;
  status: "pending" | "paid" | "rejected";
  admin_note: string | null;
  created_at: string;
  processed_at: string | null;
};

type Summary = {
  totalCount: number;
  totalAmountFen: number;
  pendingCount: number;
  pendingAmountFen: number;
  paidCount: number;
  paidAmountFen: number;
  rejectedCount: number;
  rejectedAmountFen: number;
  alipayCount: number;
  bankCount: number;
};

const STATUS_LABEL: Record<Row["status"], { text: string; kind: "warn" | "ok" | "bad" }> = {
  pending: { text: "待处理", kind: "warn" },
  paid: { text: "已打款", kind: "ok" },
  rejected: { text: "已拒绝", kind: "bad" },
};

function shortId(id: string): string {
  return id.length > 8 ? id.slice(0, 8) : id;
}

function obfuscateAccount(row: Row): string {
  if (row.payout_method === "bank") {
    const card = row.bank_card_no || "";
    const masked = card.length > 4 ? `**** ${card.slice(-4)}` : card || "—";
    return `${row.bank_name || "—"} · ${masked}`;
  }
  return row.alipay_account || "—";
}

export default function WithdrawalsPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [summary, setSummary] = useState<Summary>({
    totalCount: 0,
    totalAmountFen: 0,
    pendingCount: 0,
    pendingAmountFen: 0,
    paidCount: 0,
    paidAmountFen: 0,
    rejectedCount: 0,
    rejectedAmountFen: 0,
    alipayCount: 0,
    bankCount: 0,
  });
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [status, setStatus] = useState<"all" | Row["status"]>("all");
  const [payoutMethod, setPayoutMethod] = useState<"all" | Row["payout_method"]>("all");
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");
  const [minAmount, setMinAmount] = useState("");
  const [maxAmount, setMaxAmount] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const search = useDebounced(searchInput.trim(), 350);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [toast, setToast] = useState<{ msg: string; kind: "ok" | "bad" }>({ msg: "", kind: "ok" });
  const [selectedRow, setSelectedRow] = useState<Row | null>(null);
  const [actionStatus, setActionStatus] = useState<"paid" | "rejected" | null>(null);
  const [actionNote, setActionNote] = useState("");
  const [acting, setActing] = useState(false);

  const showToast = useCallback((msg: string, kind: "ok" | "bad" = "ok") => {
    setToast({ msg, kind });
    window.setTimeout(() => setToast({ msg: "", kind }), 2400);
  }, []);

  useEffect(() => setPage(1), [status, payoutMethod, search, createdFrom, createdTo, minAmount, maxAmount]);

  const load = useCallback(() => {
    setLoading(true);
    setError(false);
    const q = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      status,
      payoutMethod,
      search,
    });
    if (createdFrom) q.set("createdFrom", createdFrom);
    if (createdTo) q.set("createdTo", createdTo);
    if (minAmount) q.set("minAmount", minAmount);
    if (maxAmount) q.set("maxAmount", maxAmount);
    fetch(`/api/admin/withdrawals?${q}`)
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then((d) => {
        setRows(d.rows ?? []);
        setTotal(d.total ?? 0);
        setSummary(d.summary ?? {
          totalCount: 0,
          totalAmountFen: 0,
          pendingCount: 0,
          pendingAmountFen: 0,
          paidCount: 0,
          paidAmountFen: 0,
          rejectedCount: 0,
          rejectedAmountFen: 0,
          alipayCount: 0,
          bankCount: 0,
        });
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [createdFrom, createdTo, maxAmount, minAmount, page, pageSize, payoutMethod, search, status]);

  useEffect(() => {
    load();
  }, [load]);

  const openAction = useCallback((row: Row, nextStatus: "paid" | "rejected") => {
    setSelectedRow(row);
    setActionStatus(nextStatus);
    setActionNote(row.admin_note || "");
  }, []);

  const exportCsv = useCallback(() => {
    const q = new URLSearchParams({
      format: "csv",
      status,
      payoutMethod,
      search,
    });
    if (createdFrom) q.set("createdFrom", createdFrom);
    if (createdTo) q.set("createdTo", createdTo);
    if (minAmount) q.set("minAmount", minAmount);
    if (maxAmount) q.set("maxAmount", maxAmount);
    window.location.href = `/api/admin/withdrawals?${q}`;
  }, [createdFrom, createdTo, maxAmount, minAmount, payoutMethod, search, status]);

  const closeAction = useCallback(() => {
    if (acting) return;
    setSelectedRow(null);
    setActionStatus(null);
    setActionNote("");
  }, [acting]);

  const copyText = useCallback(async (value: string, label: string) => {
    if (!value || value === "—") return;
    try {
      await navigator.clipboard.writeText(value);
      showToast(`${label}已复制`);
    } catch {
      showToast(`${label}复制失败`, "bad");
    }
  }, [showToast]);

  const submitAction = useCallback(async () => {
    if (!selectedRow || !actionStatus) return;
    setActing(true);
    try {
      const res = await fetch(`/api/admin/withdrawals/${selectedRow.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: actionStatus, adminNote: actionNote.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || "操作失败", "bad");
        return;
      }
      showToast(actionStatus === "paid" ? "已标记为已打款" : "已拒绝并退回可提现余额");
      closeAction();
      load();
    } finally {
      setActing(false);
    }
  }, [actionNote, actionStatus, closeAction, load, selectedRow, showToast]);

  const summaryCards = useMemo(() => ([
    { label: "待处理笔数", value: summary.pendingCount.toLocaleString(), accent: true },
    { label: "待处理金额", value: fenToYuan(summary.pendingAmountFen), accent: true },
    { label: "已打款金额", value: fenToYuan(summary.paidAmountFen) },
    { label: "已拒绝金额", value: fenToYuan(summary.rejectedAmountFen) },
  ]), [summary]);

  return (
    <>
      <PageTitle
        title="提现申请"
        subtitle="审核返佣提现请求，打款或拒绝退回可提现余额"
        right={
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
            <div style={{ display: "flex", gap: 6 }}>
              {([
                ["all", "全部"],
                ["pending", "待处理"],
                ["paid", "已打款"],
                ["rejected", "已拒绝"],
              ] as const).map(([key, label]) => (
                <Button key={key} small variant={status === key ? "primary" : "ghost"} onClick={() => setStatus(key)}>
                  {label}
                </Button>
              ))}
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              {([
                ["all", "全部方式"],
                ["alipay", "支付宝"],
                ["bank", "银行卡"],
              ] as const).map(([key, label]) => (
                <Button key={key} small variant={payoutMethod === key ? "primary" : "ghost"} onClick={() => setPayoutMethod(key)}>
                  {label}
                </Button>
              ))}
            </div>
              <Input
                placeholder="搜索手机号 / 昵称 / 申请 ID"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                style={{ width: 280 }}
              />
              <Button small onClick={exportCsv}>导出 CSV</Button>
            </div>
          }
        />

      <Card style={{ marginBottom: 16 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 10 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12, color: MUTED }}>
            开始时间
            <Input type="date" value={createdFrom} onChange={(e) => setCreatedFrom(e.target.value)} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12, color: MUTED }}>
            结束时间
            <Input type="date" value={createdTo} onChange={(e) => setCreatedTo(e.target.value)} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12, color: MUTED }}>
            最小金额
            <Input inputMode="decimal" placeholder="例如 100" value={minAmount} onChange={(e) => setMinAmount(e.target.value)} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12, color: MUTED }}>
            最大金额
            <Input inputMode="decimal" placeholder="例如 5000" value={maxAmount} onChange={(e) => setMaxAmount(e.target.value)} />
          </label>
        </div>
      </Card>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 12, marginBottom: 16 }}>
        {summaryCards.map((card) => (
          <StatCard key={card.label} label={card.label} value={card.value} accent={card.accent} />
        ))}
      </div>

      <Card>
        {loading ? (
          <TableSkeleton rows={8} cols={9} />
        ) : error ? (
          <ErrorState onRetry={load} />
        ) : rows.length === 0 ? (
          <EmptyState title="暂无提现申请" hint={search ? "试试其它搜索条件" : undefined} />
        ) : (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, marginBottom: 12, flexWrap: "wrap" }}>
              <div style={{ fontSize: 12, color: MUTED }}>
                共 {total.toLocaleString()} 条
                {status !== "all" ? ` · ${STATUS_LABEL[status].text}` : ""}
                {payoutMethod !== "all" ? ` · ${payoutMethod === "bank" ? "银行卡" : "支付宝"}` : ""}
              </div>
              <div style={{ fontSize: 12, color: MUTED_2 }}>
                全部金额 {fenToYuan(summary.totalAmountFen)} · 支付宝 {summary.alipayCount} 条 · 银行卡 {summary.bankCount} 条
              </div>
            </div>
            <Table>
              <thead>
                <tr>
                  <Th>申请时间</Th>
                  <Th>申请用户</Th>
                  <Th>金额</Th>
                  <Th>提现方式</Th>
                  <Th>收款人</Th>
                  <Th>收款账号 / 卡号</Th>
                  <Th>审核备注</Th>
                  <Th>状态</Th>
                  <Th style={{ textAlign: "right" }}>操作</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <Td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        <span>{fmtDate(row.created_at)}</span>
                        <span style={{ fontSize: 12, color: MUTED_2 }}>ID {shortId(row.id)}</span>
                      </div>
                    </Td>
                    <Td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        <span>{row.user_nickname || "—"}</span>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span style={{ fontSize: 12, color: MUTED }}>{row.user_phone || row.user_id}</span>
                          <Button small variant="ghost" onClick={() => copyText(row.user_phone || row.user_id, "用户信息")}>复制</Button>
                        </div>
                      </div>
                    </Td>
                    <Td style={{ fontWeight: 800, fontSize: 16 }}>{fenToYuan(row.amount_fen)}</Td>
                    <Td>{row.payout_method === "alipay" ? "支付宝" : "银行卡"}</Td>
                    <Td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        <span>{row.account_name || "—"}</span>
                        <Button small variant="ghost" onClick={() => copyText(row.account_name || "", "收款人姓名")}>复制</Button>
                      </div>
                    </Td>
                    <Td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        <span>{obfuscateAccount(row)}</span>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          {row.payout_method === "alipay" ? (
                            <Button small variant="ghost" onClick={() => copyText(row.alipay_account || "", "支付宝账号")}>复制账号</Button>
                          ) : (
                            <>
                              <Button small variant="ghost" onClick={() => copyText(row.bank_name || "", "开户行")}>复制开户行</Button>
                              <Button small variant="ghost" onClick={() => copyText(row.bank_card_no || "", "银行卡号")}>复制卡号</Button>
                            </>
                          )}
                        </div>
                      </div>
                    </Td>
                    <Td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        <span>{row.admin_note || "—"}</span>
                        {row.processed_at ? (
                          <span style={{ fontSize: 12, color: MUTED_2 }}>处理于 {fmtDate(row.processed_at)}</span>
                        ) : (
                          <span style={{ fontSize: 12, color: MUTED_2 }}>可填写审核备注</span>
                        )}
                      </div>
                    </Td>
                    <Td><Badge kind={STATUS_LABEL[row.status].kind}>{STATUS_LABEL[row.status].text}</Badge></Td>
                    <Td style={{ textAlign: "right" }}>
                      {row.status === "pending" ? (
                        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                          <Button small onClick={() => openAction(row, "paid")}>已打款</Button>
                          <Button small variant="danger" onClick={() => openAction(row, "rejected")}>拒绝</Button>
                        </div>
                      ) : (
                        <span style={{ fontSize: 12, color: MUTED }}>{row.processed_at ? fmtDate(row.processed_at) : "已处理"}</span>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pager page={page} pageSize={pageSize} total={total} onPage={setPage} />
          </>
        )}
      </Card>

      {selectedRow && actionStatus && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(6,8,18,0.74)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
            zIndex: 80,
          }}
          onClick={closeAction}
        >
          <div
            role="dialog"
            aria-modal="true"
            style={{
              width: "100%",
              maxWidth: 560,
              borderRadius: 18,
              border: "1px solid rgba(255,255,255,0.08)",
              background: "#111118",
              boxShadow: "0 24px 64px rgba(0,0,0,0.4)",
              padding: 22,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: 0, color: "#fff", fontSize: 20, fontWeight: 800 }}>
              {actionStatus === "paid" ? "确认已打款" : "确认拒绝提现"}
            </h3>
            <p style={{ margin: "8px 0 18px", color: MUTED, fontSize: 13, lineHeight: 1.6 }}>
              {actionStatus === "paid"
                ? "请确认财务已完成实际打款，再将该申请标记为已打款。"
                : "拒绝后，该笔申请会退出待处理状态，对应金额重新回到用户可提现余额。"}
            </p>

            <div style={{
              borderRadius: 12,
              border: "1px solid rgba(255,255,255,0.06)",
              background: "rgba(255,255,255,0.03)",
              padding: 14,
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: 12,
              marginBottom: 14,
            }}>
              <div>
                <div style={{ fontSize: 11, color: MUTED_2, marginBottom: 4 }}>申请用户</div>
                <div style={{ color: "#fff", fontSize: 14 }}>{selectedRow.user_phone || selectedRow.user_id}</div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: MUTED_2, marginBottom: 4 }}>金额</div>
                <div style={{ color: "#fff", fontSize: 14, fontWeight: 700 }}>{fenToYuan(selectedRow.amount_fen)}</div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: MUTED_2, marginBottom: 4 }}>收款方式</div>
                <div style={{ color: "#fff", fontSize: 14 }}>{selectedRow.payout_method === "bank" ? "银行卡" : "支付宝"}</div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: MUTED_2, marginBottom: 4 }}>收款账号</div>
                <div style={{ color: "#fff", fontSize: 14, wordBreak: "break-word" }}>
                  {selectedRow.payout_method === "bank"
                    ? `${selectedRow.bank_name || "—"} ${selectedRow.bank_card_no || ""}`.trim()
                    : selectedRow.alipay_account || "—"}
                </div>
              </div>
            </div>

            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 12, color: MUTED, marginBottom: 8 }}>审核备注</div>
              <textarea
                value={actionNote}
                onChange={(e) => setActionNote(e.target.value)}
                placeholder={actionStatus === "paid" ? "例如：已于 21:48 打款，支付宝流水已核对" : "例如：账户信息有误，已通知用户修改后重新申请"}
                style={{
                  width: "100%",
                  minHeight: 92,
                  padding: "12px 14px",
                  borderRadius: 12,
                  border: "1px solid rgba(255,255,255,0.08)",
                  background: "rgba(255,255,255,0.04)",
                  color: "#fff",
                  fontSize: 14,
                  fontFamily: "'Noto Sans SC', 'PingFang SC', sans-serif",
                  boxSizing: "border-box",
                  resize: "vertical",
                  outline: "none",
                }}
              />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <Button variant="ghost" onClick={closeAction} disabled={acting}>取消</Button>
              <Button variant={actionStatus === "paid" ? "primary" : "danger"} onClick={submitAction} disabled={acting}>
                {acting ? "提交中..." : actionStatus === "paid" ? "确认已打款" : "确认拒绝"}
              </Button>
            </div>
          </div>
        </div>
      )}

      <Toast msg={toast.msg} kind={toast.kind} />
    </>
  );
}
