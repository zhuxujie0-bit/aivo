# Contract: Admin Console V2 (LLM fallback · prompt templates · model health)

Branch: `feat/admin-backend-v2`
Author: api-dev
Status: ready for frontend wiring + code review

All three endpoints are **admin-only**. Every request must carry the admin cookie
(`engintel_admin=valid`); the handlers call `requireAdmin(req)` and return
`401 { error: "未授权" }` without it. Mutations (`PUT`) write an `admin_audit_log`
entry. No new env vars are required (optional tuning vars noted at the bottom).

> Security note: API keys are NEVER returned. Providers expose `hasKey: boolean`
> (whether the named env var is set) and `apiKeyEnv` (the env-var NAME), not the
> secret. The admin UI configures which env var holds each key, never the key.

---

## 1) LLM providers — `/api/admin/llm-config`

Ordered, OpenAI-compatible provider chain. `chatCompletionWithFallback` walks the
**enabled** providers by ascending `order` and fails over (network/5xx/missing-key
→ next; 4xx → next + distinct log). Lower `order` = tried first.

### GET → 200
```json
{
  "providers": [
    {
      "id": "deepseek",
      "label": "DeepSeek",
      "baseURL": "https://api.deepseek.com",
      "model": "deepseek-v4-pro",
      "apiKeyEnv": "OPENAI_API_KEY",
      "enabled": true,
      "order": 1,
      "hasKey": true
    }
  ]
}
```

### PUT — body replaces the ENTIRE list
Send the full ordered set. Any provider omitted from the array is deleted. `order`
is optional — if absent it is derived from array position (so drag-reorder = send
in new order). `apiKey`/`hasKey` on the objects are ignored (secrets never stored).

Request body:
```json
{
  "providers": [
    { "id": "deepseek", "label": "DeepSeek", "baseURL": "https://api.deepseek.com", "model": "deepseek-v4-pro", "apiKeyEnv": "OPENAI_API_KEY", "enabled": true },
    { "id": "ark",      "label": "火山 Ark",  "baseURL": "https://ark.cn-beijing.volces.com/api/v3", "model": "doubao-...", "apiKeyEnv": "ARK_API_KEY", "enabled": true }
  ]
}
```
Response → 200 `{ providers: [...] }` (same shape as GET, re-read after save).

Errors: `400 { error: "缺少 providers 数组" }` · `500 { error: "LLM 配置保存失败" }`.

### Field notes for Frontend
- `id` — stable string key (slug). Used as the table row key; keep it on edits.
- `baseURL` — OpenAI-compatible base; `""` means the SDK default (api.openai.com).
- `apiKeyEnv` — render as a small select/text ("which env var holds this key").
  `hasKey=false` → show a "key 未配置" warning chip (provider will be skipped).
- `enabled` — toggle. `order` — drag handle; you may also send it explicitly.

---

## 2) Prompt templates — `/api/admin/prompt-templates`

Code constants are the **defaults**; the store holds **overrides** that win when
present. Addressed by `{ type, platform, lang }`.

- `type`: `"platform-rule"` | `"market-rule"` | `"detail-format"`
- `platform`: platform name (platform-rule, e.g. `"小红书"`) OR market
  (`"China"` | `"Western"`) for market-rule / detail-format. `""` = not scoped.
- `lang`: reserved; `""` = default/all.

### GET → 200
```json
{
  "defaults": [
    { "type": "platform-rule", "platform": "小红书", "lang": "", "value": "Soft lifestyle aesthetic…", "label": "平台规则 · 小红书" },
    { "type": "market-rule",   "platform": "China",  "lang": "", "value": "Chinese e-commerce aesthetic…", "label": "市场规则 · 国内" },
    { "type": "detail-format", "platform": "China",  "lang": "", "value": "Chinese e-commerce 详情图 — 8 sections…", "label": "详情图结构 · 国内 (8 段)" }
  ],
  "overrides": [
    { "type": "platform-rule", "platform": "小红书", "lang": "", "value": "<operator's override text>" }
  ]
}
```
`defaults` is the editable catalog (render each with its `label`); `overrides` is
the subset the operator has customized. UI pattern: show default value greyed;
if an override exists for that key, show it as the active/edited value.

### PUT — body replaces the ENTIRE override set
Send only the entries that differ from default. Omitting an entry = revert to
default. Empty-string `value` is dropped server-side (= revert).
```json
{
  "overrides": [
    { "type": "platform-rule", "platform": "小红书", "lang": "", "value": "<new text>" }
  ]
}
```
Response → 200 `{ overrides: [...] }`.

Errors: `400 { error: "缺少 overrides 数组" }` · `500 { error: "模板保存失败" }`.

> Reconciliation: `getDefaultTemplates()` currently reads PLATFORM_RULES /
> MARKET_RULES / DETAIL_PAGE_FORMAT_* from code. When `fix/fallback-templates-zh`
> lands its exported zh/en structure, this is repointed in ONE function — the
> endpoint shape does not change.

---

## 3) Model health — `/api/admin/model-health`

Read-only liveness dashboard. **Incurs no generation cost.** Probes run in
parallel (`Promise.allSettled`), each <5s: LLM providers (1-token completion),
fal image (cheap authenticated REST ping, NOT a generation), video (Ark auth/
status GET, NOT a submit). Disabled/unconfigured backends report `ok:false` with
a reason rather than being omitted.

### GET → 200
```json
{
  "checks": [
    { "id": "deepseek",  "kind": "llm",       "ok": true,  "latencyMs": 412 },
    { "id": "fal-image", "kind": "fal-image", "ok": true,  "latencyMs": 233 },
    { "id": "ark-video", "kind": "video",     "ok": false, "latencyMs": 0, "error": "Ark disabled (ARK_VIDEO_ENABLED!=true or ARK_API_KEY unset)" }
  ]
}
```
- `kind`: `"llm"` | `"fal-image"` | `"video"`.
- `ok`: boolean. `error` present only when `ok:false`.
- `latencyMs`: round-trip ms (0 when skipped before any network call).

Errors: `500 { error: "健康探测失败" }` (probeAll is designed not to throw).

UI suggestion: green/red dot per row + latency; poll on demand (button) or every
~30s while the panel is open. `maxDuration=30` on the route.

---

## DB migration (do NOT run from this repo's agents)

`supabase/migrations/0013_admin_llm_v2.sql` — creates `llm_providers` +
`prompt_overrides` (idempotent; seeds DeepSeek as order 1). **Must be applied as/
owned-by the `engintel` DB role** (the migration ends with `ALTER TABLE … OWNER TO
engintel;` for both tables — known prod issue where postgres-owned tables cause
"permission denied" for the app user). Until applied, both data layers transparently
fall back to gitignored local JSON (`llm-providers.json`, `prompt-overrides.json`)
seeded with the same DeepSeek default, so dev works with no DB.

## Optional env (have sane defaults — no action needed)
- `LLM_PROVIDER_TIMEOUT_MS` — per-provider SDK timeout in the fallback chain (default 30000).
