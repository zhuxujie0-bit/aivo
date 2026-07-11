"use client";

import { useCallback, useEffect, useState } from "react";

interface Enterprise {
  name: string;
  role: "owner" | "member";
  memberLimit: 20 | 40;
  activeMemberCount: number;
  sharedCredits: number;
  expiresAt: string;
}

interface Member {
  id: string;
  role: "owner" | "member";
  phone: string;
  nickname?: string;
  status: string;
  credits_used: string;
}

export default function EnterpriseAccountPanel({ isLight }: { isLight: boolean }) {
  const [enterprise, setEnterprise] = useState<Enterprise | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const summary = await fetch("/api/enterprise");
    if (!summary.ok) return;
    const data = await summary.json();
    setEnterprise(data.enterprise ?? null);
    if (!data.enterprise) return;
    const memberRes = await fetch("/api/enterprise/members");
    if (memberRes.ok) setMembers((await memberRes.json()).members ?? []);
  }, []);

  useEffect(() => { void load(); }, [load]);
  if (!enterprise) return null;

  const invite = async () => {
    setBusy(true); setMessage("");
    try {
      const res = await fetch("/api/enterprise/invites", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error === "limit_reached" ? "子账号名额已用完" : "邀请失败，请检查手机号");
      setPhone(""); setMessage("邀请已创建，对方用该手机号登录后会自动加入企业");
      await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "邀请失败"); }
    finally { setBusy(false); }
  };

  const remove = async (id: string) => {
    if (!window.confirm("确认移除这个子账号？")) return;
    const res = await fetch(`/api/enterprise/members/${id}`, { method: "DELETE" });
    setMessage(res.ok ? "子账号已移除" : "移除失败");
    if (res.ok) await load();
  };

  const text = isLight ? "#171820" : "#fff";
  const muted = isLight ? "rgba(23,24,32,.55)" : "rgba(255,255,255,.55)";
  const border = isLight ? "1px solid rgba(23,24,32,.1)" : "1px solid rgba(255,255,255,.09)";
  return (
    <section style={{ marginBottom: 16, padding: 24, borderRadius: 18, border, background: isLight ? "#fff" : "#111118" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 16, alignItems: "flex-start" }}>
        <div><h2 style={{ margin: 0, color: text, fontSize: 17 }}>企业账号</h2><p style={{ margin: "6px 0 0", color: muted, fontSize: 12 }}>{enterprise.name} · {enterprise.role === "owner" ? "主账号" : "子账号"}</p></div>
        <span style={{ color: "#8f7cff", fontSize: 13 }}>{enterprise.activeMemberCount}/{enterprise.memberLimit} 个子账号</span>
      </div>
      <div style={{ margin: "18px 0", padding: 16, borderRadius: 14, background: "linear-gradient(135deg,rgba(99,102,241,.18),rgba(143,124,255,.06))" }}>
        <div style={{ color: muted, fontSize: 12 }}>共享算力</div><strong style={{ color: text, fontSize: 26 }}>{enterprise.sharedCredits.toLocaleString()}</strong>
      </div>
      {enterprise.role === "owner" && (
        <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
          <input value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 11))} placeholder="输入子账号手机号" style={{ flex: 1, minWidth: 0, padding: "11px 12px", borderRadius: 10, border, background: isLight ? "#f7f7fa" : "rgba(255,255,255,.04)", color: text }} />
          <button onClick={invite} disabled={busy || phone.length !== 11} style={{ border: 0, borderRadius: 10, padding: "0 14px", background: "#6366f1", color: "#fff", fontWeight: 700, cursor: "pointer", opacity: busy || phone.length !== 11 ? .5 : 1 }}>邀请子账号</button>
        </div>
      )}
      {message && <p style={{ color: message.includes("失败") || message.includes("用完") ? "#ff6b6b" : "#4ade80", fontSize: 12 }}>{message}</p>}
      <div style={{ display: "grid", gap: 8 }}>
        {members.map((member) => <div key={member.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, borderTop: border, paddingTop: 10 }}>
          <div><div style={{ color: text, fontSize: 13 }}>{member.nickname || member.phone} {member.role === "owner" ? "（主账号）" : ""}</div><div style={{ color: muted, fontSize: 11 }}>已使用 {Number(member.credits_used || 0).toLocaleString()} 算力</div></div>
          {enterprise.role === "owner" && member.role === "member" && <button onClick={() => remove(member.id)} style={{ background: "transparent", border: 0, color: "#ff7b7b", cursor: "pointer" }}>移除</button>}
        </div>)}
      </div>
    </section>
  );
}
