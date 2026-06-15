# Design Spec — 我的资产 filter, 新建项目, API key modal, hamburger menu, i18n, light mode

**Author:** graphic-designer · **Date:** 2026-06-11 · **Branch:** `feat/assets-menu-i18n`
**Implementer:** @frontend-dev (features 1–6 UI) · @api-dev (feature 3 key endpoints — contract needed first)
**Scope note:** Feature 6 (light theme) is an **explicitly Winston-approved brand exception**. Everything else stays inside the locked palette. No dark-mode value changes anywhere.

Baseline files read for this spec:

- `src/app/agent/asset/page.tsx` — 我的资产 page (filter pill at lines 90–108, 新建项目 card at lines 118–143)
- `src/components/Sidebar.tsx` — API button (lines 335–341), hamburger (lines 343–351), user-menu popover pattern (lines 262–298), toast pattern (lines 355–374)
- `src/components/VersionModal.tsx` — canonical modal pattern (overlay + card)
- `src/app/agent/inspiration/page.tsx` — `DropdownPill` popover pattern (lines 298–480)
- `src/app/globals.css` — body bg `#060612`, scrollbar colors, `.card` / `.pill` helpers
- `src/lib/supabase-generations.ts` — `Generation.created_at: string` (ISO) exists; sort is already `created_at desc`

---

## 1. 我的资产 — 时间筛选 dropdown

**Current state:** the 时间筛选 pill (asset page lines 90–108) renders but has no `onClick` behavior.

**Behavior**

- Clicking the pill toggles a dropdown popover anchored below it (`position: absolute; top: calc(100% + 7px); left: 0`).
- Options, in order: `全部` (default) / `今天` / `最近7天` / `最近30天`.
- Filtering predicate on `Generation.created_at` (and project `created_at` once real projects exist):
  - 今天 — `created_at >= ` local midnight today
  - 最近7天 — `created_at >= now − 7 × 24h`
  - 最近30天 — `created_at >= now − 30 × 24h`
  - 全部 — no predicate
- Combines with the existing name search (AND). The `X 条` counter (line 109–111) reflects the combined filtered count.
- Clicking outside closes the dropdown (same pattern as `openDropdown` close-on-document-click in inspiration page lines 1076–1085).

**Visual — trigger pill (match existing pill exactly, add active state)**

- Inactive (i.e. 全部 selected): exactly the current style — bg `#1a1a2e`, border `1px solid rgba(255,255,255,0.08)`, radius `999`, color `rgba(255,255,255,0.6)`, fontSize `13`, padding `8px 14px`.
- Active (any non-全部 option): border `1px solid rgba(107,78,255,0.55)`, bg `rgba(107,78,255,0.14)`, color `#c4b5ff`, and label becomes the option text (e.g. `最近7天`) with a `5px` round dot `#9B6BFF` to its left — mirrors `DropdownPill` trigger active state (inspiration page lines 344–364).
- Keep the funnel SVG icon; add an 8px chevron after the label that rotates 180° when open (`transition: transform 0.14s ease`).

**Visual — popover (copy `DropdownPill` popover, inspiration page lines 384–448)**

- Container: bg `#181826`, border `1px solid rgba(255,255,255,0.1)`, radius `10`, minWidth `168`, boxShadow `0 12px 40px rgba(0,0,0,0.7), 0 0 0 1px rgba(107,78,255,0.1)` (shadow flipped downward since this opens below), zIndex `310`.
- Option rows: padding `8px 12px`, fontSize `12`, row divider `1px solid rgba(255,255,255,0.04)`.
- Active row: bg `rgba(107,78,255,0.14)`, color `#c4b5ff`. Inactive row: color `rgba(255,255,255,0.72)`, hover bg `rgba(255,255,255,0.04)`.

---

## 2. 新建项目 card — navigation + hover affordance

**Current state:** the card **already navigates** (`router.push("/agent/inspiration")`, asset page line 120) and already swaps border color on hover. Keep both; layer on a fuller hover affordance so it reads as the primary action on an otherwise empty page.

**Hover state (all transitions `0.2s ease`)**

| Property | Rest | Hover |
|---|---|---|
| Border | `1px dashed rgba(255,255,255,0.15)` | `1px dashed rgba(107,78,255,0.5)` (existing) |
| Card bg | `#1a1a2e` | `#1a1a2e` + overlay tint `rgba(107,78,255,0.05)` |
| Plus-circle bg | `rgba(107,78,255,0.15)` | `rgba(107,78,255,0.28)` |
| Plus icon stroke | `#9B6BFF` | `#9B6BFF` (unchanged) |
| Label `新建项目` | `rgba(255,255,255,0.5)` | `rgba(255,255,255,0.85)` |
| Transform | none | `translateY(-2px)` |
| Shadow | none | `0 6px 20px rgba(107,78,255,0.15)` |

Cursor stays `pointer`. No layout shift other than the 2px lift.

---

## 3. API key modal (sidebar "API" button)

**Current state:** the API label (Sidebar lines 335–341) fires a "coming soon" toast. Replace with a modal.

**Dependency:** @api-dev must publish `.team/contracts/api-key.md` first (GET current key metadata + POST rotate). Until then frontend-dev may wire the modal to a mocked shape: `{ keyPrefix: "ek_live_", last4: "Ab3K", createdAt: ISOString }`. The full key is shown only via the copy action response — never stored in component state longer than needed.

**Structure (match `VersionModal.tsx` overlay/card pattern)**

- Overlay: `position: fixed; inset: 0; background: rgba(0,0,0,0.7); zIndex: 500`, centered flex; click outside closes.
- Card: width `min(440px, 92vw)`, bg `#1a1a2e`, radius `16`, border `1px solid rgba(255,255,255,0.1)`, padding `24`.
- Close `×` button top-right: `rgba(255,255,255,0.5)`, fontSize `16`.

**Content top→bottom**

1. Title `API 密钥` — fontSize `16`, weight `700`, `#fff`. Subtitle line `用于以编程方式调用 ENGINTEL 生成接口` — fontSize `12`, `rgba(255,255,255,0.45)`.
2. **Key row** — bg `#14142a`, border `1px solid rgba(107,78,255,0.18)`, radius `10`, padding `12px 14px`, flex row:
   - Masked key in monospace (`"SF Mono", Menlo, monospace`), fontSize `13`, `#fff`, letterSpacing `0.5`: `ek_live_••••••••••••Ab3K` (real prefix + 12 bullet dots + real last 4).
   - **复制** button right-aligned: pill radius `999`, bg `#6B4EFF`, `#fff`, fontSize `12`, weight `600`, padding `6px 14px`; hover bg `#7D63FF` (existing gradient endpoint family — same hue, no new color: this is `#6B4EFF` lightened along the existing `#6B4EFF→#9B6BFF` gradient axis). On click: copy full key, button text flips to `已复制 ✓` for 2s, and fire the existing sidebar toast style (`#1a1a2e`, border `rgba(107,78,255,0.3)`).
3. Created line — `创建于 2026-06-11` — fontSize `12`, `rgba(255,255,255,0.35)`, marginTop `8`.
4. **重新生成** (rotate) — ghost danger button: transparent bg, border `1px solid rgba(255,107,107,0.4)`, color `#ff6b6b` (existing logout red, Sidebar line 283), radius `999`, fontSize `13`, padding `8px 18px`.
   - **Two-step confirm, inline (no nested modal):** first click swaps the row to a warning block — bg `rgba(255,107,107,0.08)`, border `1px solid rgba(255,107,107,0.3)`, radius `10`, padding `12`; text `重新生成后，旧密钥将立即失效，所有使用旧密钥的集成会中断。` fontSize `12`, color `#ff6b6b`; two buttons: `确认重新生成` (solid `#ff6b6b` bg, `#fff` text) and `取消` (ghost, `rgba(255,255,255,0.6)`). After confirm: new masked key renders, toast `新密钥已生成，请立即复制保存`.
5. Usage hint footer — fontSize `11`, `rgba(255,255,255,0.35)`, lineHeight `1.5`: `请妥善保管密钥，不要提交到代码仓库或分享给他人。完整密钥仅在复制时可见。`

---

## 4. Hamburger menu popover (sidebar bottom)

**Current state:** hamburger SVG (Sidebar lines 343–351) fires a toast. Replace with a popover; reuse the user-menu popover pattern (Sidebar lines 262–298).

**Container**

- `position: fixed; bottom: 16px; left: 95px` (clears the 85px sidebar like the user menu), bg `#1a1a2e`, border `1px solid rgba(255,255,255,0.1)`, radius `12`, padding `6px 0`, minWidth `208`, zIndex `200`, boxShadow `0 8px 24px rgba(0,0,0,0.5)`.
- Same full-screen invisible click-catcher to close (Sidebar lines 134–139). Only one of user-menu / hamburger popover open at a time.

**Rows, top→bottom** — each row: flex, gap `10`, padding `10px 16px`, fontSize `13`, color `rgba(255,255,255,0.75)`, icon `16×16` stroke `rgba(255,255,255,0.5)`, cursor pointer. Hover: bg `rgba(255,255,255,0.05)`, color `#fff`, icon stroke `rgba(255,255,255,0.8)`.

1. **Theme toggle** — icon: moon (in dark mode) / sun (in light mode); label: `浅色模式` when dark is active (i.e. label names the mode you switch TO), `深色模式` when light is active. Click toggles theme (see §6), popover stays open so the user sees the flip.
2. **语言** — globe icon, label `语言`, current value right-aligned in `rgba(255,255,255,0.4)` fontSize `12` (`中文` or `English`) + 8px chevron-right. Click expands an inline sub-section (indented 42px) with two rows `简体中文` / `English` — active row shows a `✓` checkmark in `#6B4EFF` on the right and label color `#c4b5ff`, weight `600`; inactive label `rgba(255,255,255,0.6)`. (Behavior in §5.)
3. **联系客服** — headset/chat icon. Click opens the existing customer-service QR popup (`setShowQR(true)`, Sidebar lines 377–430) and closes this popover.
4. **用户指南** — book icon. Click opens guide link in new tab (target URL TBD by Winston; until then show existing-style toast `用户指南即将上线`).
5. Divider: `1px solid rgba(255,255,255,0.06)`, margin `6px 0`.
6. Footer line (not hoverable, not clickable as a row): `粤ICP备2023093796号-3` — fontSize `10`, color `rgba(255,255,255,0.25)`, padding `8px 16px 10px`, textAlign left. (Optionally an `<a>` to `https://beian.miit.gov.cn` in the same muted color, no underline.)

---

## 5. Language selector behavior (中文 / English)

- **Mechanism (recommendation to frontend-dev):** a small dictionary module `src/lib/i18n.ts` exporting `zh` / `en` key maps + a React context (`LanguageProvider` in `src/app/agent/layout.tsx` or root layout) exposing `lang` and `t(key)`. All user-facing strings in `Sidebar`, asset page, modals, and progressively other `/agent/*` pages route through `t()`. Marketing/landing pages are out of scope for this pass.
- **Persistence:** `localStorage` key `engintel_lang` (`"zh" | "en"`); default `zh`. Read once on mount; no flash handling needed beyond defaulting to zh.
- **Switch is instant** — pure re-render, no reload, no route change.
- **Active indication:** in the hamburger language sub-section, the active row gets (a) `✓` checkmark `#6B4EFF` right-aligned, (b) label `#c4b5ff` weight `600`; and the collapsed 语言 row always shows the current value (`中文` / `English`) right-aligned. This is the single source of truth for "which language am I in" — no flags, no toggles elsewhere.
- **Copy parity rule:** every zh key must have an en value at ship time; missing en keys fall back to zh (never render raw key names).
- Number/date formats stay unchanged (counts like `8 条` become `8 items` in English).

---

## 6. Light theme — exact token mapping (BRAND EXCEPTION, Winston-approved)

**Rules:** primary purple `#6B4EFF` and the `#6B4EFF → #9B6BFF` gradients are IDENTICAL in both themes. Dark values below are documentation of current state — they do not change. Light values are new. Theme is applied via a `data-theme="light"` attribute on `<html>` + a token map (since the app uses inline styles, frontend-dev should centralize these as a `tokens.ts` lookup or CSS variables consumed by inline styles); persisted in `localStorage` key `engintel_theme` (`"dark" | "light"`), default `dark`.

### Surfaces

| Token | Dark (unchanged) | Light | Notes |
|---|---|---|---|
| Body/html bg (`globals.css`) | `#060612` | `#F7F8FC` | outermost shell |
| Page background | `#0d0d1a` | `#F2F3F9` | all `/agent/*` page bg |
| Sidebar | `#111118` | `#FFFFFF` | + keep 1px right border (see borders) |
| Cards / modals / popovers | `#1a1a2e` | `#FFFFFF` | white cards on `#F2F3F9` page |
| Dropdown popover bg | `#181826` | `#FFFFFF` | use light shadow (below) |
| Inset/sunken panel | `#14142a` | `#F4F2FF` | e.g. API key row — keeps purple tint |
| Active pill / avatar bg | `#2a2a4a` | `#E9E6FB` | tab active, avatar circle |
| Scrollbar track | `#1a1a2e` | `#E9EAF2` | |
| Scrollbar thumb | `#3a3a5c` | `#C5C7D6` | hover stays `#6B4EFF` both themes |

### Text (on light surfaces; base ink = `#1A1A2E`)

| Token (dark) | Light | AA check on `#FFFFFF`/`#F2F3F9` |
|---|---|---|
| `#fff` / `#ffffff` (primary text) | `#1A1A2E` | 15.9:1 ✓ |
| `rgba(255,255,255,0.72–0.75)` (body) | `rgba(26,26,46,0.78)` | ≈7.6:1 ✓ |
| `rgba(255,255,255,0.6–0.65)` (secondary) | `rgba(26,26,46,0.70)` | ≈6.1:1 ✓ |
| `rgba(255,255,255,0.42–0.5)` (muted but meaningful) | `rgba(26,26,46,0.62)` | ≈4.8:1 ✓ AA |
| `rgba(255,255,255,0.3–0.35)` (timestamps/captions) | `rgba(26,26,46,0.50)` | ≈3.5:1 — non-essential metadata only; promote any essential text to 0.62 tier |
| `rgba(255,255,255,0.2–0.28)` (placeholders, ICP line) | `rgba(26,26,46,0.42)` | placeholder/decorative tier |
| `rgba(255,255,255,0.04)` (ENGINTEL watermark) | `rgba(26,26,46,0.05)` | decorative |

### Borders & hover fills

| Token (dark) | Light |
|---|---|
| `rgba(255,255,255,0.04)` (row dividers) | `rgba(26,26,46,0.05)` |
| `rgba(255,255,255,0.06)` (section borders, sidebar edge) | `rgba(26,26,46,0.08)` |
| `rgba(255,255,255,0.08)` (input/pill borders) | `rgba(26,26,46,0.10)` |
| `rgba(255,255,255,0.10)` (card/modal borders) | `rgba(26,26,46,0.12)` |
| `rgba(255,255,255,0.15)` (dashed new-project border) | `rgba(26,26,46,0.20)` |
| Hover fill `rgba(255,255,255,0.04–0.05)` | `rgba(26,26,46,0.05)` |

### Purple & accent states

| Token (dark) | Light | Notes |
|---|---|---|
| `#6B4EFF` (primary, buttons, links) | `#6B4EFF` | UNCHANGED; 5.0:1 on white ✓ AA |
| `#9B6BFF` (decorative icons/dots) | `#9B6BFF` | decorative only in light; never body text |
| `#c4b5ff` (active option label) | `#5A3FE0` | dark-purple ink, ≈5.4:1 on tint bg ✓ |
| `rgba(107,78,255,0.14)` (active fill) | `rgba(107,78,255,0.10)` | |
| `rgba(107,78,255,0.55)` (active border) | `rgba(107,78,255,0.55)` | unchanged |
| `rgba(107,78,255,0.15–0.28)` (icon chips) | unchanged | reads fine on white |
| `#ff6b6b` (danger text/borders) | `#D93838` | 4.6:1 on white ✓ AA |
| `#FFD700` (VIP gold) | `#FFD700` | only ever on purple gradient — unchanged |

### Shadows & overlays

| Token (dark) | Light |
|---|---|
| Modal overlay `rgba(0,0,0,0.7)` | `rgba(13,13,26,0.45)` |
| Popover shadow `0 ±12px 40px rgba(0,0,0,0.7), 0 0 0 1px rgba(107,78,255,0.1)` | `0 ±12px 32px rgba(26,26,46,0.14), 0 0 0 1px rgba(107,78,255,0.08)` |
| Toast/menu shadow `0 4px 16px rgba(0,0,0,0.4)` | `0 4px 16px rgba(26,26,46,0.12)` |
| Purple glow `rgba(107,78,255,0.35)` (logo drop-shadow, button glow) | `rgba(107,78,255,0.25)` |
| Thumbnail caption gradient `linear-gradient(transparent, rgba(0,0,0,0.8))` | UNCHANGED — sits over imagery in both themes |

### Explicitly unchanged in light mode

- `#6B4EFF`, `#9B6BFF`, all `linear-gradient(135deg, #6B4EFF, #9B6BFF)` surfaces (VIP card, CTA buttons)
- `#FF6EC7 → #9B6BFF` compute-claim badge gradient
- Noto Sans SC typography stack, all font sizes/weights, all radii, all spacing
- Generated imagery, QR popup white panel

---

## Implementation order (suggested)

1. §6 token plumbing (theme context + tokens) — everything else hangs off it
2. §4 hamburger popover (hosts theme + language entry points)
3. §5 i18n context
4. §1 time filter, §2 new-project hover (small, independent)
5. §3 API key modal — blocked on @api-dev contract; ship with mock behind it if contract is late

QA checklist hooks: filter counts match visible cards; theme + language both persist across reload; rotate-key confirm cannot be triggered with one click; light-mode page passes AA spot checks on text tiers 0.62+.
