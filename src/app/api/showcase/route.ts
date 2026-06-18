import { NextResponse } from "next/server";
import { getShowcase } from "@/lib/showcase-store";

// GET /api/showcase — 公开读取创意页画廊卡片（无需鉴权）。
//
// 给创意页 MasonryShowcase（"use client"）在浏览器侧拉取当前卡片配置；fail-soft：
// getShowcase() 永不抛错，表/行缺失即返回种子默认（DEFAULT_SHOWCASE）。
export const dynamic = "force-dynamic";

export async function GET() {
  const cards = await getShowcase();
  return NextResponse.json({ cards });
}
