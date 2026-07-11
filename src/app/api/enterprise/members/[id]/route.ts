import { NextRequest, NextResponse } from "next/server";
import { removeEnterpriseMember } from "@/lib/enterprise-accounts";
import { inactiveSessionResponse, resolveActiveUserSession } from "@/lib/user-session";

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await resolveActiveUserSession(req);
  if (!session.ok || !session.userId) return inactiveSessionResponse(session);
  const { id } = await params;
  const removed = await removeEnterpriseMember(session.userId, id);
  if (!removed) return NextResponse.json({ error: "无权操作或成员不存在" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
