import { NextResponse } from "next/server";

export async function POST() {
  const res = NextResponse.json({ ok: true });

  const cookieNames = [
    "szyqai_auth",
    "engintel_uid",
    "szyqai_user_id",
    "szyqai_user_phone",
    "szyqai_user_name",
    "szyqai_user_avatar",
    "szyqai_user",
  ];

  for (const name of cookieNames) {
    // httpOnly variant
    res.cookies.set(name, "", { expires: new Date(0), path: "/" });
    // non-httpOnly variant (for client-readable cookies)
    res.cookies.set(name, "", {
      httpOnly: false, sameSite: "lax", path: "/", maxAge: 0,
    });
  }

  return res;
}
