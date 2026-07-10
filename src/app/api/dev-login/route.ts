import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_OPTS, signUid } from "@/lib/session-cookie";
import { setUserSessionCookies, startUserSession } from "@/lib/user-session";

const SESSION_MAX_AGE = 60 * 60 * 24 * 7;
const LOCAL_TEST_USERS: Record<string, string> = {
  a: "11111111-1111-4111-8111-111111111111",
  b: "d3b2d383-cf45-48e9-b0fb-ddc8a2f92d4b",
};

export async function GET(req: NextRequest) {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.DEV_AUTH_BYPASS !== "1"
  ) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const requestedUser = (req.nextUrl.searchParams.get("user") || "").trim().toLowerCase();
  const userId = LOCAL_TEST_USERS[requestedUser] || process.env.DEV_USER_ID;
  if (!userId) {
    return NextResponse.json({ error: "DEV_USER_ID is not set" }, { status: 500 });
  }

  const nextPath = req.nextUrl.searchParams.get("next") || "/agent/inspiration";
  const safeNextPath = nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/agent/inspiration";
  const host = req.headers.get("host") || req.nextUrl.host;
  const protocol = req.headers.get("x-forwarded-proto") || req.nextUrl.protocol.replace(":", "") || "http";
  const res = NextResponse.redirect(`${protocol}://${host}${safeNextPath}`);

  const sessionId = await startUserSession(userId, req);
  if (sessionId) {
    setUserSessionCookies(res, userId, sessionId);
    return res;
  }

  res.cookies.set("szyqai_auth", "valid", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  res.cookies.set("engintel_uid", signUid(userId), SESSION_COOKIE_OPTS);
  return res;
}
