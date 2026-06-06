# Design Spec: /enterprise Landing Page

Goal: build a new English-language enterprise AI consulting landing page at the new route `/enterprise`. Visual sophistication = infimind.com; brand = locked ENGINTEL palette.

**Existing Chinese e-commerce landing at `/` stays untouched. This is path C — two brands under one roof.**

---

## Source Material

- **Infimind structure** captured 2026-06-06 from https://www.infimind.com/
- **ENGINTEL brand** confirmed from `src/app/layout.tsx`, `src/app/globals.css`, `src/components/LandingPage.tsx`

---

## Infimind's Section Structure (what we adapt)

Total page height ~7400px, 7 sections:

| # | Infimind section | Bg | Adapted for ENGINTEL |
|---|---|---|---|
| 1 | Hero — `内容智能创作` (h-screen, dark `#020202`) with floating UI mockup cards, gradient headline, CTA pill, feature tab strip at bottom | dark | **Adapt directly** — same structure, ENGINTEL palette + new copy |
| 2 | Brand logos — "赋能全球领先品牌" (light, 341px) horizontal list | light | **Adapt as dark** — keep logos, dark bg |
| 3 | Product services (light, 2452px) — 3 sub-sections with massive UI mockups + tabbed sub-nav | light | **Adapt as dark** — 5 services (AI Agents, Workflow Automation, Knowledge Intelligence, AI Integration, AI Consulting) |
| 4 | Solutions (slate, 1304px) — 3 numbered case cards "01/02/03" | slate | **Adapt as case studies** — 3 Challenge/Solution/Results cards |
| 5 | Core capabilities (light, 716px) — 4 big stats (100M+, 99.2%, 3s, 100%) | light | **Adapt as Why-SZYQ-AI stats** — 4 stat counters |
| 6 | Customer logos (slate, 592px) — brand marquee | slate | **Adapt as trust section** — placeholder logos + 1–2 testimonials |
| 7 | Final CTA (black, 640px) — "准备好开启 AI 驱动的增长了吗？" | dark | **Adapt directly** — "Ready To Build Your AI Workforce?" |

**Plus** a Process section (Discovery → Strategy → Build → Deploy → Optimize) — not present in infimind but required by your brief. Slot it between Case Studies (#4) and Why-SZYQ (#5).

---

## What Carries Over From Infimind (visual language)

1. **Massive display typography** — H1 at 72px / weight 900, H2 at 60px / weight 900. Generous tracking. Sets the premium tone immediately.
2. **Generous vertical rhythm** — sections at `py-32` (128px top/bottom). No cramped layouts.
3. **Gradient text on key headlines** — Infimind fades white → blue on hero. We'll fade white → ENGINTEL purple (`#6B4EFF`).
4. **Floating UI mockup cards in hero** — Infimind shows 2 floating cards (AI text generator + Summer Sale campaign preview). We'll show 2 cards: an "AI Agent" workflow snapshot + a "Knowledge Intelligence" search snapshot.
5. **Tabbed sub-navigation in services section** — feature tabs at the bottom of the hero strip (Infimind: 5 tabs). We'll do the same with the 5 ENGINTEL service categories.
6. **Subtle particle/dot grid background** in hero — adds depth without busy.
7. **Numbered cards (01/02/03)** for case studies — clean, magazine-like.
8. **Stat counter section** — large numbers (Infimind's 100M+, 99.2%, 3s, 100%). We'll do equivalent for ENGINTEL.

---

## What We Replace (NOT from infimind)

1. **Color palette** — Infimind uses light backgrounds for 4 of 7 sections. We **stay dark throughout** to honor the locked ENGINTEL brand (`#060612` background, `#1a1a2e` cards, `#6B4EFF` purple). The premium feeling will come from spacing + type + motion, not from light/dark alternation.
2. **Logos & brand identity** — never copied.
3. **Imagery** — Infimind shows fashion product shots. We use abstract AI/enterprise imagery (or none — the hero mockup cards do the work).
4. **Copy/language** — full English for enterprise audience.

---

## ENGINTEL brand carry-over (LOCKED)

| Token | Value |
|---|---|
| Background | `#060612` (currently in globals.css) |
| Card bg | `#1a1a2e` |
| Sidebar/secondary | `#111118` |
| Primary purple | `#6B4EFF` |
| Purple gradient | `#6B4EFF → #9B6BFF` |
| Cyan accent (existing) | `#5FDFDF`, `#3B82F6` for secondary gradient |
| Headline text | `#fff` |
| Body text | `rgba(255,255,255,0.72)` |
| Muted text | `rgba(255,255,255,0.5)` |
| Glow | `0 0 20px rgba(107, 78, 255, 0.4)` |

**Typography:**
- **Chinese-first font** Noto Sans SC stays loaded (existing pages need it)
- **New: Inter** added for English headlines on `/enterprise` only. Loaded via Google Fonts in layout.tsx (`<head>` is shared, but Inter only opted-in by the new components via CSS `font-family: Inter, 'Noto Sans SC', system-ui`).
- This is the one new dependency in `layout.tsx` — an additive change to add a Google Fonts link. No existing typography behavior changes.

---

## Tech stack decisions

**Approved:**
- Next.js 15 / App Router — already in use
- TypeScript — already
- Tailwind — already (sparingly used)
- **Framer Motion** — needed for scroll-triggered fades, parallax, card reveals. Industry standard. Small bundle (~30KB gzip).

**Skipped for v1:**
- **GSAP** — would add another ~75KB gzip. Framer Motion alone covers everything in the brief. Can add GSAP later if a specific animation needs its timeline control.
- Lottie / 3D — not needed for the brief.

---

## File structure (all NEW — zero edits to existing)

```
src/
  app/
    enterprise/
      page.tsx              ← new route entry
      layout.tsx            ← new layout with Inter font import
    layout.tsx              ← ⚠️ ONLY change: add Inter to Google Fonts link
  components/
    enterprise/
      Hero.tsx
      ServicesGrid.tsx
      WhySection.tsx
      CaseStudies.tsx
      ProcessTimeline.tsx
      TrustSection.tsx
      FinalCTA.tsx
      Nav.tsx
      Footer.tsx
      shared/
        AnimatedHeadline.tsx
        StatCounter.tsx
        FloatingCard.tsx
        SectionContainer.tsx
```

**The one exception to additive-only** — `src/app/layout.tsx` gets one `<link>` added to load Inter (1 new line). This is required because Google Fonts have to be in `<head>`. Alternative: import Inter via `next/font/google` directly in the `/enterprise` layout — even cleaner, no edit to root layout needed. **Recommend this — true zero edits to existing files.**

---

## Section-by-section plan

### 1. Hero (h-screen, dark)
- Top nav: ENGINTEL logo (existing brand), 5 nav items, "Book Strategy Call" CTA pill (purple)
- Centered eyebrow pill: "Enterprise AI · Built for Fortune 500"
- Massive headline (72px, weight 900): **"Enterprise AI That Works Like Your Best Employee"** with white→purple gradient on the last 3 words
- Sub (20px, white/72%): "Deploy AI agents, automations, and intelligent workflows that operate 24/7 across your business."
- Primary CTA: "Book Strategy Call" (purple gradient pill)
- Secondary CTA: "View Solutions" (ghost button)
- 2 floating UI mockup cards (left: AI Agent task list, right: Knowledge Intelligence search result)
- Subtle dot-grid background + soft purple radial gradient

### 2. Service categories (5 tabs / dark)
Switching tabbed interface showing each service area as a UI mockup:
1. **AI Agents** — Custom AI employees that perform operational tasks
2. **Workflow Automation** — Automate repetitive business processes
3. **Knowledge Intelligence** — Transform company knowledge into searchable AI
4. **AI Integration** — Connect AI with existing tools & workflows
5. **AI Consulting** — Enterprise AI strategy & deployment

### 3. Why SZYQ AI (4 animated stats, dark)
- **5x** Faster deployment vs traditional consulting
- **70%** Lower operational cost
- **24/7** Continuous productivity
- **SOC 2** Enterprise-grade security
Each stat counts up on scroll into view.

### 4. Case Studies (3 numbered cards, dark with subtle gradient)
Three case cards with Challenge / Solution / Results format. Numbered 01/02/03 in massive light gray. Reveals on scroll.

### 5. Process Timeline (5 steps, dark)
Horizontal scroll-progress bar with 5 nodes: Discovery → Strategy → Build → Deploy → Optimize. Each node has a label + 1-line description. Animated line draws as you scroll.

### 6. Trust (logos + 2 testimonials, dark)
- Top: marquee of 8–10 enterprise client logos (placeholder grayscale, ready for swap)
- Below: 2 testimonial cards (quote + photo + name + title + company)

### 7. Final CTA (h-screen-ish, very dark + spotlight)
- Massive centered headline: "Ready To Build Your AI Workforce?"
- Sub: "Talk to a strategist. We'll map your AI roadmap in 30 minutes."
- Single CTA: "Book A Consultation"
- Spotlight purple radial gradient behind

### 8. Footer (dark, minimal)
- ENGINTEL logo + 1-line tagline
- 4 columns: Solutions / Company / Resources / Legal
- Copyright + locale switcher

---

## Animations (Framer Motion only)

- **Hero**: headline fades up + sub fades up (staggered, 200ms apart). Floating cards drift in from left/right with subtle Y bobbing infinite loop.
- **Scroll-into-view fades**: every section title + content blocks fade up + 20px translate on viewport intersection. Single hook `useScrollFade()` reused everywhere.
- **Stat counters**: tween from 0 to target number when section enters view (1.2s ease-out).
- **Card hovers**: 0.95 → 1.0 scale + soft purple glow border on enter.
- **Process timeline**: draw the progress line as scroll progresses through that section.

All eased in `cubic-bezier(0.22, 1, 0.36, 1)` (premium standard ease).

---

## Mobile

- Hero floating cards stack vertically below headline (instead of left/right)
- Service tabs become accordion
- Case studies become a horizontal scroll-snap carousel
- Process timeline becomes vertical
- Stats become 2x2 grid

---

## Open questions before build

1. **Logos for trust section** — leave as placeholder ovals, or do you have specific enterprise client names to use?
2. **Testimonial copy** — leave as placeholder, or do you have real quotes?
3. **"Book Strategy Call" CTA** — does it open a Calendly link, an email mailto, or a new internal `/book` page?

If you don't have answers, I'll ship placeholders that look real (named "Fortune 500 financial services firm" etc.) and you can swap later.

---

## What I will NOT touch

- `src/components/LandingPage.tsx` (the Chinese e-commerce landing) — stays exactly as is
- Any `/agent/*` route, any `/api/*` route, `src/lib/**`, `src/middleware.ts`
- The current `globals.css` (the `/enterprise` route gets its own scoped styles via Tailwind + Inter)
- Any `public/` file (any new images for the enterprise page are saved as `public/enterprise/*`)

---

## Recommended next step

Approve this plan → I install Framer Motion, scaffold the route, build all 7 sections + nav/footer. Estimated 2–3 hours of focused work. Single commit on a `feat/enterprise-landing` branch. Vercel preview URL when pushed (but only if you've connected GitHub → Vercel; otherwise you preview locally via `npm run dev` → http://localhost:3000/enterprise).
