"use client";

import { useEffect, useState } from "react";
import { useI18n, useTheme } from "@/components/uiPrefs";

interface ApiKeyModalProps {
  onClose: () => void;
  /** Fires the host's toast (Sidebar toast style). */
  onToast?: (msg: string) => void;
}

interface KeyMeta {
  exists: boolean;
  prefix: string | null;
  last4: string | null;
  createdAt: string | null;
}

interface GeneratedKey extends KeyMeta {
  key: string;
}

async function readApiResponse<T>(res: Response): Promise<T & { error?: string }> {
  const text = await res.text();
  if (!text) return {} as T & { error?: string };
  try {
    return JSON.parse(text) as T & { error?: string };
  } catch {
    throw new Error(`AIVO API request failed (${res.status})`);
  }
}

const MASK_DOTS = "••••••••••••";

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export default function ApiKeyModal({ onClose, onToast }: ApiKeyModalProps) {
  const { t } = useI18n();
  const { tokens } = useTheme();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<KeyMeta | null>(null);
  // Show-once pattern: the full key lives ONLY here, right after rotation,
  // and is gone once the modal closes. GET can never recover it.
  const [fullKey, setFullKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [rotating, setRotating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/api-key");
        const data = await readApiResponse<KeyMeta>(res);
        if (!res.ok) {
          throw new Error(
            typeof data?.error === "string"
              ? data.error
              : `AIVO API request failed (${res.status})`,
          );
        }
        if (!cancelled) setMeta(data);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : t("加载密钥信息失败，请重试", "Failed to load key info. Please retry."),
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function rotate() {
    if (rotating) return;
    setRotating(true);
    setError(null);
    try {
      const res = await fetch("/api/api-key/rotate", { method: "POST" });
      const data = await readApiResponse<GeneratedKey>(res);
      if (!res.ok) {
        throw new Error(
          typeof data?.error === "string"
            ? data.error
            : `AIVO API request failed (${res.status})`,
        );
      }
      setFullKey(data.key as string);
      setMeta({ exists: true, prefix: data.prefix, last4: data.last4, createdAt: data.createdAt });
      setConfirming(false);
      setCopied(false);
      onToast?.(t("新密钥已生成，请立即复制保存", "New key generated — copy and save it now"));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("生成密钥失败，请重试", "Key generation failed. Please retry."),
      );
    } finally {
      setRotating(false);
    }
  }

  async function handleCopy() {
    if (!fullKey) return;
    try {
      await navigator.clipboard.writeText(fullKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      onToast?.(t("已复制", "Copied"));
    } catch {
      setError(t("复制失败，请手动复制", "Copy failed — please copy manually"));
    }
  }

  const masked = meta?.exists
    ? `${meta.prefix ?? ""}${MASK_DOTS}${meta.last4 ?? ""}`
    : "";

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: tokens.overlay,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 500,
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        style={{
          position: "relative",
          width: "min(440px, 92vw)",
          background: tokens.card,
          borderRadius: 16,
          border: `1px solid ${tokens.borderAlpha(0.1)}`,
          padding: 24,
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        {/* Close */}
        <button
          onClick={onClose}
          aria-label={t("关闭", "Close")}
          style={{
            position: "absolute",
            top: 12,
            right: 14,
            background: "none",
            border: "none",
            color: tokens.textAlpha(0.5),
            cursor: "pointer",
            fontSize: 16,
            lineHeight: 1,
          }}
        >
          ×
        </button>

        {/* Title */}
        <div>
          <h2 style={{ fontSize: 16, fontWeight: 700, color: tokens.text, marginBottom: 4 }}>
            {t("API 密钥", "API Key")}
          </h2>
          <p style={{ fontSize: 12, color: tokens.textAlpha(0.45) }}>
            {t(
              "用于从你自己的服务器调用 AIVO 图片生成接口",
              "Used by your server to call the AIVO image generation API",
            )}
          </p>
        </div>

        {loading ? (
          <div style={{ fontSize: 13, color: tokens.textAlpha(0.5), padding: "16px 0" }}>
            {t("加载中…", "Loading…")}
          </div>
        ) : meta?.exists ? (
          <>
            {/* Key row */}
            <div
              style={{
                background: tokens.inset,
                border: "1px solid rgba(var(--et-accent-rgb),0.18)",
                borderRadius: 10,
                padding: "12px 14px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
              }}
            >
              <span
                style={{
                  fontFamily: "'SF Mono', Menlo, monospace",
                  fontSize: 13,
                  color: tokens.text,
                  letterSpacing: 0.5,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {masked}
              </span>
              {fullKey ? (
                <button
                  onClick={handleCopy}
                  style={{
                    flexShrink: 0,
                    borderRadius: 999,
                    background: tokens.accent,
                    color: "#fff",
                    fontSize: 12,
                    fontWeight: 600,
                    padding: "6px 14px",
                    border: "none",
                    cursor: "pointer",
                  }}
                >
                  {copied ? t("已复制 ✓", "Copied ✓") : t("复制", "Copy")}
                </button>
              ) : (
                <span style={{ flexShrink: 0, fontSize: 11, color: tokens.textAlpha(0.35) }}>
                  {t("仅在生成时可复制", "Copyable only at generation")}
                </span>
              )}
            </div>

            {/* Created date */}
            {meta.createdAt && (
              <div style={{ fontSize: 12, color: tokens.textAlpha(0.35), marginTop: -6 }}>
                {t("创建于", "Created on")} {formatDate(meta.createdAt)}
              </div>
            )}

            {/* Rotate / confirm */}
            {confirming ? (
              <div
                style={{
                  background: `${tokens.danger}14`,
                  border: `1px solid ${tokens.danger}4D`,
                  borderRadius: 10,
                  padding: 12,
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <p style={{ fontSize: 12, color: tokens.danger, lineHeight: 1.5 }}>
                  {t(
                    "重新生成后，旧密钥将立即失效，所有使用旧密钥的集成会中断。",
                    "After regeneration the old key is invalidated immediately and all integrations using it will break."
                  )}
                </p>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    onClick={rotate}
                    disabled={rotating}
                    style={{
                      borderRadius: 999,
                      background: tokens.danger,
                      color: "#fff",
                      fontSize: 12,
                      fontWeight: 600,
                      padding: "7px 16px",
                      border: "none",
                      cursor: rotating ? "wait" : "pointer",
                      opacity: rotating ? 0.7 : 1,
                    }}
                  >
                    {rotating ? t("生成中…", "Generating…") : t("确认重新生成", "Confirm Regenerate")}
                  </button>
                  <button
                    onClick={() => setConfirming(false)}
                    style={{
                      borderRadius: 999,
                      background: "transparent",
                      color: tokens.textAlpha(0.6),
                      fontSize: 12,
                      padding: "7px 16px",
                      border: `1px solid ${tokens.borderAlpha(0.15)}`,
                      cursor: "pointer",
                    }}
                  >
                    {t("取消", "Cancel")}
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <button
                  onClick={() => setConfirming(true)}
                  style={{
                    borderRadius: 999,
                    background: "transparent",
                    border: `1px solid ${tokens.danger}66`,
                    color: tokens.danger,
                    fontSize: 13,
                    padding: "8px 18px",
                    cursor: "pointer",
                  }}
                >
                  {t("重新生成", "Regenerate")}
                </button>
              </div>
            )}
          </>
        ) : (
          /* Empty state — no key yet */
          <div
            style={{
              background: tokens.inset,
              border: "1px solid rgba(var(--et-accent-rgb),0.18)",
              borderRadius: 10,
              padding: "24px 16px",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 12,
            }}
          >
            <span style={{ fontSize: 13, color: tokens.textAlpha(0.6) }}>
              {t("尚未生成 API 密钥", "No API key generated yet")}
            </span>
            <button
              onClick={rotate}
              disabled={rotating}
              style={{
                borderRadius: 999,
                background: tokens.accent,
                color: "#fff",
                fontSize: 13,
                fontWeight: 600,
                padding: "8px 22px",
                border: "none",
                cursor: rotating ? "wait" : "pointer",
                opacity: rotating ? 0.7 : 1,
              }}
            >
              {rotating ? t("生成中…", "Generating…") : t("生成密钥", "Generate Key")}
            </button>
          </div>
        )}

        {error && (
          <div style={{ fontSize: 12, color: tokens.danger }}>{error}</div>
        )}

        {/* Footer hint */}
        <p style={{ fontSize: 11, color: tokens.textAlpha(0.35), lineHeight: 1.5 }}>
          {t(
            "请只保存在服务端环境变量中，不要写入网页前端、提交到代码仓库或分享给他人。完整密钥仅在生成时显示一次。",
            "Store it only in a server-side environment variable. Never expose it in browser code, commit it, or share it. The full key is shown only once.",
          )}
        </p>
      </div>
    </div>
  );
}
