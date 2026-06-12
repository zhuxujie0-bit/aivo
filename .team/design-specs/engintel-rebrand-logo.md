# Design Spec — ENGINTEL Rebrand: Official Logo + Display-Text + Polish

**Owner:** graphic-designer → **implements:** @frontend-dev
**Branch:** `feat/engintel-rebrand`
**Status:** assets produced + verified, ready to wire. No source code touched by designer.

---

## 0. What changed and why

Winston supplied the official registered company mark (`public/brand/engintel-logo-source.jpg`):
an **orange atom / interlocking-rings mark** + the wordmark **"Engintel"** (note the orange dot on the
**i** — that is an official brand accent) + the Chinese company name **宁波引擎数智人工智能有限公司**.

Two locked decisions from Winston:
1. **UI stays purple.** `#6B4EFF` is unchanged. Orange lives ONLY inside the logo asset. Do **not**
   recolor the app, sidebar, buttons, or any chrome to orange.
2. **Rebrand display text only** SZYQAI → ENGINTEL. Functional strings (auth cookie, support email,
   domain, storage keys, referral code) stay — see §2.

The current logo is the React component `src/components/Logo.tsx` (`LogoMark`/`LogoWordmark`/`Logo`).
`LogoMark` today renders a **purple faceted-hex SVG** that is NOT the official mark. It must be replaced
with the official orange atom mark. `LogoWordmark` renders the string `ENGINTEL` in uppercase Inter — the
official wordmark is mixed-case **"Engintel"** with an orange i-dot, so prefer the image wordmark where
brand fidelity matters (see §1 note).

---

## 1. Asset map

### Assets produced (all in `public/brand/`, transparent bg, retina ≥2x)

| File | What it is | Use on |
|---|---|---|
| `engintel-mark.svg` | Orange atom mark, **vector** (viewBox 0 0 922 922, `fill="#FD7413"`) | All small mark placements — crispest at any size. **Preferred for the mark.** |
| `engintel-mark.png` | Same mark, 461×461 PNG, square | PNG fallback if SVG import is awkward |
| `engintel-wordmark-dark.png` | "Engintel" in **white**, 1008×226 (orange i-dot preserved) | Wordmark on dark surfaces |
| `engintel-wordmark-light.png` | "Engintel" in **#1A1A2E**, 1008×226 | Wordmark on light surfaces |
| `engintel-logo-dark.png` | Full lockup mark + white wordmark, 1552×465 | Login / headers on dark |
| `engintel-logo-light.png` | Full lockup mark + #1A1A2E wordmark, 1552×465 | Headers on light |
| `engintel-lockup-cn-dark.png` | Mark + wordmark + Chinese name, white text, 1723×469 | Footers / legal on dark |
| `engintel-lockup-cn-light.png` | Same, #1A1A2E text, 1723×469 | Footers / legal on light |

> The Chinese company name is split into its own variant so headers/sidebar stay clean and only
> footers/legal carry the full legal lockup.

### Recommended implementation of `Logo.tsx`

- **`LogoMark`**: replace the inline purple-hex SVG body with the official orange mark. Cleanest path:
  render `engintel-mark.svg` via `next/image` (or inline the `<svg>` paths from `engintel-mark.svg`).
  Keep the existing `size` prop and `viewBox`-equivalent square box so every call site keeps working.
  The mark is **theme-independent** (orange on both dark and light) — no variant switch needed for the mark.
- **`LogoWordmark`**: today it is a CSS uppercase `ENGINTEL` span. For pixel-fidelity to the official
  mixed-case wordmark + orange i-dot, prefer swapping to the `engintel-wordmark-{dark|light}.png` image
  in hero/footer brand moments. If you keep the CSS span for layout reasons, at minimum render
  **"Engintel"** (mixed case), not `ENGINTEL` uppercase. Flag to Winston which you choose.

### Per-placement mapping (current call sites)

The surface's theme determines wordmark/lockup variant. `mode` comes from `useTheme()`
(`"dark"` | `"light"`, default dark). The **mark is the same** in both modes.

| File : line | Current | New asset | Theme-switch? |
|---|---|---|---|
| `components/Sidebar.tsx:237` | `LogoMark size={44}` | `engintel-mark.svg` (mark). Optional: add `engintel-wordmark-{mode}.png` beside it when sidebar is expanded. | mark: no · wordmark: **yes** (`mode`) |
| `app/login/page.tsx:268` | `LogoMark size={40}` | Upgrade to full lockup `engintel-logo-dark.png` (login is always dark) — bigger brand moment. Target render width ~200px. | no (login fixed dark) |
| `app/agent/brand/page.tsx:148,223` | `LogoMark size={96}` | `engintel-mark.svg` | no |
| `app/agent/posterGeneration/page.tsx:764` | `LogoMark size={56}` | `engintel-mark.svg` | no |
| `components/QueuePanel.tsx:114` | `LogoMark size={36}` | `engintel-mark.svg` | no |
| `components/VersionModal.tsx:120` (+ `ENGINTEL` text span at :123) | `LogoMark size={56}` + text | Replace mark + text span with one lockup `engintel-logo-{mode}.png` (~160px wide). Removes the hand-set uppercase text. | **yes** (`mode`) |
| `app/not-found.tsx:88` | `LogoMark size={56}` | `engintel-mark.svg` (page is dark) | no |
| `components/LandingPage.tsx:131` (`LogoMark 32` + `LogoWordmark`) | mark + CSS wordmark | header: `engintel-mark.svg` + `engintel-wordmark-dark.png` (landing fixed dark) | no (dark) |
| `components/LandingPage.tsx:1458` (`LogoMark 28` + `LogoWordmark`) | footer mark + wordmark | footer: `engintel-lockup-cn-dark.png` (carries legal Chinese name) | no (dark) |

For **footers on legal pages** (terms / privacy / aup / support) and the landing footer, use the
`engintel-lockup-cn-{mode}.png` so the registered Chinese company name appears for compliance.

> `tsc` note: keeping `LogoMark`'s existing prop signature (`size?: number`) means none of the 9 call
> sites need signature changes — only the ones being upgraded to a lockup change their JSX. Run
> `npx tsc --noEmit` after.

---

## 2. Display-text rebrand list (SZYQAI → ENGINTEL)

### CHANGE — visible UI strings

| File : line | Current | Change to |
|---|---|---|
| `app/agent/posterGeneration/page.tsx:66` | `useState("SZYQAI Image 2")` | `"ENGINTEL Image 2"` |
| `app/agent/posterGeneration/page.tsx:293` | `["SZYQAI Image 2","SZYQAI 3.0","SZYQAI 2.0"]` | `["ENGINTEL Image 2","ENGINTEL 3.0","ENGINTEL 2.0"]` |
| `app/agent/posterGeneration/page.tsx:309` | `m.replace("SZYQAI ", "")` | `m.replace("ENGINTEL ", "")` |

> `components/create/CreateComposer.tsx` already uses `"ENGINTEL Image 2"` etc. — the change above makes
> posterGeneration consistent with it.

### OPTIONAL — user-facing download filename (Winston's call)

| File : line | Current | Note |
|---|---|---|
| `app/agent/inspiration/page.tsx:2120` | `a.download = \`szyqai.${downloadFormat}\`` | downloaded file is named `szyqai.png`. Cosmetic; could be `engintel.${fmt}`. |
| `app/api/download/route.ts:43` | `filename="szyqai.${ext}"` | same, server side. Change both together or neither. |

### LEAVE — functional refs (per Winston's decision; do NOT touch)

- **Auth cookie** `szyqai_auth` — `proxy.ts:11`, `app/page.tsx:29`, `app/pricing/page.tsx`,
  `api/auth/route.ts:25,40`, `api/auth/logout/route.ts:7`, `api/logout/route.ts:5`, `api/feedback/route.ts:6`.
- **User cookies** `szyqai_user*` — `api/auth/route.ts:28`, `api/auth/logout/route.ts:8-12`.
- **Support email** `support@szyqai.com` — `privacy:69-70`, `terms:55-56`, `support:136,139`, `aup:72-73`,
  `PricingInner.tsx:125,246`, `LandingPage 2.tsx:725`.
- **Domains** `szyqai.com` / `www.szyqai.com` / `studio.szyqai.com` — `invite/page.tsx:7` (INVITE_URL),
  `components/enterprise/ProductShowcase.tsx:309`.
- **Referral code value** `SZYQAI8` — `invite/page.tsx:17,213` (tied to the INVITE_URL `inviteCode=SZYQAI8`).
- **WeChat handle** `szyqai_support` — `PricingInner.tsx:124`. (Account handle, treat like email/domain —
  change only if Winston has an ENGINTEL WeChat ID.)
- **localStorage / sessionStorage keys** `szyqai_*` — `inspiration/page.tsx` (messages, selectedImage,
  selectedVideo, canvas, pending_generation), `lib/projects.ts:27-29`, `hooks/useGenerationQuota.ts:6`,
  `app/agent/create/page.tsx:21`. Renaming these would orphan every existing user's saved work — leave.
- **CSS class** `.szyqai-font` — `globals.css:82`. Selector name, not display text.

### FLAG — needs a decision, not a designer call

- `components/LandingPage 2.tsx` (note the **space** in the filename — likely a stale backup/duplicate)
  contains visible `SZYQAI` at :185, :765 and `© 2025 SZYQAI` at :775. The live landing is
  `LandingPage.tsx`, which already says ENGINTEL. **Verify whether `LandingPage 2.tsx` is imported/routed
  anywhere.** If dead, it can be ignored or deleted (frontend/Winston call); if live, update its 3 strings.
- `lib/video-realism.ts:1` and `enterprise/shared/tokens.ts:2` mention SZYQAI/ENGINTEL only in **code
  comments** — cosmetic, no user impact. Update opportunistically.

### Already done (no action)

`layout.tsx:12-13` title/description already "Engintel"; many UI strings already render ENGINTEL
(`asset/page.tsx`, `terms`, `aup`, `AccountModal`, `ApiKeyModal`, `VersionModal`, `LandingPage.tsx`,
`CreateHero`, `CreateComposer`, watermark in `inspiration/page.tsx:2192,4843`).

---

## 3. Fortune-500 polish brief (additive · locked purple palette)

All polish is **additive** — no layout redesign of shipped pages, **no new colors**. Everything below uses
only the locked tokens. Composition cue from infimind: the logo is a **quiet anchor with generous negative
space**, never a loud badge; motion is slow and subtle. Locked palette for reference:

```
bg        #0d0d1a      sidebar   #111118      card      #1a1a2e
purple    #6B4EFF      (logo orange #FD7413 lives ONLY inside the mark asset)
```

### 3.1 Login screen — the primary brand moment
- Swap the small mark for the **full lockup** `engintel-logo-dark.png` (~200px wide), centered, with
  generous breathing room above the form (≥48px).
- Behind the lockup, one **very soft radial purple glow** (additive, no new hue):
  `radial-gradient(60% 60% at 50% 38%, rgba(107,78,255,0.18) 0%, rgba(107,78,255,0) 70%)`.
  This is the existing `#6B4EFF` at low alpha — stays inside the lock.
- Entry motion: lockup fades up 8px over ~500ms ease-out on mount. One-time, no loop.

### 3.2 Sidebar mark
- Keep the mark at its anchor position; add ~2px more optical padding so the orange reads cleanly against
  `#111118`.
- Hover (whole logo row): mark scale `1.0 → 1.04` over 180ms ease-out + a faint purple ring
  `box-shadow: 0 0 0 1px rgba(107,78,255,0.25), 0 0 16px rgba(107,78,255,0.12)`. Purple-only, additive.
- The orange mark on `#111118` already has strong contrast (verified) — do **not** add an orange glow;
  any glow stays purple to respect the lock.

### 3.3 Version / About modal
- Use `engintel-logo-{mode}.png` lockup instead of mark + hand-set text. Center it; ≥20px padding.
- Card keeps `#1a1a2e`; optional 1px top hairline `rgba(107,78,255,0.20)` for a premium framed feel.

### 3.4 Footer lockup (landing + legal)
- Use `engintel-lockup-cn-{mode}.png` at ~220px wide, muted to `opacity: 0.75` so the legal Chinese name
  is present but quiet. Hover → `opacity: 1` over 200ms.

### 3.5 Typographic consistency
- Wherever the wordmark is set in CSS (not the image), render mixed-case **"Engintel"**, not `ENGINTEL`
  uppercase, to match the official mark. Keep Noto Sans SC for all surrounding UI (font lock unchanged).

### Out of scope / forbidden
- No orange anywhere except inside the mark asset. No new gradients outside the `#6B4EFF` alpha glows above.
- No relayout of shipped pages. No font swap. Mark stays the official geometry (do not re-trace/edit).

---

## 4. Production method + honest quality assessment (for the record)

- **Tooling:** `numpy` + `PIL` threshold extraction (deterministic), `potrace` for the SVG, `rsvg-convert`
  to verify the trace. Script: `scripts/gen-engintel-logo.py`. **0 fal.ai calls.** Source jpg opened
  read-only, never modified.
- **Background knockout:** anti-aliased alpha ramp (fully opaque at min-channel ≤95 so the gray Chinese
  text stays solid, not semi-transparent; transparent at ≥236). Verified on `#0d0d1a`, `#111118`, and white
  via a composite contact sheet — **no white halo on dark**, edges clean.
- **Orange decontamination:** orange is flat in the source (std < 12), so edge pixels are flattened to the
  exact source orange `#FD7413` — kills white fringe on any background.
- **No-Chinese lockup vertical balance:** the source centers the mark against the wordmark+**Chinese**
  two-line block, so a plain crop of the no-CN lockup left "Engintel" floating ~14% high. The two
  `engintel-logo-{dark,light}.png` are therefore **recomposed**: mark at full height, wordmark vertically
  centered to the mark, with the **exact source edge-to-edge horizontal gap (109px) preserved** — only the
  vertical position is derived (a legitimate sub-lockup, not a geometry change). The CN lockups are
  naturally balanced and remain straight crops.
- **Wordmark recolor:** only the black/gray text is recolored (white for dark UI, `#1A1A2E` for light);
  the **orange i-dot is preserved** as a brand accent (it is genuinely orange in the source, not recolored).
- **SVG fidelity:** the traced mark overlays the source mark almost perfectly (sub-pixel slivers only) —
  interlocking rings + central hexagon negative space intact. **SVG is production-grade and shippable.**
- **Quality:** high. The only judgement call is wordmark-as-image vs CSS mixed-case (see §1) — flagged for
  Winston. QA contact sheet for review: `qa-engintel-logo-contactsheet.png` (repo root).
