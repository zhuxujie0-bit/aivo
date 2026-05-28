import { NextRequest, NextResponse } from 'next/server'

export async function POST(req: NextRequest) {
  const { code } = await req.json()

  if (code !== process.env.ACCESS_CODE) {
    return NextResponse.json({ error: '密码错误' }, { status: 401 })
  }

  const res = NextResponse.json({ ok: true })
  res.cookies.set('szyqai_auth', 'valid', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 7, // 7 days
  })
  return res
}
