"use client";

import { useI18n } from "@/components/uiPrefs";
import { DocPage, DocSection } from "@/components/DocPage";

export default function GuidePage() {
  const { t } = useI18n();

  const sections = [
    {
      heading: t("生成商业图片（生图）", "Generate Commercial Images"),
      body: t(
        "上传商品照片，选择交付类型，AI 即可生成可直接用于电商的商业图片。",
        "Upload a product photo, pick a deliverable type, and let AI generate commercial-ready e-commerce images."
      ),
      steps: [
        t(
          "在左侧点击「灵感」进入生成页，上传清晰的商品照片（建议白底或纯净背景）。",
          "Open “Inspiration” in the left sidebar and upload a clear product photo (a white or clean background works best)."
        ),
        t(
          "选择平台与交付类型：主图、场景图或白底图。",
          "Choose your platform and deliverable type: main image, scene image, or white-background image."
        ),
        t(
          "用一句话描述你想要的画面或卖点，点击生成。",
          "Describe the scene or selling point in one sentence, then hit generate."
        ),
        t(
          "AI 会先将描述扩写为 3 个候选提示词，选择最合适的一个开始生成。",
          "AI first expands your brief into 3 candidate prompts — pick the best one to start generation."
        ),
        t(
          "生成完成后可下载，或保存到「我的资产」。",
          "When it’s done, download the result or save it to “My Assets.”"
        ),
      ],
    },
    {
      heading: t("生成营销视频（视频生产）", "Generate Marketing Videos"),
      body: t(
        "将商品图或创意转化为短视频，适合信息流广告与社媒投放。",
        "Turn a product image or idea into a short video, ideal for feed ads and social campaigns."
      ),
      steps: [
        t("在生成页切换到「视频」模式。", "Switch to “Video” mode on the generation page."),
        t(
          "上传商品图，并描述镜头、动作或氛围。",
          "Upload a product image and describe the shot, motion, or mood you want."
        ),
        t(
          "选择视频模型（如 SeedDance、Veo3）与画面比例。",
          "Choose a video model (e.g. SeedDance, Veo3) and aspect ratio."
        ),
        t(
          "点击生成，等待视频渲染完成后预览与下载。",
          "Click generate, then preview and download once rendering finishes."
        ),
      ],
    },
    {
      heading: t("生成详情图（详情图）", "Generate Detail Pages"),
      body: t(
        "一键生成多段式商品详情页，自动规划卖点结构与版式。",
        "Generate a multi-section product detail page in one click, with selling points and layout planned automatically."
      ),
      steps: [
        t(
          "进入详情图生成入口，上传商品图并填写品类与核心卖点。",
          "Open the detail-page entry, upload your product image, and enter the category and key selling points."
        ),
        t(
          "选择国内或国际电商格式（决定详情页的版块结构）。",
          "Choose the domestic or international e-commerce format (this sets the section structure)."
        ),
        t(
          "点击生成，系统会将详情页分段并行生成。",
          "Click generate — the system builds each section in parallel."
        ),
        t(
          "各版块完成后即时展示，可单独替换或整体下载。",
          "Sections appear as they finish; replace any one individually or download the whole page."
        ),
      ],
    },
    {
      heading: t("资产管理（我的资产 / 项目）", "Asset Management"),
      body: t(
        "所有生成结果都可保存与检索，方便复用与管理。",
        "Every generated result can be saved and searched, so it’s easy to reuse and manage."
      ),
      steps: [
        t("在「我的资产」查看你的项目与收藏。", "Browse your projects and favorites under “My Assets.”"),
        t(
          "用名称搜索，或用时间筛选（今天 / 最近7天 / 最近30天）快速定位。",
          "Search by name, or use the time filter (Today / Last 7 days / Last 30 days) to find things fast."
        ),
        t(
          "点击「新建项目」直接进入生成页开始创作。",
          "Click “New Project” to jump straight into the generation page and start creating."
        ),
      ],
    },
    {
      heading: t("API 接入", "API Access"),
      body: t(
        "通过 API 在你自己的系统中以编程方式调用 ENGINTEL 的生成能力。",
        "Call ENGINTEL’s generation capabilities programmatically from your own systems via the API."
      ),
      steps: [
        t(
          "在左侧边栏点击「API」按钮，打开 API 密钥管理。",
          "Click the “API” button in the left sidebar to open API key management."
        ),
        t(
          "复制你的专属密钥并妥善保管（完整密钥仅在复制时可见）。",
          "Copy your key and store it safely — the full key is only shown when you copy it."
        ),
        t(
          "如密钥泄露，可随时重新生成；旧密钥将立即失效。",
          "If a key is exposed, regenerate it any time — the old key is revoked immediately."
        ),
        t(
          "在请求中携带密钥，即可调用生成接口。",
          "Include the key in your requests to call the generation endpoints."
        ),
      ],
    },
  ];

  return (
    <DocPage
      title={t("用户指南", "User Guide")}
      subtitle={t(
        "了解 ENGINTEL 的核心功能与使用流程。",
        "Learn ENGINTEL’s core features and how to use them."
      )}
    >
      {sections.map((s, i) => (
        <DocSection key={i} heading={s.heading} body={s.body} steps={s.steps} />
      ))}
    </DocPage>
  );
}
