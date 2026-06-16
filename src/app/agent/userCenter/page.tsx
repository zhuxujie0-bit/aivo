"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { logout } from "@/lib/logout";
import { PRESET_AVATARS } from "@/lib/avatars";

// ── Types ─────────────────────────────────────────────────────────────────────

interface UserProfile {
  id: string;
  phone: string;
  nickname: string;
  avatarUrl: string;
  credits: number;
  createdAt: string;
}

// Broadcast an avatar change so the sidebar (and any other live listener) can
// update without a full reload. Sidebar listens for this on mount.
export const AVATAR_CHANGED_EVENT = "engintel:avatar-changed";

interface LedgerEntry {
  id: string;
  delta: number;
  balance_after: number;
  reason: string;
  created_at: string;
}

// reason → 中文功能名（充值 / 各类生成 / AI 工具）
const REASON_LABELS: Record<string, string> = {
  topup: "算力充值",
  "image-generate": "生成图片",
  "detail-page": "生成详情图",
  "veo3-video": "生成视频 · Veo3",
  "seeddance-video": "生成视频 · SeedDance",
  "video-veo3": "生成视频 · Veo3",
  "video-seeddance": "生成视频 · SeedDance",
  cutout: "智能抠图",
  outpaint: "智能扩图",
  inpaint: "局部重绘",
  recolor: "智能改色",
  translate: "图片翻译",
  upscale: "高清放大",
  regenerate: "重新生成",
  enhance: "画质增强",
  scene: "场景替换",
  "text-removal": "文字消除",
};

function reasonLabel(reason: string): string {
  if (REASON_LABELS[reason]) return REASON_LABELS[reason];
  if (reason?.startsWith("video-")) return "生成视频";
  if (reason?.startsWith("refund:")) return "失败退款";
  return reason || "算力变动";
}

// ── Styles ────────────────────────────────────────────────────────────────────

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "12px 14px",
  borderRadius: 10,
  border: "1px solid rgba(255,255,255,0.12)",
  background: "rgba(255,255,255,0.05)",
  color: "#fff",
  fontSize: 15,
  outline: "none",
  boxSizing: "border-box",
  fontFamily: "'Noto Sans SC', 'PingFang SC', sans-serif",
  transition: "border-color 0.2s",
};

const readOnlyStyle: React.CSSProperties = {
  ...inputStyle,
  background: "rgba(255,255,255,0.03)",
  color: "rgba(255,255,255,0.5)",
  cursor: "not-allowed",
};

const labelStyle: React.CSSProperties = {
  fontSize: 13,
  color: "rgba(255,255,255,0.5)",
  marginBottom: 6,
  fontWeight: 500,
};

function formatDate(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatDateTime(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function UserCenterPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [nickname, setNickname] = useState("");

  // 头像：selectedAvatar 是「待保存」的选择（预设路径或上传后的 fal CDN URL）。
  // 空串表示用默认渐变头像。uploading 标记上传中（禁用交互）。
  const [selectedAvatar, setSelectedAvatar] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 使用明细
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [ledgerLoading, setLedgerLoading] = useState(true);

  // ── Fetch profile ────────────────────────────────────────────────────────
  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("/api/user/me");
        if (res.status === 401) {
          router.push("/login?redirect=/agent/userCenter");
          return;
        }
        if (res.ok) {
          const data = await res.json();
          setProfile(data);
          setNickname(data.nickname || "");
          setSelectedAvatar(data.avatarUrl || "");
        }
      } catch {
        setError("加载用户信息失败");
      }
      setLoading(false);
    }
    load();
  }, [router]);

  // ── Fetch 使用明细 ────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    fetch("/api/credits/ledger")
      .then((r) => (r.ok ? r.json() : { entries: [] }))
      .then((data) => {
        if (!cancelled) setLedger(Array.isArray(data.entries) ? data.entries : []);
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLedgerLoading(false); });
    return () => { cancelled = true; };
  }, []);

  // ── 上传自定义头像 ─────────────────────────────────────────────────────────
  // 复用 /api/upload（sharp 转 JPEG → 上传 fal 存储 → 返回 CDN URL）。
  // 拿到 URL 后只是「选中」，真正落库在「保存更改」时统一 PUT。
  const handleUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // 允许重复选同一文件再次触发 onChange
    if (e.target) e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("请选择图片文件");
      return;
    }
    setError("");
    setSuccess("");
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (res.ok && typeof data.url === "string" && data.url) {
        setSelectedAvatar(data.url);
      } else {
        setError(data.error ? "上传失败" : "上传失败，请重试");
      }
    } catch {
      setError("上传失败，请检查网络后重试");
    }
    setUploading(false);
  }, []);

  // ── Save（昵称 + 头像）─────────────────────────────────────────────────────
  const handleSave = useCallback(async () => {
    setError("");
    setSuccess("");
    if (!profile) return;
    if (nickname.trim().length > 50) {
      setError("昵称不能超过50个字符");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/user/me", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname: nickname.trim(), avatarUrl: selectedAvatar }),
      });
      const data = await res.json();
      if (res.ok) {
        setProfile(data);
        setNickname(data.nickname || "");
        setSelectedAvatar(data.avatarUrl || "");
        setSuccess("保存成功");
        setTimeout(() => setSuccess(""), 2500);
        // 通知侧栏（及其它监听者）头像已变，无需整页刷新即可同步。
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent(AVATAR_CHANGED_EVENT, { detail: { avatarUrl: data.avatarUrl || "" } }),
          );
        }
      } else {
        setError(data.error || "保存失败");
      }
    } catch {
      setError("网络异常，请稍后重试");
    }
    setSaving(false);
  }, [profile, nickname, selectedAvatar]);

  // ── Loading ─────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div style={{
        minHeight: "100dvh", background: "#0d0d1a",
        display: "flex", alignItems: "center", justifyContent: "center",
        color: "rgba(255,255,255,0.5)", fontSize: 15,
        fontFamily: "'Noto Sans SC', sans-serif",
      }}>
        加载中...
      </div>
    );
  }

  // ── Render ──────────────────────────────────────────────────────────────
  const initial = nickname?.charAt(0)?.toUpperCase()
    || profile?.phone?.slice(-1)
    || "U";

  return (
    <div style={{
      minHeight: "100dvh", background: "#0d0d1a",
      fontFamily: "'Noto Sans SC', 'PingFang SC', sans-serif",
      padding: "20px 20px 40px",
    }}>
      <div style={{ maxWidth: 560, margin: "0 auto" }}>
        {/* Back + Title */}
        <div style={{
          display: "flex", alignItems: "center", gap: 12,
          marginBottom: 24,
        }}>
          <button
            onClick={() => router.back()}
            style={{
              width: 36, height: 36, borderRadius: 10,
              border: "1px solid rgba(255,255,255,0.1)",
              background: "rgba(255,255,255,0.05)",
              color: "rgba(255,255,255,0.7)", cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 18,
            }}
          >
            ←
          </button>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: "#fff", margin: 0, letterSpacing: 1 }}>
            个人中心
          </h1>
        </div>

        {/* ── 算力余额卡片 ── */}
        <div style={{
          background: "linear-gradient(135deg, rgba(107,78,255,0.22), rgba(107,78,255,0.06))",
          border: "1px solid rgba(107,78,255,0.35)",
          borderRadius: 16,
          padding: "20px 24px",
          marginBottom: 16,
          display: "flex", alignItems: "center", justifyContent: "space-between",
        }}>
          <div>
            <div style={{ fontSize: 12, color: "rgba(255,255,255,0.55)", marginBottom: 4 }}>
              算力余额
            </div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
              <span style={{ fontSize: 13, color: "#9B6BFF" }}>✦</span>
              <span style={{ fontSize: 30, fontWeight: 800, color: "#fff", lineHeight: 1 }}>
                {profile?.credits ?? 0}
              </span>
            </div>
          </div>
          <button
            onClick={() => router.push("/agent/pricing")}
            style={{
              padding: "10px 20px", borderRadius: 12, border: "none",
              background: "linear-gradient(135deg, #6B4EFF, #9B6BFF)",
              color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer",
              fontFamily: "'Noto Sans SC', sans-serif",
              whiteSpace: "nowrap",
            }}
          >
            充值算力
          </button>
        </div>

        {/* ── 资料卡片 ── */}
        <div style={{
          background: "#111118",
          border: "1px solid rgba(255,255,255,0.08)",
          borderRadius: 16,
          padding: "32px",
          display: "flex", flexDirection: "column", gap: 24,
        }}>
          {/* ── Avatar 头像 ── */}
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16 }}>
            {/* 当前头像（大）—— 选中的头像 / 上传图，否则默认渐变 + 首字母 */}
            <div style={{
              width: 96, height: 96, borderRadius: "50%",
              position: "relative",
              background: selectedAvatar
                ? `center/cover no-repeat url(${selectedAvatar})`
                : "linear-gradient(135deg, #6B4EFF, #3B1F8C)",
              display: "flex", alignItems: "center", justifyContent: "center",
              border: "3px solid rgba(107,78,255,0.35)",
              overflow: "hidden",
            }}>
              {!selectedAvatar && (
                <span style={{ color: "#fff", fontSize: 34, fontWeight: 700 }}>
                  {initial}
                </span>
              )}
              {uploading && (
                <div style={{
                  position: "absolute", inset: 0,
                  background: "rgba(13,13,26,0.6)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 11, color: "#fff",
                }}>
                  上传中...
                </div>
              )}
            </div>

            {/* 预设头像网格（点击选择） */}
            <div style={{ width: "100%" }}>
              <div style={{ ...labelStyle, textAlign: "center" }}>选择头像</div>
              <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(4, 1fr)",
                gap: 12,
                marginTop: 4,
              }}>
                {PRESET_AVATARS.map((url) => {
                  const isSelected = selectedAvatar === url;
                  return (
                    <button
                      key={url}
                      type="button"
                      onClick={() => { setSelectedAvatar(url); setError(""); setSuccess(""); }}
                      aria-label="选择预设头像"
                      aria-pressed={isSelected}
                      style={{
                        position: "relative",
                        aspectRatio: "1 / 1",
                        width: "100%",
                        borderRadius: "50%",
                        padding: 0,
                        cursor: "pointer",
                        overflow: "hidden",
                        background: `center/cover no-repeat url(${url})`,
                        border: isSelected
                          ? "2px solid #6B4EFF"
                          : "2px solid rgba(255,255,255,0.1)",
                        boxShadow: isSelected ? "0 0 0 3px rgba(107,78,255,0.3)" : "none",
                        transition: "border-color 0.15s, box-shadow 0.15s",
                      }}
                    >
                      {isSelected && (
                        <span style={{
                          position: "absolute", right: 2, bottom: 2,
                          width: 18, height: 18, borderRadius: "50%",
                          background: "#6B4EFF", color: "#fff",
                          display: "flex", alignItems: "center", justifyContent: "center",
                          fontSize: 11, fontWeight: 700,
                          border: "2px solid #111118",
                        }}>
                          ✓
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 上传自定义头像 */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleUpload}
              style={{ display: "none" }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              style={{
                padding: "9px 18px",
                borderRadius: 10,
                border: "1px solid rgba(107,78,255,0.4)",
                background: "rgba(107,78,255,0.1)",
                color: "#9B6BFF",
                fontSize: 13, fontWeight: 600,
                cursor: uploading ? "default" : "pointer",
                opacity: uploading ? 0.6 : 1,
                fontFamily: "'Noto Sans SC', sans-serif",
                display: "flex", alignItems: "center", gap: 6,
              }}
            >
              <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
              {uploading ? "上传中..." : "上传头像"}
            </button>
          </div>

          {/* Nickname */}
          <div>
            <div style={labelStyle}>昵称</div>
            <input
              type="text"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="请输入昵称"
              maxLength={50}
              style={inputStyle}
            />
          </div>

          {/* Phone (readonly) */}
          <div>
            <div style={labelStyle}>手机号</div>
            <input
              type="text"
              value={profile?.phone || ""}
              readOnly
              style={readOnlyStyle}
            />
          </div>

          {/* 注册时间 (readonly) */}
          <div>
            <div style={labelStyle}>注册时间</div>
            <input
              type="text"
              value={formatDate(profile?.createdAt || "")}
              readOnly
              style={readOnlyStyle}
            />
          </div>

          {/* Submit */}
          {error && (
            <p style={{ fontSize: 13, color: "#ff6b6b", textAlign: "center", margin: 0 }}>{error}</p>
          )}
          {success && (
            <p style={{ fontSize: 13, color: "#4ade80", textAlign: "center", margin: 0 }}>{success}</p>
          )}
          <button
            onClick={handleSave}
            disabled={saving}
            style={{
              width: "100%", padding: "14px",
              borderRadius: 10, border: "none",
              background: saving
                ? "rgba(107,78,255,0.3)"
                : "linear-gradient(135deg, #6B4EFF, #9B6BFF)",
              color: "#fff", fontSize: 16, fontWeight: 700,
              cursor: saving ? "default" : "pointer",
              fontFamily: "'Noto Sans SC', sans-serif",
              transition: "opacity 0.2s",
            }}
          >
            {saving ? "保存中..." : "保存更改"}
          </button>
        </div>

        {/* ── 使用明细 ── */}
        <div style={{
          background: "#111118",
          border: "1px solid rgba(255,255,255,0.08)",
          borderRadius: 16,
          padding: "24px",
          marginTop: 16,
        }}>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 16 }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, color: "#fff", margin: 0 }}>使用明细</h2>
            <span style={{ fontSize: 12, color: "rgba(255,255,255,0.35)" }}>充值 / 扣费记录</span>
          </div>

          {ledgerLoading ? (
            <p style={{ fontSize: 13, color: "rgba(255,255,255,0.4)", textAlign: "center", padding: "20px 0", margin: 0 }}>
              加载中...
            </p>
          ) : ledger.length === 0 ? (
            <p style={{ fontSize: 13, color: "rgba(255,255,255,0.4)", textAlign: "center", padding: "28px 0", margin: 0 }}>
              暂无算力变动记录
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {ledger.map((e, i) => {
                const isIncome = e.delta > 0;
                return (
                  <div
                    key={e.id}
                    style={{
                      display: "flex", alignItems: "center", justifyContent: "space-between",
                      padding: "12px 0",
                      borderTop: i === 0 ? "none" : "1px solid rgba(255,255,255,0.06)",
                    }}
                  >
                    <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
                      <span style={{ fontSize: 14, color: "#fff", fontWeight: 500 }}>
                        {reasonLabel(e.reason)}
                      </span>
                      <span style={{ fontSize: 12, color: "rgba(255,255,255,0.4)" }}>
                        {formatDateTime(e.created_at)}
                      </span>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4, flexShrink: 0 }}>
                      <span style={{
                        fontSize: 15, fontWeight: 700,
                        color: isIncome ? "#4ade80" : "#9B6BFF",
                      }}>
                        {isIncome ? "+" : ""}{e.delta} 算力
                      </span>
                      <span style={{ fontSize: 11, color: "rgba(255,255,255,0.3)" }}>
                        余额 {e.balance_after}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Logout — shared logout() helper（与侧栏一致） */}
        <button
          onClick={() => logout(router)}
          style={{
            width: "100%", marginTop: 20, padding: "12px",
            borderRadius: 10, border: "1px solid rgba(255,80,80,0.15)",
            background: "rgba(255,80,80,0.06)",
            color: "#ff6b6b", fontSize: 14, fontWeight: 600,
            cursor: "pointer",
            fontFamily: "'Noto Sans SC', sans-serif",
            display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
          }}
        >
          <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
          退出登录
        </button>
      </div>
    </div>
  );
}
