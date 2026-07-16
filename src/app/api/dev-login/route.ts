import { NextRequest, NextResponse } from "next/server";
import { setUserSessionCookies, startUserSession } from "@/lib/user-session";

const LOCAL_TEST_USERS: Record<string, string> = {
  a: "11111111-1111-4111-8111-111111111111",
  b: "d3b2d383-cf45-48e9-b0fb-ddc8a2f92d4b",
};

export async function GET(req: NextRequest) {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const requestedUser = (req.nextUrl.searchParams.get("user") || "").trim().toLowerCase();
  const userId = LOCAL_TEST_USERS[requestedUser] || process.env.DEV_USER_ID;
  if (!userId) {
    return NextResponse.json({ error: "DEV_USER_ID is not set" }, { status: 500 });
  }

  const sessionId = await startUserSession(userId, req);
  if (!sessionId) {
    return NextResponse.json(
      {
        error: "dev_session_unavailable",
        message: "本地测试用户不存在，或数据库暂时无法创建登录会话。",
      },
      { status: 503 },
    );
  }

  const nextPath = req.nextUrl.searchParams.get("next") || "/agent/inspiration";
  const safeNextPath = nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/agent/inspiration";
  const host = req.headers.get("host") || req.nextUrl.host;
  const protocol = req.headers.get("x-forwarded-proto") || req.nextUrl.protocol.replace(":", "") || "http";
  const res = NextResponse.redirect(`${protocol}://${host}${safeNextPath}`);
  setUserSessionCookies(res, userId, sessionId);
  return res;
}
