import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "宁波引擎数智人工智能有限公司 — AI产业落地服务平台",
  description:
    "深耕AI实体场景落地，为政府、园区、行业龙头与中小企业提供从战略咨询、技术选型到落地实施的端到端AI服务。两大核心产品覆盖内容生产与品牌曝光全链路。",
};

// 裸域 szyqai.com/ 的落地路由：
//  · 已登录用户 → 进入应用 /agent/inspiration（保持原行为不变）
//  · 其余访客   → 重定向到母公司官网首页 /official（Veldara 改版）
// 旧的 SZYQ-AI 产品营销页 <EnterpriseHome /> 组件仍在仓库中，只是不再挂在裸域根路由上。
export default async function Home() {
  const cookieStore = await cookies();
  const auth = cookieStore.get("szyqai_auth");
  if (auth?.value === "valid") redirect("/agent/inspiration");
  redirect("/official");
}
