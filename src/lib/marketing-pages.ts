// Content dictionary for the public marketing pages under /p/[slug].
//
// These are lightweight, professional placeholder pages linked from the
// homepage footer. They live OUTSIDE /agent on purpose — the proxy
// (src/proxy.ts) login-gates everything under /agent, and the footer is on the
// public homepage, so every footer destination must be publicly reachable.
//
// Shape: slug → { titleZh, titleEn, sections }. titleZh drives the page title
// and titleEn the bilingual subtitle; section bodies lead in Chinese (the page
// renders static strings, so it does not language-switch at runtime).
//
// Contact details below are real and shared across pages:
//   support email · support@szyqai.com
//   WeChat · 通过官网「预约咨询」扫码添加，与团队直接沟通。

export const SUPPORT_EMAIL = "support@szyqai.com";

export interface MarketingSection {
  heading: string;
  body: string;
}

export interface MarketingPage {
  titleZh: string;
  titleEn: string;
  sections: MarketingSection[];
}

export const MARKETING_PAGES: Record<string, MarketingPage> = {
  about: {
    titleZh: "关于我们",
    titleEn: "About Us",
    sections: [
      {
        heading: "我们是谁",
        body: "SZYQ AI 是一家专注于电商内容生产的人工智能公司。我们用生成式 AI 帮助商家把一张产品照片，快速变成可直接上架的主图、详情页、营销视频与多平台文案。",
      },
      {
        heading: "我们的使命",
        body: "让每一位电商从业者，无论团队大小，都能以更低的成本产出专业级的视觉与文案内容，把更多时间留给经营本身。",
      },
      {
        heading: "我们服务的客户",
        body: "我们的产品覆盖小红书、淘宝、Shopee、TikTok Shop 等主流电商平台，服务对象包括品牌商家、跨境卖家与内容代运营团队。",
      },
    ],
  },
  careers: {
    titleZh: "招贤纳士",
    titleEn: "Careers",
    sections: [
      {
        heading: "和我们一起成长",
        body: "我们是一支由算法、产品与电商运营背景成员组成的团队，正在快速扩张。如果你对生成式 AI 与电商内容的结合充满热情，我们期待与你同行。",
      },
      {
        heading: "在招方向",
        body: "我们持续招募算法工程师、全栈工程师、产品经理与内容策略岗位。具体在招职位会不定期更新，欢迎随时投递。",
      },
      {
        heading: "如何申请",
        body: `请将简历发送至 ${SUPPORT_EMAIL}，并在邮件标题注明应聘岗位。我们会在收到后尽快与合适的候选人取得联系。`,
      },
    ],
  },
  press: {
    titleZh: "媒体报道",
    titleEn: "Press & Media",
    sections: [
      {
        heading: "媒体合作",
        body: "我们欢迎媒体朋友报道 SZYQ AI 的产品进展与行业观点。如需采访、品牌素材或高管交流，请通过下方邮箱与我们联系。",
      },
      {
        heading: "品牌素材",
        body: "标志、产品截图与公司介绍等品牌素材可应请求提供。请说明用途与刊发渠道，我们会安排对应的资料包。",
      },
      {
        heading: "联系媒体团队",
        body: `媒体咨询请发送至 ${SUPPORT_EMAIL}，我们会转交至相关负责人。`,
      },
    ],
  },
  contact: {
    titleZh: "联系我们",
    titleEn: "Contact Us",
    sections: [
      {
        heading: "客户支持",
        body: `有任何使用问题或合作意向，欢迎随时联系我们。客户支持邮箱：${SUPPORT_EMAIL}，我们会在工作日尽快回复。`,
      },
      {
        heading: "微信咨询",
        body: "你也可以通过官网首页的「预约咨询」入口扫码添加我们的企业微信，与团队成员直接沟通，获取针对你品类与平台的内容方案。",
      },
      {
        heading: "商务合作",
        body: `渠道、代理与生态合作请同样发送至 ${SUPPORT_EMAIL}，并简要说明合作设想，我们会安排对应同事跟进。`,
      },
    ],
  },
  insights: {
    titleZh: "行业洞察",
    titleEn: "Industry Insights",
    sections: [
      {
        heading: "我们关注什么",
        body: "我们持续研究电商内容的趋势变化——从平台视觉规范、转化率优化，到 AI 生成内容在主图与详情页中的实际应用，并把这些经验沉淀进产品。",
      },
      {
        heading: "内容方法论",
        body: "好的电商内容不只是好看，更要服务于转化。我们围绕平台调性、目标人群心理与卖点表达，构建可复用的提示词与排版框架。",
      },
      {
        heading: "更多内容即将上线",
        body: "我们正在整理一系列行业洞察与实战案例文章，敬请期待。如对某一话题感兴趣，欢迎来信告诉我们。",
      },
    ],
  },
  support: {
    titleZh: "帮助中心",
    titleEn: "Help Center",
    sections: [
      {
        heading: "如何获得帮助",
        body: `登录后可在应用内查看「用户指南」了解完整功能；若仍有疑问，可随时发送邮件至 ${SUPPORT_EMAIL}，由人工客服为你解答。`,
      },
      {
        heading: "常见问题",
        body: "关于生成额度、图片清晰度、平台适配与下载格式等常见问题，我们都在应用内的用户指南中做了说明，建议先行查阅。",
      },
      {
        heading: "微信人工咨询",
        body: "如需更即时的协助，可通过官网首页「预约咨询」扫码添加企业微信，与团队一对一沟通。",
      },
    ],
  },
  status: {
    titleZh: "服务状态",
    titleEn: "Service Status",
    sections: [
      {
        heading: "运行状态",
        body: "SZYQ AI 的图片与视频生成服务正常运行。我们会持续监控各项服务的可用性与生成质量。",
      },
      {
        heading: "维护与公告",
        body: "如遇计划内维护或服务波动，我们会在此页面与应用内同步说明。维护通常安排在使用低峰时段，尽量降低对你的影响。",
      },
      {
        heading: "遇到问题？",
        body: `如果你遇到生成失败或服务异常，欢迎发送邮件至 ${SUPPORT_EMAIL}，并附上具体时间与截图，便于我们快速排查。`,
      },
    ],
  },
  terms: {
    titleZh: "服务条款",
    titleEn: "Terms of Service",
    sections: [
      {
        heading: "条款概述",
        body: "在使用 SZYQ AI 的产品与服务前，请阅读并同意本服务条款。使用本服务即视为你已接受这些条款。本页面为概要说明，完整条款以应用内正式版本为准。",
      },
      {
        heading: "使用规范",
        body: "你应确保上传的素材拥有合法权利，并对生成内容的使用负责。请勿利用本服务从事侵权、欺诈或违反法律法规的活动。",
      },
      {
        heading: "条款更新",
        body: `我们可能不时更新本条款，更新后会在本页面发布。如对条款有任何疑问，请联系 ${SUPPORT_EMAIL}。`,
      },
    ],
  },
  privacy: {
    titleZh: "隐私政策",
    titleEn: "Privacy Policy",
    sections: [
      {
        heading: "我们如何对待你的数据",
        body: "我们重视你的隐私。本政策说明我们在你使用 SZYQ AI 时如何收集、使用与保护信息。本页面为概要说明，完整政策以应用内正式版本为准。",
      },
      {
        heading: "信息的收集与使用",
        body: "我们仅在提供与改进服务所必需的范围内收集信息，例如账户信息与你上传用于生成的素材。我们不会将你的信息用于约定之外的用途。",
      },
      {
        heading: "你的权利与联系方式",
        body: `你有权查询、更正或删除你的个人信息。如需行使相关权利或了解更多，请联系 ${SUPPORT_EMAIL}。`,
      },
    ],
  },
  compliance: {
    titleZh: "合规说明",
    titleEn: "Compliance",
    sections: [
      {
        heading: "合规承诺",
        body: "SZYQ AI 由中国境内注册的公司运营，依法持有营业执照。我们在数据处理、内容生成与平台合作中，遵循适用的法律法规与平台规范。",
      },
      {
        heading: "内容合规",
        body: "我们对生成内容设有基础的合规审核机制，禁止生成违法违规内容。商家在使用生成结果时，仍需遵守各电商平台的内容与广告规范。",
      },
      {
        heading: "合规咨询",
        body: `如对我们的合规实践有任何疑问，欢迎发送邮件至 ${SUPPORT_EMAIL}。`,
      },
    ],
  },
};

export function getMarketingPage(slug: string): MarketingPage | undefined {
  // Guard against prototype keys (e.g. /p/__proto__) so unknown slugs always
  // resolve to undefined → notFound(), never an inherited Object member.
  return Object.prototype.hasOwnProperty.call(MARKETING_PAGES, slug)
    ? MARKETING_PAGES[slug]
    : undefined;
}
