import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/credit-guard";
import { listProjects } from "@/lib/projects-store";

export const maxDuration = 15;

// GET /api/projects — 当前登录用户的项目列表(卡片元数据,按 updated_at 倒序)。
//
// 项目从 localStorage 迁到服务端 PG,按账号跨设备/浏览器同步。身份由 cookie
// (engintel_uid / szyqai_user_id) 解析;未登录或 DB 不可用 → 返回 { projects: [] }
// (200,不 401)——列表是只读的,降级为空即可,前端不报错。owner 隔离在数据层
// (listProjects 只取 user_id 匹配的行)。
export async function GET(req: NextRequest) {
  const userId = resolveUserId(req);
  if (!userId) return NextResponse.json({ projects: [] });
  const projects = await listProjects(userId);
  return NextResponse.json({ projects });
}
