# Legal-Page Structure Research — AI Generation Products

Purpose: bound the section structure of ENGINTEL/SZYQAI's Terms, Privacy, and a new Content/Acceptable-Use policy to industry best practice. **Structure only** — no legal copy was copied from any source.

Date: 2026-06-12 · Owner: frontend-dev · For: @qa-tester + Winston
Sources fetched via web research (sub-agent + direct fetch); URLs verified — see §6.

---

## 1. Per-company section structure (verified)

### OpenAI — https://openai.com/policies/
- **Terms of Use** (14 sections): Who we are · Registration & access · Using our Services · **Content** *(AI-clause hub: output ownership assigned to user, training license + opt-out, accuracy disclaimer, output-similarity disclaimer)* · Our IP rights · Paid accounts · Termination & suspension · Discontinuation · Disclaimer of warranties · Limitation of liability · Indemnity · Dispute resolution · **Copyright complaints** · General Terms.
- **Privacy Policy** (13 sections): Personal data we collect · How we use it (incl. model training + opt-out) · Disclosure · **Retention** · Data controls · Your rights · Children · Security · US state disclosures · Changes · Data controller · Contact · Resources.
- Separate **Usage Policies**: Protect people · Respect privacy · Keep minors safe · Empower people.

### Anthropic — https://www.anthropic.com/legal
- **Consumer Terms** (13 sections): Who we are · Account creation & access · Use of Services · **Inputs, Outputs, Actions & Materials** *(ownership + training + accuracy)* · Feedback · Subscriptions/fees/payment · Third-party services · **Content Moderation (dedicated §8)** · Software · Ownership of the Services · Disclaimer/liability/indemnity · General terms · Disputes.
- **Privacy Policy** (11 sections): Collection · Uses under data-protection law · Recipients & third-party sources · Rights & choices · **Data transfers** · Retention/lifecycle/security · Children · Changes · Contact · Legal bases · Regional supplements.
- Separate **Usage Policy (AUP)**: Universal Usage Standards (14 prohibited categories) · High-Risk Use requirements · Use-case guidelines.

### Midjourney — https://docs.midjourney.com/hc/en-us/articles/32083055291277-Terms-of-Service
- **Terms of Service** (11 sections): Service availability/quality · Age requirements · Your information · **Copyright & Trademark** *(ownership split)* · **DMCA & Takedowns** · Dispute resolution & governing law · Unlimited service & rate limiting · Payment & billing · **Community Guidelines** · Limitation of liability & indemnity · Miscellaneous.
- **Privacy Policy**: collect · use · disclosures · your rights · retention · regional supplements (+ separate Data-Deletion FAQ, CA AB2013 training-data transparency doc).
- Separate **Community Guidelines** = the prohibited-content doc.
- Distinctive: paid users own assets; free users get CC BY-NC 4.0 (non-commercial); >$1M-revenue rule; Midjourney takes a perpetual sublicensable license to prompts/assets; **does NOT indemnify users**.

### Stability AI — https://stability.ai (no /legal hub; per-slug docs)
- **Website ToS** (site only, 15 sections): Agreement · Your information · Site use & IP · **Prohibited uses** · DMCA · Disclaimer · Liability · Links · Arbitration · Choice of law · Waiver/severability · Entire agreement · Assignment · Notices · Changes.
- **Product/AI ToS** (13 sections): Who we are · Account creation · Using Services · **Inputs and Outputs** · Supplementary resources (LoRAs) · Feedback · Fees/subscriptions/credits · Third-party services · Software · **Ownership & DMCA** · Disclaimer/liability/indemnity · General · Disputes.
- Separate **AUP** (6 buckets): Law/others'-rights violations · Child harm/exploitation · Sexually explicit · Emotional/physical harm · Circumvention of safeguards · Deceiving/misleading.
- Plus a **Community License Agreement** (model contract: $1M revenue threshold, attribution, output ownership, LoRA terms).

### Chinese market — 即梦 JiMeng (ByteDance) + 通义万相 (Alibaba)
- **即梦 用户服务协议** (15 sections): 导言 · 产品及服务 · 账号 · **用户行为规范（禁止内容核心）** · 网络安全保护 · 投诉举报 · 违约处理 · 用户个人信息保护 · **知识产权（归属 + 训练许可）** · 税收 · 单项/第三方特殊约定 · **未成年人使用条款** · 功能局限性和责任声明 · 通知 · 其他.
- **即梦 隐私政策** (8 sections): 收集和使用 · 合作方/转移/公开 · 管理个人信息 · 安全 · 存储 · 未成年人 · 查阅和修订 · 联系我们.
- **通义万相 服务协议** (11 sections): 签约主体及范围 · 账号注册及管理 · **服务规范（禁止内容）** · 会员服务 · **知识产权** · 个人信息保护 · 责任限制与违约责任 · 违规及侵权投诉举报 · **服务终止** · 法律适用及争议解决 · 其他.
- **通义万相 隐私政策** (11 sections): 引言 · 适用范围 · 信息收集及使用 · Cookie · 共享/转让/公开披露 · 您的权利 · 信息存储 · 未成年人保护 · 政策更新 · 联系我们 · 附录:定义.

**China-specific clauses present in both (absent from every Western template):**
- **AIGC 合规标识 (AI-content labeling)** per 《人工智能生成合成内容标识办法》 — legally mandatory; users may not remove/alter the label.
- 生成内容知识产权 **defaults to the user**; platform keeps a free worldwide non-exclusive license.
- Explicit **training license** over inputs/outputs.
- **未成年人 (minors)** dedicated clause; **数据出境 (cross-border transfer)** addressed in privacy.
- 即梦 adds **实名认证 (real-name)** + **账号注销 (account deletion)**.
- App versions additionally carry a **个人信息收集清单 (PI collection list)** + **第三方SDK列表 (SDK list)**.

---

## 2. Best-practice TERMS spine (synthesis)
Western 5-pillar spine + China overlays:
1. Service description / who we are
2. Account & registration (China: + real-name note)
3. Acceptable use → **pointer to the Content Policy** (don't duplicate the full list)
4. **Inputs & Outputs** — the AI core: output ownership to user · responsibility for inputs · platform license to process inputs · "as-is"/accuracy disclaimer · output-similarity caveat
5. License grant (reciprocal — process/transmit inputs to deliver service)
6. Payment / credits (算力) / billing
7. Content moderation (best as its own section — Anthropic §8 model)
8. Copyright / IP complaint (DMCA-style / 投诉举报)
9. "As-is" disclaimer · 10. Limitation of liability · 11. Indemnification
12. Termination (+ survival)
13. Changes · 14. Governing law (China)
China-mandatory overlays: **AIGC labeling**, **minors clause**, **cybersecurity/网络安全** clause.

## 3. Best-practice PRIVACY spine (synthesis)
1. Information collected (account · uploaded images/prompts · logs)
2. How used (no-sale; call out any model-training use)
3. **Third-party model processing & cross-border transfer** — fal.ai/OpenAI; PIPL **separate-consent** framing. *Highest-value clause for a China product shipping inputs to US providers.*
4. Storage & security
5. **Retention** (own clause)
6. Cookies & local storage
7. Your rights (PIPL: access/copy/correct/delete/withdraw consent/close account)
8. Policy updates · 9. Contact
China overlays: **未成年人 minors**, **数据出境** disclosure, and (for the app) **PI collection list + SDK list**.

## 4. AUP / Content-Policy prohibited categories (synthesis — union of all five)
Illegal content · CSAM/child sexualization (zero-tolerance) · non-consensual sexual/NSFW · **likeness/deepfakes of real people without consent** (critical for image/video) · **IP infringement** · privacy/doxxing · hate/harassment/extremism · gore/extreme violence · self-harm · **misinformation & misleading commercial claims** + misrepresenting AI output as real · fraud/scams/impersonation · political/election interference · malware/safeguard-circumvention · weapons/high-risk automation.
China additions (mandatory): 危害国家安全/颠覆政权 · 损害国家荣誉/侮辱英烈 · 民族宗教仇恨 · 谣言/虚假信息 · 淫秽色情低俗 · 不良内容 (vulgar/low-quality tier).

> **Built this wave** (`/agent/aup`, title 内容政策 / Content Policy) covers: third-party IP infringement · unauthorized likeness/deepfakes · illegal/violent/NSFW + minors · false/misleading commercial claims · impersonation/fraud · misleading political/sensitive content — plus enforcement + reporting. Implemented via `DocSection`'s `steps` prop (numbered list), purple styling (no red), draft banner, zh+en.

---

## 5. Other legal pages — need vs nice-to-have (China-market AI image/video generator)
**MUST-HAVE (P0)**
- 用户协议 / Terms — exists (rewritten this wave)
- 隐私政策 / Privacy — exists (rewritten this wave)
- **内容政策 / Content Policy (AUP)** — **BUILT this wave** (was genuinely missing, highest need)
- **AIGC 内容标识 (AI-content labeling)** — *China legally mandatory* per 《人工智能生成合成内容标识办法》. **Strong recommendation, not built** — it is partly a product obligation (watermark/label on generated output) and outside this UI wave's scope. Surface to Winston as the top compliance gap.
- 投诉举报 / 侵权 complaint channel — covered inline in Terms §7 (Copyright & IP Complaints) + AUP §4 (Reporting)

**SHOULD-HAVE (P1)**
- **未成年人保护 / Minors** — China-expected; currently absent from all three pages. Recommend a short clause (can fold into Privacy + Terms, or stand alone). Strongest next build.
- **退款/取消政策 Refund & Cancellation** — only a one-line "credits non-refundable" in Terms §6 today; a standalone page reduces dispute/chargeback risk.
- **账号注销说明 (account-deletion procedure)** — China-expected.
- 数据出境说明 — now framed in Privacy §3; a standalone note optional.
- Cookie Policy — Privacy §6 covers it adequately for a China-first product.

**NICE-TO-HAVE (P2)**
- About / 关于我们 with ICP filing (备案号 already in HamburgerMenu footer; live .cn site requires the filing be displayed)
- 个人信息收集清单 + 第三方SDK列表 — expected only if/when a native app ships
- Data Processing Addendum — only for B2B/enterprise

**Recommendation:** built only the AUP this wave (per scope). Ranked next: (1) **AIGC-labeling** compliance (mandatory, but product+legal, not pure UI), (2) **Minors** clause, (3) **Refund/Cancellation** page.

---

## 6. Sources (verified URLs)
- **OpenAI** — Terms https://openai.com/policies/terms-of-use/ · Privacy https://openai.com/policies/privacy-policy/ · Usage https://openai.com/policies/usage-policies/ · Hub https://openai.com/policies/ *(live site bot-blocks; verified via hub + Wayback snapshots)*
- **Anthropic** — Consumer Terms https://www.anthropic.com/legal/consumer-terms · Commercial https://www.anthropic.com/legal/commercial-terms · Privacy https://www.anthropic.com/legal/privacy · AUP https://www.anthropic.com/legal/aup *(legal hub fetched & confirmed)*
- **Midjourney** — ToS https://docs.midjourney.com/hc/en-us/articles/32083055291277-Terms-of-Service · Privacy https://docs.midjourney.com/hc/en-us/articles/32083472637453-Privacy-Policy · Community Guidelines https://docs.midjourney.com/hc/en-us/articles/32013696484109-Community-Guidelines *(Zendesk bot-blocks; reconstructed from official GitHub markdown mirror github.com/midjourney/docs)*
- **Stability AI** — Website ToS https://stability.ai/terms-of-use · Product ToS https://stability.ai/terms-of-service · Privacy https://stability.ai/privacy-policy · AUP https://stability.ai/use-policy · Community License https://stability.ai/community-license-agreement
- **即梦 JiMeng** — 用户服务协议 https://lf9-cdn-tos.draftstatic.com/obj/ies-hotsoon-draft/vco/17620dba-f821-4a18-85f9-b8b11f73304a.html · 隐私政策 https://lf3-cdn-tos.draftstatic.com/obj/ies-hotsoon-draft/vco/fadfa00e-21c4-41ac-a1ac-c694e7ccedca.html
- **通义万相** — 服务协议 https://terms.alicdn.com/legal-agreement/terms/common_product_agreement/20230829115805343/20230829115805343.html · 隐私政策 https://terms.alicdn.com/legal-agreement/terms/privacy_policy_full/20230829114337420/20230829114337420.html
- Regulatory frame: 个人信息保护法 (PIPL) · 网络安全法 · 生成式人工智能服务管理暂行办法 · 人工智能生成合成内容标识办法

> Structural summary only. No source legal copy reproduced; section names paraphrased to category labels.
> Note: the live OpenAI and Midjourney sites bot-block automated fetches; their structures were verified via the policy hub, Wayback snapshots, and Midjourney's official GitHub docs mirror rather than the bot-blocked HTML.
