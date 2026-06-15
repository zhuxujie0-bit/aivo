"use client";

import { useI18n } from "@/components/uiPrefs";
import { DocPage, DocSection } from "@/components/DocPage";

export default function TermsPage() {
  const { t } = useI18n();

  const sections = [
    {
      heading: t("1. 服务说明", "1. Service Description"),
      body: t(
        "ENGINTEL（以下简称“本平台”）为用户提供基于人工智能的电商图片与视频生成服务。本协议是您与本平台之间就使用相关服务所订立的具有法律约束力的协议。注册、访问或使用本服务，即表示您已阅读、理解并同意本协议的全部条款。",
        "ENGINTEL (the “Platform”) provides AI-powered e-commerce image and video generation services. These Terms form a legally binding agreement between you and the Platform governing your use of the services. By registering, accessing, or using the services, you confirm that you have read, understood, and agree to be bound by these Terms."
      ),
    },
    {
      heading: t("2. 账户与注册", "2. Account & Registration"),
      body: t(
        "使用本服务需注册账户。您应提供真实、准确、完整的信息，并对账户下的所有活动负责，妥善保管登录凭证与 API 密钥。如发现账户被未经授权使用，应立即通知本平台。",
        "An account is required to use the services. You must provide true, accurate, and complete information, are responsible for all activity under your account, and must safeguard your credentials and API keys. Notify the Platform immediately of any unauthorized use of your account."
      ),
    },
    {
      heading: t("3. 使用规范", "3. Acceptable Use"),
      body: t(
        "您对通过本服务上传与生成的所有内容负责。禁止生成的内容类别（包括侵权、违法、深度伪造、虚假宣传等）详见《内容政策》，该政策构成本协议不可分割的一部分。违反《内容政策》可能导致内容删除或账户终止。",
        "You are responsible for all content you upload and generate through the services. Prohibited content categories — including infringing, unlawful, deepfake, and deceptive material — are set out in the Content Policy, which forms an integral part of these Terms. Violations of the Content Policy may result in content removal or account termination."
      ),
    },
    {
      heading: t("4. 生成内容的知识产权与归属", "4. Intellectual Property & Ownership of Generated Content"),
      body: t(
        "在您遵守本协议的前提下，您对通过本服务合法生成的内容拥有使用权，可用于商业用途，本平台不就该等生成内容主张所有权。您上传的素材应确保自身拥有相应权利。本平台保留服务相关软件、模型集成与品牌的全部知识产权。在适用法律允许的范围内，AI 生成内容的可版权性可能存在不确定性。",
        "Provided you comply with these Terms, you hold the right to use content lawfully generated through the services, including for commercial purposes, and the Platform claims no ownership over such generated content. You must own the rights to any materials you upload. The Platform retains all intellectual property in its software, model integrations, and brand. To the extent permitted by applicable law, the copyrightability of AI-generated content may be uncertain."
      ),
    },
    {
      heading: t("5. 内容许可授权", "5. License Grant"),
      body: t(
        "为向您交付生成服务，您授予本平台一项有限的、非独占的许可，以处理、存储并将您上传的素材与提示词传输至第三方 AI 模型提供商（如 fal.ai、OpenAI）。该许可仅限于提供、维护与改进服务所必需的范围，本平台不会将您的素材用于上述目的之外的用途。",
        "To deliver the generation services to you, you grant the Platform a limited, non-exclusive license to process, store, and transmit the materials and prompts you upload to third-party AI model providers (such as fal.ai and OpenAI). This license is limited to what is necessary to provide, maintain, and improve the services; the Platform will not use your materials for purposes beyond these."
      ),
    },
    {
      heading: t("6. 付费、算力与账户", "6. Payment, Credits & Account"),
      body: t(
        "部分功能按算力或套餐计费。算力一经消耗不予退还，具体计费规则、套餐与有效期以购买页面为准。本平台可能调整定价，调整将在生效前于平台内公布，不影响已购买的算力。",
        "Some features are billed by compute (credits) usage or subscription plan. Consumed compute is non-refundable; the pricing page is the authoritative source for billing rules, plans, and validity periods. The Platform may adjust pricing; changes will be posted within the platform before taking effect and will not affect credits already purchased."
      ),
    },
    {
      heading: t("7. 知识产权侵权投诉", "7. Copyright & IP Complaints"),
      body: t(
        "若您认为本服务上的内容侵犯了您的知识产权，请通过 support@szyqai.com 向本平台提交通知，并提供权利证明、涉嫌侵权内容的描述及联系方式。本平台将依法及时处理，并可能移除相关内容。",
        "If you believe content on the services infringes your intellectual property rights, submit a notice to the Platform at support@szyqai.com with proof of your rights, a description of the allegedly infringing content, and your contact details. The Platform will act promptly in accordance with applicable law and may remove the content in question."
      ),
    },
    {
      heading: t("8. 免责声明", "8. “As-Is” Disclaimer"),
      body: t(
        "本服务及全部 AI 生成结果按“现状”与“现有”提供。AI 生成结果可能存在偏差、错误或不确定性，可能与现实不符，您应在使用前自行核验。本平台不对生成内容的准确性、适用性、合法性或商业效果作出任何明示或默示的保证。",
        "The services and all AI-generated results are provided “as is” and “as available.” AI-generated results may contain inaccuracies, errors, or uncertainty and may not reflect reality; you should verify them before use. The Platform makes no express or implied warranty as to the accuracy, fitness, legality, or commercial outcome of generated content."
      ),
    },
    {
      heading: t("9. 责任限制", "9. Limitation of Liability"),
      body: t(
        "在法律允许的最大范围内，本平台不对因使用或无法使用本服务所造成的间接、偶然、特殊或后果性损失承担责任。本平台对您的累计责任，以您在引起责任的事件发生前十二个月内就相关服务支付的费用为限。",
        "To the maximum extent permitted by law, the Platform is not liable for any indirect, incidental, special, or consequential damages arising from your use of or inability to use the services. The Platform’s aggregate liability to you is limited to the fees you paid for the relevant services in the twelve months preceding the event giving rise to the liability."
      ),
    },
    {
      heading: t("10. 用户赔偿", "10. Indemnification"),
      body: t(
        "因您违反本协议或《内容政策》、侵犯第三方权利，或因您上传的素材或生成并使用的内容而引起的任何第三方索赔、损失、责任或费用（包括合理的律师费），您应予以赔偿并使本平台免受损害。",
        "You agree to indemnify and hold the Platform harmless from any third-party claims, losses, liabilities, or expenses (including reasonable legal fees) arising from your breach of these Terms or the Content Policy, your infringement of third-party rights, or the materials you upload or the content you generate and use."
      ),
    },
    {
      heading: t("11. 服务终止", "11. Termination"),
      body: t(
        "您可随时停止使用并注销账户。若您违反本协议或《内容政策》，本平台可暂停或终止您对服务的访问。服务终止后，按性质应继续有效的条款（如知识产权、免责声明、责任限制、用户赔偿与适用法律）仍持续有效。",
        "You may stop using the services and close your account at any time. The Platform may suspend or terminate your access if you breach these Terms or the Content Policy. Provisions that by their nature should survive termination — including intellectual property, disclaimers, limitation of liability, indemnification, and governing law — continue to apply after termination."
      ),
    },
    {
      heading: t("12. 协议变更", "12. Changes to These Terms"),
      body: t(
        "本平台可能不时更新本协议。重大变更将在平台内公布，您在变更生效后继续使用即视为接受变更。如不同意变更，您应停止使用本服务。",
        "The Platform may update these Terms from time to time. Material changes will be posted within the platform, and your continued use after a change takes effect constitutes acceptance of it. If you do not agree to a change, you must stop using the services."
      ),
    },
    {
      heading: t("13. 适用法律", "13. Governing Law"),
      body: t(
        "本协议的订立、解释、履行与争议解决均适用中华人民共和国法律（不含港澳台地区法律）。因本协议产生的争议，双方应友好协商解决；协商不成的，提交本平台运营者所在地有管辖权的人民法院诉讼解决。",
        "The formation, interpretation, performance, and dispute resolution of these Terms are governed by the laws of the People’s Republic of China (excluding the laws of Hong Kong, Macau, and Taiwan). Disputes arising from these Terms should first be resolved through good-faith negotiation; failing that, they shall be submitted to the competent People’s Court at the location of the Platform’s operator."
      ),
    },
  ];

  return (
    <DocPage
      title={t("用户协议", "Terms of Service")}
      draftNote={t(
        "本协议为初稿，最终条款请经法律审核后确认。",
        "Draft — final terms pending legal review."
      )}
    >
      {sections.map((s, i) => (
        <DocSection key={i} heading={s.heading} body={s.body} />
      ))}
    </DocPage>
  );
}
