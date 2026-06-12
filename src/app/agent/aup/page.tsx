"use client";

import { useI18n } from "@/components/uiPrefs";
import { DocPage, DocSection } from "@/components/DocPage";

export default function AupPage() {
  const { t } = useI18n();

  const prohibited = [
    t(
      "侵犯第三方知识产权：未经授权使用他人的商标、品牌标识、受版权保护的角色、产品外观或设计。",
      "Infringing third-party intellectual property: unauthorized use of others’ trademarks, brand logos, copyrighted characters, product appearance, or designs."
    ),
    t(
      "未经授权的人物肖像与深度伪造：在未取得授权的情况下生成可识别的真实人物（包括名人、公众人物）的肖像，或制作具有误导性的深度伪造（deepfake）内容。",
      "Unauthorized likeness & deepfakes: generating the likeness of identifiable real people (including celebrities and public figures) without authorization, or creating misleading deepfake content."
    ),
    t(
      "违法、暴力或令人不适的内容：违反法律法规、宣扬暴力或仇恨、涉及色情或裸露（NSFW）、或任何危害未成年人的内容。",
      "Unlawful, violent, or objectionable content: anything that violates laws or regulations, promotes violence or hatred, contains pornographic or nude (NSFW) material, or endangers minors."
    ),
    t(
      "虚假或误导性商业宣传：捏造产品功效、伪造资质或认证、虚标价格或来源，或以其他方式误导消费者的电商内容。",
      "False or misleading commercial claims: fabricated product efficacy, forged qualifications or certifications, false pricing or origin, or any e-commerce content that otherwise misleads consumers."
    ),
    t(
      "仿冒、欺诈与误导性身份：仿冒他人或其他品牌、伪造官方背书，或以欺骗、钓鱼为目的的内容。",
      "Impersonation, fraud & deceptive identity: impersonating others or other brands, faking official endorsements, or content intended to deceive or phish."
    ),
    t(
      "误导性政治或敏感内容：生成可能误导公众的政治人物、政治事件或社会敏感事件的描绘。",
      "Misleading political or sensitive content: depictions of political figures, political events, or socially sensitive events that may mislead the public."
    ),
  ];

  return (
    <DocPage
      title={t("内容政策", "Content Policy")}
      draftNote={t(
        "本政策为初稿，最终条款请经法律审核后确认。",
        "Draft — final policy pending legal review."
      )}
    >
      <DocSection
        heading={t("1. 政策范围", "1. Scope")}
        body={t(
          "本《内容政策》适用于您通过 ENGINTEL 上传、生成或分发的全部内容，并构成《用户协议》不可分割的一部分。本平台为 AI 电商图片与视频生成工具，您须对所生成内容的合法性与合规性负责。",
          "This Content Policy applies to all content you upload, generate, or distribute through ENGINTEL and forms an integral part of the Terms of Service. As an AI e-commerce image and video generation tool, the Platform requires you to be responsible for the legality and compliance of the content you generate."
        )}
      />

      <DocSection
        heading={t("2. 禁止生成的内容", "2. Prohibited Content")}
        body={t(
          "您不得使用本服务上传、生成或分发以下类别的内容：",
          "You may not use the services to upload, generate, or distribute content in the following categories:"
        )}
        steps={prohibited}
      />

      <DocSection
        heading={t("3. 违规处理", "3. Enforcement")}
        body={t(
          "若内容违反本政策，本平台可在不另行通知的情况下移除相关内容、限制相关功能，或暂停乃至终止您的账户。对涉嫌违法的行为，本平台可依法向有关主管部门报告并配合调查。",
          "If content violates this Policy, the Platform may remove it, restrict the relevant features, or suspend or terminate your account without prior notice. For conduct suspected of being unlawful, the Platform may report to and cooperate with the competent authorities as required by law."
        )}
      />

      <DocSection
        heading={t("4. 举报", "4. Reporting Violations")}
        body={t(
          "如您发现违反本政策的内容，或认为某项内容侵犯了您的权利，请通过 support@szyqai.com 向我们举报，并提供尽可能详细的说明，我们将及时核实处理。",
          "If you encounter content that violates this Policy, or believe content infringes your rights, please report it to us at support@szyqai.com with as much detail as possible. We will review and act promptly."
        )}
      />
    </DocPage>
  );
}
