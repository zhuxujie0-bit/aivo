import { NextRequest, NextResponse } from "next/server";
import { saveFeedback, MAX_MESSAGE_LENGTH, MAX_PAGE_LENGTH } from "@/lib/feedback";

// POST /api/feedback — durable user feedback capture.
// Contract: .team/contracts/feedback.md
// Auth: registered in src/proxy.ts PROTECTED_PREFIXES (requires szyqai_auth cookie).
export async function POST(req: NextRequest) {
  // Malformed JSON → 400, never a 500.
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式有误" }, { status: 400 });
  }

  const raw = body as { message?: unknown; page?: unknown };

  if (typeof raw.message !== "string") {
    return NextResponse.json({ error: "反馈内容不能为空" }, { status: 400 });
  }
  const message = raw.message.trim();
  if (message.length === 0) {
    return NextResponse.json({ error: "反馈内容不能为空" }, { status: 400 });
  }
  if (message.length > MAX_MESSAGE_LENGTH) {
    return NextResponse.json({ error: "反馈内容过长" }, { status: 400 });
  }

  // page is optional context (e.g. current route). Bound it defensively.
  let page: string | null = null;
  if (typeof raw.page === "string" && raw.page.trim().length > 0) {
    page = raw.page.trim().slice(0, MAX_PAGE_LENGTH);
  }

  try {
    const stored = await saveFeedback(message, page);
    if (!stored) {
      // Both Supabase and the file fallback failed — generic message only.
      return NextResponse.json({ error: "反馈提交失败，请稍后再试" }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[feedback] POST failed:", String(err));
    return NextResponse.json({ error: "反馈提交失败，请稍后再试" }, { status: 500 });
  }
}
