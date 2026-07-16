"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Card,
  Table,
  Th,
  Td,
  PageTitle,
  Button,
  Input,
  Badge,
  Toast,
  TableSkeleton,
  EmptyState,
  ErrorState,
  MUTED,
  PURPLE_LITE,
  BORDER,
  FONT,
} from "@/components/Admin/ui";

type UseCase =
  | "ai-tool-image-edit"
  | "video-motion-control"
  | "digital-human-image"
  | "digital-human-lipsync"
  | "digital-human-voice"
  | "ai-clipping";
type Vendor = "openai" | "fal" | "volcengine" | "heygen";
type ModelPreset = Draft & { id: string };

interface MediaProvider {
  id: string;
  label: string;
  useCase: UseCase;
  provider: Vendor;
  model: string;
  baseURL: string;
  apiKeyEnv: string;
  enabled: boolean;
  order: number;
  hasKey: boolean;
}

type Draft = Pick<MediaProvider, "label" | "useCase" | "provider" | "model" | "baseURL" | "apiKeyEnv">;

const EMPTY_DRAFT: Draft = {
  label: "",
  useCase: "ai-tool-image-edit",
  provider: "fal",
  model: "",
  baseURL: "",
  apiKeyEnv: "FAL_KEY",
};

const USE_CASE_ORDER: UseCase[] = [
  "ai-tool-image-edit",
  "video-motion-control",
  "digital-human-image",
  "digital-human-lipsync",
  "digital-human-voice",
  "ai-clipping",
];

const USE_CASE_LABEL: Record<UseCase, string> = {
  "ai-tool-image-edit": "AI 工具箱 · 图片编辑",
  "video-motion-control": "爆款视频 · 运动复刻",
  "digital-human-image": "数字人 · 图片口播",
  "digital-human-lipsync": "数字人 · 视频对口型",
  "digital-human-voice": "数字人 · 声音克隆 / TTS",
  "ai-clipping": "AI 切片 · 长视频拆条",
};

const PROVIDER_LABEL: Record<Vendor, string> = {
  fal: "fal",
  openai: "OpenAI",
  volcengine: "火山方舟",
  heygen: "HeyGen",
};

const CUSTOM_PRESET = "__custom__";

const MODEL_PRESETS: ModelPreset[] = [
  {
    id: "seedream-v5-fal",
    label: "火山 Seedream 5.0 Pro",
    useCase: "ai-tool-image-edit",
    provider: "fal",
    model: "bytedance/seedream/v5/pro/edit",
    baseURL: "",
    apiKeyEnv: "FAL_KEY",
  },
  {
    id: "openai-gpt-image",
    label: "OpenAI GPT Image 编辑",
    useCase: "ai-tool-image-edit",
    provider: "openai",
    model: "gpt-image-2",
    baseURL: "https://api.openai.com/v1",
    apiKeyEnv: "OPENAI_IMAGE_API_KEY",
  },
  {
    id: "kling-v3-motion",
    label: "Kling 3.0 Motion Control",
    useCase: "video-motion-control",
    provider: "fal",
    model: "fal-ai/kling-video/v3/standard/motion-control",
    baseURL: "",
    apiKeyEnv: "FAL_KEY",
  },
  {
    id: "heygen-image-video",
    label: "HeyGen 图片数字人",
    useCase: "digital-human-image",
    provider: "heygen",
    model: "heygen-image",
    baseURL: "https://api.heygen.com",
    apiKeyEnv: "HEYGEN_API_KEY",
  },
  {
    id: "heygen-lipsync",
    label: "HeyGen 视频对口型",
    useCase: "digital-human-lipsync",
    provider: "heygen",
    model: "heygen-lipsync",
    baseURL: "https://api.heygen.com",
    apiKeyEnv: "HEYGEN_API_KEY",
  },
  {
    id: "heygen-voice",
    label: "HeyGen 声音克隆 / TTS",
    useCase: "digital-human-voice",
    provider: "heygen",
    model: "heygen-voice",
    baseURL: "https://api.heygen.com",
    apiKeyEnv: "HEYGEN_API_KEY",
  },
  {
    id: "heygen-ai-clipping",
    label: "HeyGen AI 切片",
    useCase: "ai-clipping",
    provider: "heygen",
    model: "heygen-clip",
    baseURL: "https://api.heygen.com",
    apiKeyEnv: "HEYGEN_API_KEY",
  },
];

export default function MediaProvidersPage() {
  const [providers, setProviders] = useState<MediaProvider[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [edits, setEdits] = useState<Record<string, Partial<MediaProvider>>>({});
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [toast, setToast] = useState<{ msg: string; kind: "ok" | "bad" }>({ msg: "", kind: "ok" });

  const showToast = (msg: string, kind: "ok" | "bad" = "ok") => {
    setToast({ msg, kind });
    setTimeout(() => setToast({ msg: "", kind }), 2200);
  };

  const load = useCallback(() => {
    setLoading(true);
    setError(false);
    fetch("/api/admin/media-providers")
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
        return res.json();
      })
      .then((data) => {
        const list: MediaProvider[] = Array.isArray(data?.providers) ? data.providers : [];
        setProviders(sortProviders(list));
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const merged = useMemo(
    () => providers.map((provider) => ({ ...provider, ...edits[provider.id] })),
    [providers, edits],
  );
  const dirty = Object.keys(edits).length > 0;

  const save = useCallback(async (next: MediaProvider[], okMsg: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/media-providers", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providers: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || "保存失败", "bad");
        return false;
      }
      const list: MediaProvider[] = Array.isArray(data?.providers) ? data.providers : next;
      setProviders(sortProviders(list));
      setEdits({});
      showToast(okMsg);
      return true;
    } catch {
      showToast("网络错误，保存失败", "bad");
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  const setEdit = (id: string, field: keyof MediaProvider, value: string | boolean) =>
    setEdits((state) => ({ ...state, [id]: { ...state[id], [field]: value } }));

  const applyModelPreset = (id: string, presetId: string) => {
    const preset = MODEL_PRESETS.find((item) => item.id === presetId);
    if (!preset) return;
    setEdits((state) => ({
      ...state,
      [id]: {
        ...state[id],
        label: preset.label,
        useCase: preset.useCase,
        provider: preset.provider,
        model: preset.model,
        baseURL: preset.baseURL,
        apiKeyEnv: preset.apiKeyEnv,
      },
    }));
  };

  const applyDraftModelPreset = (presetId: string) => {
    const preset = MODEL_PRESETS.find((item) => item.id === presetId);
    if (!preset) return;
    setDraft({ ...preset });
  };

  const saveRow = (id: string) => {
    const next = merged.map((provider, idx) => ({ ...provider, order: idx }));
    const current = next.find((provider) => provider.id === id);
    if (!current?.label.trim() || !current.model.trim()) {
      showToast("名称与模型不能为空", "bad");
      return;
    }
    save(next, "已保存");
  };

  const toggleEnabled = (id: string) => {
    const next = merged.map((provider, idx) =>
      provider.id === id ? { ...provider, enabled: !provider.enabled, order: idx } : { ...provider, order: idx },
    );
    save(next, "状态已更新");
  };

  const move = (id: string, dir: -1 | 1) => {
    const arr = merged.map((provider) => ({ ...provider }));
    const i = arr.findIndex((provider) => provider.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    arr.forEach((provider, idx) => {
      provider.order = idx;
    });
    save(arr, "顺序已更新");
  };

  const remove = (id: string) => {
    const next = merged.filter((provider) => provider.id !== id).map((provider, idx) => ({ ...provider, order: idx }));
    save(next, "已删除");
  };

  const addRow = () => {
    if (!draft.label.trim() || !draft.model.trim()) {
      showToast("名称与模型为必填", "bad");
      return;
    }
    const next: MediaProvider[] = [
      ...merged.map((provider, idx) => ({ ...provider, order: idx })),
      {
        id: `media_${Date.now().toString(36)}`,
        label: draft.label.trim(),
        useCase: draft.useCase,
        provider: draft.provider,
        model: draft.model.trim(),
        baseURL: draft.baseURL.trim(),
        apiKeyEnv: draft.apiKeyEnv.trim() || defaultKeyEnv(draft.provider),
        enabled: true,
        order: merged.length,
        hasKey: false,
      },
    ];
    save(next, "已新增").then((ok) => {
      if (ok) setDraft(EMPTY_DRAFT);
    });
  };

  return (
    <>
      <PageTitle
        title="AI 模型接入"
        subtitle="按业务模块配置模型：AI 工具箱默认 Seedream，爆款视频默认 Kling，数字人默认 HeyGen。密钥可填环境变量名，也可直接粘贴后台保存。"
        right={dirty ? <Badge kind="warn">有未保存改动</Badge> : null}
      />

      <Card style={{ marginBottom: 18 }}>
        {loading ? (
          <TableSkeleton rows={5} cols={8} />
        ) : error ? (
          <ErrorState onRetry={load} />
        ) : merged.length === 0 ? (
          <EmptyState title="暂无模型接入配置" hint="使用下方表单新增 Seedream / Kling / HeyGen 接入" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th style={{ width: 92 }}>组内优先级</Th>
                <Th>业务分组 / 能力</Th>
                <Th>模型预设</Th>
                <Th>接入通道</Th>
                <Th>模型 / 端点标识</Th>
                <Th>API Base URL</Th>
                <Th>密钥环境变量 / 已保存密钥</Th>
                <Th>状态</Th>
                <Th style={{ textAlign: "right" }}>操作</Th>
              </tr>
            </thead>
            <tbody>
              {merged.map((provider, idx) => (
                <tr key={provider.id}>
                  <Td>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span style={{ color: PURPLE_LITE, fontWeight: 700, fontSize: 12, width: 16 }}>{groupIndex(merged, provider)}</span>
                      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        <ArrowBtn label="上移" disabled={!canMoveWithinGroup(merged, idx, -1) || busy} onClick={() => move(provider.id, -1)}>▲</ArrowBtn>
                        <ArrowBtn label="下移" disabled={!canMoveWithinGroup(merged, idx, 1) || busy} onClick={() => move(provider.id, 1)}>▼</ArrowBtn>
                      </div>
                    </div>
                  </Td>
                  <Td>
                    <Select
                      value={provider.useCase}
                      onChange={(value) => setEdit(provider.id, "useCase", value)}
                      style={{ width: 184 }}
                    >
                      {USE_CASE_ORDER.map((useCase) => (
                        <option key={useCase} value={useCase}>{USE_CASE_LABEL[useCase]}</option>
                      ))}
                    </Select>
                  </Td>
                  <Td>
                    <ModelPresetPicker
                      value={presetIdForConfig(provider)}
                      onChange={(value) => applyModelPreset(provider.id, value)}
                      customLabel={provider.label}
                      style={{ width: 214 }}
                    />
                    {presetIdForConfig(provider) === CUSTOM_PRESET && (
                      <Input
                        value={provider.label}
                        onChange={(event) => setEdit(provider.id, "label", event.target.value)}
                        style={{ width: 214, marginTop: 6 }}
                        placeholder="自定义名称"
                      />
                    )}
                  </Td>
                  <Td>
                    <Select
                      value={provider.provider}
                      onChange={(value) => setEdit(provider.id, "provider", value)}
                      style={{ width: 104 }}
                    >
                      <option value="fal">{PROVIDER_LABEL.fal}</option>
                      <option value="openai">{PROVIDER_LABEL.openai}</option>
                      <option value="volcengine">{PROVIDER_LABEL.volcengine}</option>
                      <option value="heygen">{PROVIDER_LABEL.heygen}</option>
                    </Select>
                  </Td>
                  <Td>
                    <Input
                      value={provider.model}
                      onChange={(event) => setEdit(provider.id, "model", event.target.value)}
                      style={{ width: 230, fontFamily: "monospace", fontSize: 12 }}
                      placeholder="model id"
                    />
                  </Td>
                  <Td>
                    <Input
                      value={provider.baseURL}
                      onChange={(event) => setEdit(provider.id, "baseURL", event.target.value)}
                      style={{ width: 190, fontFamily: "monospace", fontSize: 12 }}
                      placeholder="可选"
                    />
                  </Td>
                  <Td>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      <Input
                        value={provider.apiKeyEnv}
                        onChange={(event) => setEdit(provider.id, "apiKeyEnv", event.target.value)}
                        style={{ width: 150, fontFamily: "monospace", fontSize: 12 }}
                        placeholder={defaultKeyEnv(provider.provider)}
                      />
                      {provider.hasKey ? <Badge kind="ok">已配置</Badge> : <Badge kind="warn">缺密钥</Badge>}
                    </div>
                  </Td>
                  <Td>{provider.enabled ? <Badge kind="ok">启用</Badge> : <Badge kind="muted">停用</Badge>}</Td>
                  <Td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    <div style={{ display: "inline-flex", gap: 6 }}>
                      {edits[provider.id] && <Button small onClick={() => saveRow(provider.id)} disabled={busy}>保存</Button>}
                      <Button
                        small
                        variant={provider.enabled ? "ghost" : "primary"}
                        onClick={() => toggleEnabled(provider.id)}
                        disabled={busy}
                      >
                        {provider.enabled ? "停用" : "启用"}
                      </Button>
                      <Button small variant="danger" onClick={() => remove(provider.id)} disabled={busy}>删除</Button>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}

        <p style={{ fontSize: 11, color: MUTED, margin: "14px 0 0" }}>
          Seedream 5.0 当前默认走 fal 托管的火山模型；Kling 运动复刻使用 fal 的 Kling Motion Control；数字人图片口播、对口型和声音克隆默认走 HeyGen。粘贴真实 key 后列表只显示掩码。
        </p>
      </Card>

      <Card>
        <h3 style={{ fontSize: 14, fontWeight: 700, color: "var(--et-text)", margin: "0 0 14px" }}>新增接入</h3>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end" }}>
          <DraftField label="业务分组 / 能力">
            <Select value={draft.useCase} onChange={(value) => setDraft((state) => ({ ...state, useCase: value as UseCase }))}>
              {USE_CASE_ORDER.map((useCase) => (
                <option key={useCase} value={useCase}>{USE_CASE_LABEL[useCase]}</option>
              ))}
            </Select>
          </DraftField>
          <DraftField label="接入通道">
            <Select
              value={draft.provider}
              onChange={(value) => setDraft((state) => ({ ...state, provider: value as Vendor, apiKeyEnv: defaultKeyEnv(value as Vendor) }))}
            >
              <option value="fal">{PROVIDER_LABEL.fal}</option>
              <option value="openai">{PROVIDER_LABEL.openai}</option>
              <option value="volcengine">{PROVIDER_LABEL.volcengine}</option>
              <option value="heygen">{PROVIDER_LABEL.heygen}</option>
            </Select>
          </DraftField>
          <DraftField label="模型预设 *">
            <ModelPresetPicker
              value={presetIdForConfig(draft)}
              onChange={applyDraftModelPreset}
              customLabel={draft.label || "自定义 / 手动填写"}
              style={{ width: 220 }}
            />
          </DraftField>
          {presetIdForConfig(draft) === CUSTOM_PRESET && (
            <DraftField label="名称 *">
              <Input value={draft.label} onChange={(event) => setDraft((state) => ({ ...state, label: event.target.value }))} placeholder="火山 Seedream 5.0 / HeyGen" style={{ width: 190 }} />
            </DraftField>
          )}
          <DraftField label="模型 / 端点标识 *">
            <Input value={draft.model} onChange={(event) => setDraft((state) => ({ ...state, model: event.target.value }))} placeholder="bytedance/seedream/v5/pro/edit" style={{ width: 260, fontFamily: "monospace", fontSize: 12 }} />
          </DraftField>
          <DraftField label="API Base URL">
            <Input value={draft.baseURL} onChange={(event) => setDraft((state) => ({ ...state, baseURL: event.target.value }))} placeholder="可选" style={{ width: 180, fontFamily: "monospace", fontSize: 12 }} />
          </DraftField>
          <DraftField label="密钥环境变量 / 已保存密钥">
            <Input value={draft.apiKeyEnv} onChange={(event) => setDraft((state) => ({ ...state, apiKeyEnv: event.target.value }))} placeholder="FAL_KEY" style={{ width: 140, fontFamily: "monospace", fontSize: 12 }} />
          </DraftField>
          <Button onClick={addRow} disabled={busy}>新增</Button>
        </div>
      </Card>

      <Toast msg={toast.msg} kind={toast.kind} />
    </>
  );
}

function sortProviders(list: MediaProvider[]): MediaProvider[] {
  return [...list].sort(
    (a, b) => USE_CASE_ORDER.indexOf(a.useCase) - USE_CASE_ORDER.indexOf(b.useCase) || (a.order ?? 0) - (b.order ?? 0),
  );
}

function groupIndex(list: MediaProvider[], provider: MediaProvider): number {
  return list.filter((item) => item.useCase === provider.useCase).findIndex((item) => item.id === provider.id) + 1;
}

function canMoveWithinGroup(list: MediaProvider[], index: number, dir: -1 | 1): boolean {
  const next = list[index + dir];
  return !!next && next.useCase === list[index]?.useCase;
}

function defaultKeyEnv(provider: Vendor): string {
  if (provider === "openai") return "OPENAI_IMAGE_API_KEY";
  if (provider === "volcengine") return "ARK_API_KEY";
  if (provider === "heygen") return "HEYGEN_API_KEY";
  return "FAL_KEY";
}

function presetIdForConfig(config: Pick<Draft, "useCase" | "provider" | "model">): string {
  return (
    MODEL_PRESETS.find(
      (preset) =>
        preset.useCase === config.useCase &&
        preset.provider === config.provider &&
        preset.model === config.model,
    )?.id || CUSTOM_PRESET
  );
}

function ModelPresetPicker({
  value,
  onChange,
  customLabel,
  style,
}: {
  value: string;
  onChange: (value: string) => void;
  customLabel: string;
  style?: React.CSSProperties;
}) {
  return (
    <Select value={value} onChange={onChange} style={style}>
      <option value={CUSTOM_PRESET}>{customLabel ? `自定义：${customLabel}` : "自定义 / 手动填写"}</option>
      {MODEL_PRESETS.map((preset) => (
        <option key={preset.id} value={preset.id}>
          {preset.label}
        </option>
      ))}
    </Select>
  );
}

function Select({
  children,
  value,
  onChange,
  style,
}: {
  children: React.ReactNode;
  value: string;
  onChange: (value: string) => void;
  style?: React.CSSProperties;
}) {
  return (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      style={{
        padding: "9px 12px",
        borderRadius: 10,
        background: "var(--et-surface-3)",
        border: BORDER,
        color: "var(--et-text)",
        fontSize: 13,
        fontFamily: FONT,
        outline: "none",
        ...style,
      }}
    >
      {children}
    </select>
  );
}

function ArrowBtn({ children, onClick, disabled, label }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      style={{
        width: 22,
        height: 16,
        lineHeight: "14px",
        fontSize: 9,
        borderRadius: 5,
        border: BORDER,
        background: "var(--et-surface-3)",
        color: disabled ? "var(--et-text-faint)" : PURPLE_LITE,
        cursor: disabled ? "not-allowed" : "pointer",
        fontFamily: FONT,
        padding: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {children}
    </button>
  );
}

function DraftField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
      <span style={{ fontSize: 11, color: MUTED, fontWeight: 600 }}>{label}</span>
      {children}
    </div>
  );
}
