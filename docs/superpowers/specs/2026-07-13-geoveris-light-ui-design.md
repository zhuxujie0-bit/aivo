# Geoveris Light UI Design

## Goal

Refine the approved light Geoveris marketing page into the selected product-visualization direction, reducing visible copy while preserving confirmed product links, package prices, and business-critical capability facts.

## Visual Direction

- Use a porcelain white canvas, near-black typography, signal blue, teal verification states, and only tiny coral warning accents.
- Present the hero as a two-column product story: `让 AI 更懂你的品牌` on the left and a quiet animated coordinate field on the right.
- Keep the hero purely atmospheric and move the quantitative `AI 可见度` product surface into the following core-capabilities section.
- Limit the hero to one supporting sentence, one primary action, and one proof line.
- Confine the ambient travelling route to the right hero region and keep it visually separate from the quantitative chart.
- The following core-capabilities section uses a `44% / 56%` split: a compact two-column grid of six capabilities on the left and the existing AI visibility metrics, trend chart, and platform states on the right.
- The right product surface is a genuine framed tool with a quiet border and restrained shadow, not a page-sized white layer.
- The route may contain one subtle moving pulse but no fixed nodes. On tablet and mobile, remove the ambient route and stack the capabilities above the product chart.
- Keep corners at 8px or below, shadows quiet, borders crisp, and typography disciplined.
- Avoid dark theme, purple-dominant gradients, glow-heavy effects, decorative cards, and generic AI imagery.

## Content Structure

1. Sticky light navigation with Geoveris brand and product anchors.
2. Hero with `让 AI 更懂你的品牌`, `从品牌知识到可信引用。`, one CTA, one proof line, and a right-side animated coordinate field.
3. A compact `训练 · 创作 · 发布 · 收录` progress band.
4. A two-column core-capabilities section: six compact capability cells on the left and one AI visibility product visualization on the right.
5. Three application scenarios: `专业服务`, `企业采购`, and `消费决策`.
6. Existing three-tier pricing quotation.
7. Final CTA and company footer.

## Motion And Accessibility

- Animate one restrained signal travelling along the hero route every several seconds.
- Keep motion behind content and support `prefers-reduced-motion` with a static state.
- Maintain strong contrast, visible keyboard focus, semantic headings, and touch-friendly actions.
- Collapse the hero into a single column on mobile, hide the decorative field, and stack the capability grid above the product visualization.
- Observe the hero canvas and product chart independently so each animation pauses when its own region leaves the viewport.

## Acceptance Criteria

- The page visually follows the selected third mockup at desktop size, with the hero field and product chart separated into adjacent page sections.
- The core-capabilities section has a compact six-item left column and the AI visibility chart as the dominant right column.
- The old question, source, answer, and citation cards are removed.
- Primary navigation contains only `工作原理`, `核心能力`, and `方案价格`.
- Supporting sections use short labels and no dense explanatory rows.
- No horizontal overflow at desktop or mobile widths.
- All six approved actions retain the AI search dashboard login URL.
- Package pricing and feature copy remain unchanged.
- Browser console is clean and the production build passes.
