# Geoveris Pricing And Login Links Design

## Goal

Make the primary Geoveris marketing-page actions enter the production AI-GEO login, and replace the placeholder pricing cards with the three annual packages from the approved quotation.

## Login Target

The following six visible actions open `https://aigeo.szyqai.com/login?next=/ai-search-dashboard` in a new tab:

1. Top navigation: `进入控制台 →`
2. Hero: `立即开始优化`
3. Basic package: `选择基础版`
4. Standard package: `选择标准版`
5. Flagship package: `选择旗舰版`
6. Closing CTA: `立即进入平台 →`

These links must not carry `data-coming-soon`, so the existing delegated click handler cannot intercept them. Footer login links remain unchanged because they were not included in the requested screenshots.

## Pricing Cards

The section contains exactly three one-year packages. The standard package remains visually featured as `最受欢迎`.

| Package | Price | Positioning | Authoritative media sources | GEO report terms |
| --- | ---: | --- | ---: | ---: |
| 基础版 | 12980元/年 | 单品牌 GEO 起步，覆盖核心搜索词 | 5000条 | 不少于2000词 |
| 标准版 | 19980元/年 | 扩大信源与关键词覆盖，适合增长期品牌 | 10000条 | 不少于4000词 |
| 旗舰版 | 29980元/年 | 高密度信源矩阵，适合全国性品牌 | 20000条 | 不少于8000词 |

Each card also communicates the shared capabilities that are present in all three quotation packages:

- Full AI platform coverage, enterprise knowledge base, keyword expansion, and AI content creation
- Self-media, B2B, AI website, and video-platform publishing
- AI website, AI business card, and AI customer-service agents
- Automated operations, lead capture, competitive analysis, and sentiment reports

The quantitative source and monitored-term limits appear first because they are the actual price differentiators in the approved quotation.

## Verification

- A regression test parses `public/chenyu-geo.html` and asserts all six actions use the exact login URL without `data-coming-soon`.
- The same test asserts the three package names, prices, source limits, and report-term limits.
- Existing tests and `npx tsc --noEmit` must pass.
- A browser smoke check verifies the desktop and mobile pricing layouts and confirms the top control button navigates to the requested login URL.

