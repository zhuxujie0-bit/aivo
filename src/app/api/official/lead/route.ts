import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/pg";

// ── 官网「了解产品」线索收集（公开，无需鉴权）──────────────────────────────────
//
// POST /api/official/lead — Hero「了解产品」表单提交，写入 official_leads 表。
// 建表 SQL 见 sql/official_leads.sql（在 VPS 的 PostgreSQL 执行一次即可）。
// DATABASE_URL 未配置（如本地）→ 返回 503，前端提示改扫码联系；线上配好库即生效。
//
// 全部参数化查询；字段做必填/格式/长度校验，防滥用。

export const dynamic = "force-dynamic";

const MAX = 500;

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "无效的请求" }, { status: 400 });
  }

  const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const name = s(body.name);
  const phone = s(body.phone);
  const company = s(body.company);
  const title = s(body.title);
  const industry = s(body.industry);
  const email = s(body.email);
  const need = s(body.need);

  if (!name || !phone || !company || !title || !industry || !need) {
    return NextResponse.json({ error: "请填写所有必填项" }, { status: 400 });
  }
  if (!/^1[3-9]\d{9}$/.test(phone)) {
    return NextResponse.json({ error: "请输入有效的手机号" }, { status: 400 });
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "请输入有效的企业邮箱" }, { status: 400 });
  }
  if ([name, phone, company, title, industry, email, need].some((v) => v.length > MAX)) {
    return NextResponse.json({ error: "字段内容过长" }, { status: 400 });
  }

  const pool = getPool();
  if (!pool) {
    // 本地/未配库：不报错地告诉前端走扫码联系。
    console.error("[official/lead] DATABASE_URL 未配置，线索未入库");
    return NextResponse.json({ error: "服务暂不可用，请扫码添加微信联系我们" }, { status: 503 });
  }

  try {
    const ua = req.headers.get("user-agent")?.slice(0, MAX) ?? null;
    const referer = req.headers.get("referer")?.slice(0, MAX) ?? null;
    await pool.query(
      `INSERT INTO official_leads
         (name, phone, company, title, industry, email, need, user_agent, referer)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [name, phone, company, title, industry, email || null, need, ua, referer],
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[official/lead] insert failed:", String(err));
    return NextResponse.json({ error: "提交失败，请稍后再试" }, { status: 500 });
  }
}
