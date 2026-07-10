"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, EmptyState, ErrorState, Input, PageTitle, Table, Td, Th, fmtDate, MUTED } from "@/components/Admin/ui";

interface EnterpriseRow {
  id: string; name: string; owner_user_id: string; owner_phone: string; plan_code: string;
  shared_credits: string; subscription_status: string; active_member_count: number; expires_at: string;
}

export default function EnterprisesPage() {
  const [rows, setRows] = useState<EnterpriseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ ownerUserId: "", name: "", sharedCredits: "", startsAt: "", expiresAt: "" });

  const load = useCallback(async () => {
    setLoading(true); setError(false);
    try { const res = await fetch("/api/admin/enterprises"); if (!res.ok) throw new Error(); setRows((await res.json()).enterprises ?? []); }
    catch { setError(true); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true);
    const res = await fetch("/api/admin/enterprises", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, sharedCredits: Number(form.sharedCredits) }) });
    setBusy(false);
    if (!res.ok) { alert((await res.json().catch(() => ({}))).error || "开通失败"); return; }
    setOpen(false); setForm({ ownerUserId: "", name: "", sharedCredits: "", startsAt: "", expiresAt: "" }); await load();
  };

  return <>
    <PageTitle title="企业账号" subtitle="管理 20 人旗舰团队，并为联系咨询客户人工开通 40 人定制企业" right={<Button onClick={() => setOpen(true)}>开通定制企业</Button>} />
    <Card>
      {loading ? <p style={{ color: MUTED }}>加载中...</p> : error ? <ErrorState onRetry={load} /> : rows.length === 0 ? <EmptyState title="暂无企业账号" /> : <Table><thead><tr><Th>企业</Th><Th>主账号</Th><Th>方案</Th><Th>成员</Th><Th>共享算力</Th><Th>到期时间</Th><Th>状态</Th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><Td>{row.name}</Td><Td>{row.owner_phone}</Td><Td>{row.plan_code === "custom_29800" ? "定制企业" : "旗舰团队"}</Td><Td>{row.active_member_count}/{row.plan_code === "custom_29800" ? 40 : 20}</Td><Td>{Number(row.shared_credits).toLocaleString()}</Td><Td>{fmtDate(row.expires_at)}</Td><Td><Badge kind={row.subscription_status === "active" ? "ok" : "warn"}>{row.subscription_status}</Badge></Td></tr>)}</tbody></Table>}
    </Card>
    {open && <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.68)", display: "grid", placeItems: "center", zIndex: 50 }}><Card style={{ width: "min(520px,calc(100vw - 32px))" }}><form onSubmit={submit} style={{ display: "grid", gap: 14 }}><div><h2 style={{ margin: 0 }}>开通定制企业</h2><p style={{ color: MUTED, fontSize: 13 }}>联系确认合同后，由后台开通 40 个子账号和共享算力。</p></div><Input required placeholder="主账号用户 ID" value={form.ownerUserId} onChange={(e) => setForm({ ...form, ownerUserId: e.target.value })} /><Input required placeholder="企业名称" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /><Input required type="number" min="0" placeholder="共享算力" value={form.sharedCredits} onChange={(e) => setForm({ ...form, sharedCredits: e.target.value })} /><label style={{ color: MUTED, fontSize: 12 }}>开始时间<Input required type="datetime-local" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} style={{ width: "100%", marginTop: 6 }} /></label><label style={{ color: MUTED, fontSize: 12 }}>到期时间<Input required type="datetime-local" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} style={{ width: "100%", marginTop: 6 }} /></label><div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}><Button variant="ghost" onClick={() => setOpen(false)}>取消</Button><Button type="submit" disabled={busy}>{busy ? "开通中..." : "确认开通"}</Button></div></form></Card></div>}
  </>;
}
