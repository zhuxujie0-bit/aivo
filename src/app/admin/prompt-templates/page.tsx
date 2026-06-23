"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Card, PageTitle, Button, Badge, Toast,
  TableSkeleton, EmptyState, ErrorState,
  MUTED, MUTED_2, PURPLE, PURPLE_LITE, BG, BORDER, FONT,
} from "@/components/Admin/ui";

// ── /admin/prompt-templates ──────────────────────────────────────────────────
// 后台「兜底提示词」。与后端契约（.team/contracts/admin-v2.md §2）对齐：
//   GET  → { defaults, overrides }
//          • defaults  = 可编辑目录（代码常量），每项 { type, platform, lang, value, label }
//          • overrides = 运营已自定义的子集，每项 { type, platform, lang, value }
//          二者皆以 { type, platform, lang } 寻址。
//   PUT  body { overrides:[...] } → 整表替换 overrides（仅传与默认不同的项；清空=恢复默认）。

type TemplateType = "platform-rule" | "market-rule" | "detail-format";

interface DefaultTemplate {
  type: TemplateType;
  platform: string; // 平台名 / 市场名（China|Western）/ ""
  lang: string;      // 预留；"" = 默认
  value: string;     // 代码默认值（基线）
  label: string;     // 人类可读标签（"平台规则 · 小红书"）
}

interface TemplateOverride {
  type: TemplateType;
  platform: string;
  lang: string;
  value: string;
}

// 与后端 keyStr 一致：""/"*" 归一，地址 = type::platform::lang。
const keyOf = (k: { type: string; platform: string; lang: string }): string => {
  const platform = k.platform && k.platform !== "*" ? k.platform : "";
  const lang = k.lang && k.lang !== "*" ? k.lang : "";
  return `${k.type}::${platform}::${lang}`;
};

const TYPE_LABEL: Record<TemplateType, string> = {
  "platform-rule": "平台规则",
  "market-rule": "市场规则",
  "detail-format": "详情图结构",
};
const TYPE_ORDER: TemplateType[] = ["platform-rule", "market-rule", "detail-format"];

const isType = (t: unknown): t is TemplateType =>
  t === "platform-rule" || t === "market-rule" || t === "detail-format";

// 宽松解析：字段缺失时降级，保证不崩。
function parseDefaults(raw: unknown): DefaultTemplate[] {
  const arr = Array.isArray((raw as { defaults?: unknown })?.defaults)
    ? (raw as { defaults: unknown[] }).defaults
    : [];
  return arr
    .map((d) => {
      const o = (d ?? {}) as Record<string, unknown>;
      if (!isType(o.type)) return null;
      return {
        type: o.type,
        platform: typeof o.platform === "string" ? o.platform : "",
        lang: typeof o.lang === "string" ? o.lang : "",
        value: typeof o.value === "string" ? o.value : "",
        label:
          typeof o.label === "string" && o.label
            ? o.label
            : `${TYPE_LABEL[o.type]}${o.platform ? ` · ${String(o.platform)}` : ""}`,
      } as DefaultTemplate;
    })
    .filter((d): d is DefaultTemplate => d !== null);
}

function parseOverrides(raw: unknown): TemplateOverride[] {
  const arr = Array.isArray((raw as { overrides?: unknown })?.overrides)
    ? (raw as { overrides: unknown[] }).overrides
    : [];
  return arr
    .map((d) => {
      const o = (d ?? {}) as Record<string, unknown>;
      if (!isType(o.type)) return null;
      const value = typeof o.value === "string" ? o.value : "";
      if (!value.trim()) return null; // 空 override = 无意义，丢弃
      return {
        type: o.type,
        platform: typeof o.platform === "string" ? o.platform : "",
        lang: typeof o.lang === "string" ? o.lang : "",
        value,
      } as TemplateOverride;
    })
    .filter((o): o is TemplateOverride => o !== null);
}

export default function PromptTemplatesPage() {
  const [defaults, setDefaults] = useState<DefaultTemplate[]>([]);
  // overrides / drafts 均以 keyOf 寻址。
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [notReady, setNotReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; kind: "ok" | "bad" }>({ msg: "", kind: "ok" });

  const showToast = (msg: string, kind: "ok" | "bad" = "ok") => {
    setToast({ msg, kind });
    setTimeout(() => setToast({ msg: "", kind }), 2200);
  };

  const load = useCallback(() => {
    setLoading(true);
    setError(false);
    setNotReady(false);
    fetch("/api/admin/prompt-templates")
      .then((r) => {
        if (r.status === 404 || r.status === 501) { setNotReady(true); return null; }
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then((d) => {
        if (!d) { setDefaults([]); setOverrides({}); return; }
        const defs = parseDefaults(d);
        const ovr = parseOverrides(d);
        const ovrMap: Record<string, string> = {};
        for (const o of ovr) ovrMap[keyOf(o)] = o.value;
        setDefaults(defs);
        setOverrides(ovrMap);
        setDrafts({});
        setActiveKey((prev) =>
          prev && defs.some((t) => keyOf(t) === prev) ? prev : (defs[0] ? keyOf(defs[0]) : null)
        );
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  // 某项当前生效值（草稿 > override > ""）。"" 表示无 override → 运行时回退默认。
  const effectiveValue = useCallback(
    (k: string): string => (k in drafts ? drafts[k] : (overrides[k] ?? "")),
    [drafts, overrides]
  );

  // 是否被自定义（生效值非空 = 存在 override，与默认无关地标记）。
  const isCustomized = useCallback(
    (k: string): boolean => effectiveValue(k).trim().length > 0,
    [effectiveValue]
  );

  // 某项是否有未保存改动（草稿与已保存 override 不同）。
  const isDirty = useCallback(
    (k: string): boolean => k in drafts && drafts[k] !== (overrides[k] ?? ""),
    [drafts, overrides]
  );

  const dirtyKeys = useMemo(
    () => defaults.map(keyOf).filter((k) => isDirty(k)),
    [defaults, isDirty]
  );

  // 左栏分组：按 type（平台规则 / 市场规则 / 详情图结构）。
  const groups = useMemo(() => {
    const byType = new Map<TemplateType, DefaultTemplate[]>();
    for (const d of defaults) {
      if (!byType.has(d.type)) byType.set(d.type, []);
      byType.get(d.type)!.push(d);
    }
    return TYPE_ORDER.filter((t) => byType.has(t)).map((t) => [t, byType.get(t)!] as const);
  }, [defaults]);

  const active = defaults.find((d) => keyOf(d) === activeKey) || null;

  const setField = (k: string, value: string) => {
    setDrafts((s) => ({ ...s, [k]: value }));
  };

  // 取消单项改动（丢弃草稿，回到已保存 override / 默认）。
  const revertDraft = (k: string) => {
    setDrafts((s) => {
      if (!(k in s)) return s;
      const c = { ...s }; delete c[k]; return c;
    });
  };

  // 清空当前项（设草稿为 ""，保存后即恢复默认）。
  const clearActive = (k: string) => setField(k, "");

  // 构造要 PUT 的 override 集合：对每个 default 取生效值，仅保留
  // 与默认不同且非空的项（空 = 恢复默认，由后端丢弃）。
  const buildOverridePayload = useCallback((): TemplateOverride[] => {
    const out: TemplateOverride[] = [];
    for (const d of defaults) {
      const k = keyOf(d);
      const v = effectiveValue(k).trim();
      if (!v || v === d.value.trim()) continue; // 空或与默认相同 → 不发送（=默认）
      out.push({ type: d.type, platform: d.platform, lang: d.lang, value: effectiveValue(k) });
    }
    return out;
  }, [defaults, effectiveValue]);

  // PUT 全量 override；成功后用服务端回写更新基线并清空草稿。
  const persist = useCallback(async (okMsg: string) => {
    setBusy(true);
    try {
      const payload = buildOverridePayload();
      const res = await fetch("/api/admin/prompt-templates", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ overrides: payload }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d?.error || (res.status === 404 ? "后端未就绪，无法保存" : "保存失败"), "bad");
        return;
      }
      // 以服务端回写（若有）为准更新 overrides 基线，并清掉草稿。
      const ovr = Array.isArray(d?.overrides) ? parseOverrides(d) : payload;
      const ovrMap: Record<string, string> = {};
      for (const o of ovr) ovrMap[keyOf(o)] = o.value;
      setOverrides(ovrMap);
      setDrafts({});
      showToast(okMsg);
    } catch {
      showToast("网络错误，保存失败", "bad");
    } finally {
      setBusy(false);
    }
  }, [buildOverridePayload]);

  const saveAll = () => {
    if (dirtyKeys.length === 0) { showToast("没有改动", "bad"); return; }
    persist(`已保存 ${dirtyKeys.length} 项`);
  };
  const saveActive = () => {
    if (!active || !isDirty(keyOf(active))) return;
    persist("已保存");
  };

  return (
    <>
      <PageTitle
        title="兜底提示词管理"
        subtitle="维护各平台规则、国内/海外市场规则与详情图结构的兜底文案。AI 优化失败或留空时即用此处模板；未自定义的条目走代码默认值。"
        right={
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {dirtyKeys.length > 0 && <Badge kind="warn">{dirtyKeys.length} 项未保存</Badge>}
            <Button onClick={saveAll} disabled={busy || dirtyKeys.length === 0}>全部保存</Button>
          </div>
        }
      />

      {loading ? (
        <Card><TableSkeleton rows={6} cols={2} /></Card>
      ) : error ? (
        <Card><ErrorState onRetry={load} /></Card>
      ) : notReady ? (
        <Card>
          <EmptyState
            icon="⏳"
            title="后端未就绪"
            hint="兜底提示词接口尚未上线（feat/admin-backend-v2 合并后生效）。界面已就位，合并后即可读写。"
          />
        </Card>
      ) : defaults.length === 0 ? (
        <Card><EmptyState title="暂无可配置模板" hint="后端返回的 defaults 为空，合并后将载入各平台 / 市场 / 详情图模板。" /></Card>
      ) : (
        <div style={{ display: "flex", gap: 18, alignItems: "flex-start", flexWrap: "wrap" }}>
          {/* 左栏：按 type 分组 */}
          <Card style={{ width: 280, flexShrink: 0, padding: 12, maxHeight: 640, overflowY: "auto" }}>
            {groups.map(([type, items]) => (
              <div key={type} style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: 0.4, padding: "0 8px 8px" }}>
                  {TYPE_LABEL[type]}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {items.map((t) => {
                    const k = keyOf(t);
                    const on = k === activeKey;
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setActiveKey(k)}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          padding: "9px 10px",
                          borderRadius: 9,
                          fontSize: 13,
                          fontWeight: 600,
                          textAlign: "left",
                          color: on ? "var(--et-text)" : "var(--et-text-muted)",
                          background: on ? "var(--et-surface-2)" : "transparent",
                          border: on ? "1px solid var(--et-border-strong)" : "1px solid transparent",
                          cursor: "pointer",
                          fontFamily: FONT,
                        }}
                      >
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {t.platform || t.label}
                        </span>
                        <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexShrink: 0 }}>
                          {isDirty(k) && <span title="未保存" style={{ width: 6, height: 6, borderRadius: "50%", background: "#ffb020" }} />}
                          <span style={{ fontSize: 10, fontWeight: 600, color: isCustomized(k) ? PURPLE_LITE : MUTED_2 }}>
                            {isCustomized(k) ? "已改" : "默认"}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </Card>

          {/* 右栏：基线（默认，灰显只读）+ 可编辑 override */}
          <Card style={{ flex: 1, minWidth: 320 }}>
            {active ? (
              <ActiveEditor
                tpl={active}
                activeKey={keyOf(active)}
                override={overrides[keyOf(active)]}
                value={effectiveValue(keyOf(active))}
                dirty={isDirty(keyOf(active))}
                customized={isCustomized(keyOf(active))}
                busy={busy}
                onChange={(v) => setField(keyOf(active), v)}
                onClear={() => clearActive(keyOf(active))}
                onRevert={() => revertDraft(keyOf(active))}
                onSave={saveActive}
              />
            ) : (
              <EmptyState title="请选择左侧条目" hint="从左栏选择一个模板以查看默认值并编辑覆盖文案" />
            )}
          </Card>
        </div>
      )}

      <Toast msg={toast.msg} kind={toast.kind} />
    </>
  );
}

function ActiveEditor({
  tpl, activeKey, override, value, dirty, customized, busy,
  onChange, onClear, onRevert, onSave,
}: {
  tpl: DefaultTemplate;
  activeKey: string;
  override: string | undefined;
  value: string;
  dirty: boolean;
  customized: boolean;
  busy: boolean;
  onChange: (v: string) => void;
  onClear: () => void;
  onRevert: () => void;
  onSave: () => void;
}) {
  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
        <div>
          <h3 style={{ fontSize: 16, fontWeight: 700, color: "var(--et-text)", margin: 0 }}>{tpl.label}</h3>
          <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            <Badge kind="muted">{TYPE_LABEL[tpl.type]}</Badge>
            {tpl.platform && <Badge kind="muted">{tpl.platform}</Badge>}
            {customized ? <Badge kind="ok">已覆盖</Badge> : <Badge kind="muted">用默认</Badge>}
            {dirty && <Badge kind="warn">未保存</Badge>}
          </div>
        </div>
        <Button onClick={onSave} disabled={busy || !dirty}>保存</Button>
      </div>

      {/* 基线：代码默认值，灰显只读 */}
      <FieldLabel>默认值（代码内置 · 只读基线）</FieldLabel>
      <div
        style={{
          width: "100%",
          maxHeight: 180,
          overflowY: "auto",
          padding: "12px 14px",
          borderRadius: 12,
          background: "var(--et-bg-deep)",
          border: BORDER,
          color: MUTED,
          fontSize: 12.5,
          lineHeight: 1.7,
          fontFamily: FONT,
          whiteSpace: "pre-wrap",
          boxSizing: "border-box",
        }}
      >
        {tpl.value || <span style={{ color: MUTED_2 }}>（默认值为空）</span>}
      </div>

      <div style={{ height: 18 }} />

      {/* 覆盖：可编辑 */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 8 }}>
        <FieldLabelInline>覆盖文案（自定义 · 留空则恢复默认）</FieldLabelInline>
        <div style={{ display: "flex", gap: 8 }}>
          {dirty && <Button small variant="ghost" onClick={onRevert} disabled={busy}>撤销改动</Button>}
          {value.trim().length > 0 && <Button small variant="ghost" onClick={onClear} disabled={busy}>清空恢复默认</Button>}
        </div>
      </div>
      <PromptArea
        key={activeKey}
        value={value}
        onChange={onChange}
        placeholder="留空 = 使用上方默认值。填写后将覆盖该场景的兜底文案。"
      />

      <p style={{ fontSize: 11, color: MUTED, margin: "14px 0 0" }}>
        {override !== undefined && !dirty
          ? "当前生效的是上方覆盖文案。清空并保存即可恢复到代码默认值。"
          : "未填写时该条目走代码默认值（上方灰色基线）。保存仅提交与默认不同的条目。"}
      </p>
    </>
  );
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <div style={{ fontSize: 12, fontWeight: 600, color: "var(--et-text-muted)", marginBottom: 8 }}>{children}</div>;
}
function FieldLabelInline({ children }: { children: React.ReactNode }) {
  return <div style={{ fontSize: 12, fontWeight: 600, color: "var(--et-text-muted)" }}>{children}</div>;
}

function PromptArea({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      spellCheck={false}
      style={{
        width: "100%",
        minHeight: 160,
        resize: "vertical",
        padding: "12px 14px",
        borderRadius: 12,
        background: "var(--et-surface-3)",
        border: BORDER,
        color: "var(--et-text)",
        fontSize: 13,
        lineHeight: 1.7,
        fontFamily: FONT,
        outline: "none",
        boxSizing: "border-box",
      }}
      onFocus={(e) => { e.currentTarget.style.border = `1px solid ${PURPLE}`; }}
      onBlur={(e) => { e.currentTarget.style.border = BORDER; }}
    />
  );
}
