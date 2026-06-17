import { NextResponse } from "next/server";
import { getSiteContent } from "@/lib/site-content-store";

// GET /api/site-content — 公开读取官网内容配置（无需鉴权）。
//
// 给客户端 / 第三方读当前配置。/official 页面本身是服务端直接读 getSiteContent()，
// 不依赖这个端点；此端点供需要在浏览器侧获取配置的场景使用，并 fail-soft：
// getSiteContent() 永不抛错，表/行缺失即返回种子默认。
export const dynamic = "force-dynamic";

export async function GET() {
  const content = await getSiteContent();
  return NextResponse.json({ content });
}
