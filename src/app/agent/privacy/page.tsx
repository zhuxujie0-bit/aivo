"use client";

import { useI18n } from "@/components/uiPrefs";
import { DocPage, DocSection } from "@/components/DocPage";

export default function PrivacyPage() {
  const { t } = useI18n();

  const sections = [
    {
      heading: t("1. 收集的信息", "1. Information We Collect"),
      body: t(
        "我们可能收集：(a) 您注册时提供的账户信息；(b) 您为生成图片或视频而上传的商品素材、图片与提示词；(c) 您使用服务过程中产生的生成记录、操作日志、设备与浏览器信息。我们仅收集提供服务所必需的信息。",
        "We may collect: (a) the account information you provide at registration; (b) the product materials, images, and prompts you upload to generate images or videos; and (c) the generation records, activity logs, and device and browser information produced while you use the services. We collect only the information necessary to provide the services."
      ),
    },
    {
      heading: t("2. 信息用途", "2. How We Use Information"),
      body: t(
        "收集的信息用于提供与改进生成服务、完成图片与视频生成、维护账户与平台安全、进行必要的运营分析，以及在您同意的范围内与您沟通。我们不会将您的个人信息出售给第三方。",
        "Collected information is used to provide and improve the generation services, complete image and video generation, maintain account and platform security, perform necessary operational analytics, and communicate with you within the scope of your consent. We do not sell your personal information to third parties."
      ),
    },
    {
      heading: t("3. 第三方模型处理与跨境数据传输", "3. Third-Party Model Processing & Cross-Border Transfer"),
      body: t(
        "图片与视频生成由第三方 AI 模型提供商（如 fal.ai、OpenAI）处理。为完成生成，您上传的素材与提示词将被传输至这些提供商，其服务器可能位于中华人民共和国境外。根据《个人信息保护法》，向境外提供个人信息需取得您的单独同意；使用相关生成功能即表示您同意此项跨境传输。我们仅在提供服务所必需的范围内共享数据。",
        "Image and video generation is handled by third-party AI model providers (such as fal.ai and OpenAI). To perform generation, the materials and prompts you upload are transmitted to these providers, whose servers may be located outside the People’s Republic of China. Under the Personal Information Protection Law (PIPL), providing personal information abroad requires your separate consent; by using the relevant generation features you consent to this cross-border transfer. We share data only as necessary to deliver the service."
      ),
    },
    {
      heading: t("4. 数据存储与安全", "4. Data Storage & Security"),
      body: t(
        "我们采取合理的技术与管理措施（包括访问控制与加密传输）保护您的数据。生成结果与素材存储于云端服务，您可在「我的资产」中查看与管理。但请注意，任何互联网传输或存储方式均无法保证绝对安全。",
        "We apply reasonable technical and organizational measures — including access controls and encrypted transmission — to protect your data. Generated results and materials are stored in cloud services and can be viewed and managed under “My Assets.” Please note, however, that no method of internet transmission or storage can be guaranteed absolutely secure."
      ),
    },
    {
      heading: t("5. 数据保留", "5. Data Retention"),
      body: t(
        "我们仅在实现收集目的所必需的期间内保留您的个人信息与生成内容，或在法律法规要求的期限内保留。您删除生成内容或注销账户后，我们将在合理期限内删除或匿名化相关数据，但法律要求保留的除外。",
        "We retain your personal information and generated content only for as long as necessary to fulfill the purposes for which it was collected, or for any period required by law. After you delete generated content or close your account, we will delete or anonymize the related data within a reasonable period, except where retention is required by law."
      ),
    },
    {
      heading: t("6. Cookie 与本地存储", "6. Cookies & Local Storage"),
      body: t(
        "我们使用 Cookie 与浏览器本地存储来维持登录状态并记住您的偏好（如语言与主题）。您可通过浏览器设置管理或清除这些数据，但部分功能可能因此受限。",
        "We use cookies and browser local storage to keep you signed in and remember your preferences (such as language and theme). You can manage or clear these through your browser settings, though some features may be limited as a result."
      ),
    },
    {
      heading: t("7. 您的权利", "7. Your Rights"),
      body: t(
        "根据《个人信息保护法》等适用法律，您有权访问、复制、更正、补充或删除您的个人信息与生成内容，撤回您此前作出的同意（包括跨境传输同意），以及注销账户。行使上述权利，请通过下方方式联系我们。",
        "Under the Personal Information Protection Law (PIPL) and other applicable laws, you have the right to access, copy, correct, supplement, or delete your personal information and generated content, to withdraw consent you previously gave (including consent to cross-border transfer), and to close your account. To exercise these rights, contact us using the details below."
      ),
    },
    {
      heading: t("8. 政策更新", "8. Policy Updates"),
      body: t(
        "我们可能不时更新本隐私政策，重大变更将在平台内公布。您在变更生效后继续使用即视为知悉相关更新。",
        "We may update this Privacy Policy from time to time; material changes will be posted within the platform. Your continued use after a change takes effect indicates that you are aware of the update."
      ),
    },
    {
      heading: t("9. 联系方式", "9. Contact Us"),
      body: t(
        "如对本隐私政策或您的个人信息有任何疑问或请求，请联系：support@szyqai.com。",
        "If you have any questions or requests regarding this Privacy Policy or your personal information, please contact: support@szyqai.com."
      ),
    },
  ];

  return (
    <DocPage
      title={t("隐私政策", "Privacy Policy")}
      draftNote={t(
        "本政策为初稿，最终条款请经法律审核后确认。",
        "Draft — final policy pending legal review."
      )}
    >
      {sections.map((s, i) => (
        <DocSection key={i} heading={s.heading} body={s.body} />
      ))}
    </DocPage>
  );
}
