import { NextRequest, NextResponse } from 'next/server'

// Users are stored in USERS_JSON env var as:
// [{"username":"admin","password":"yourpassword"},{"username":"user1","password":"pass2"}]
// Falls back to ACCESS_CODE env var (single shared password) if USERS_JSON is not set.

export async function POST(req: NextRequest) {
  const { username, password } = await req.json()

  const usersJson = process.env.USERS_JSON
  if (usersJson) {
    let users: { username: string; password: string }[]
    try {
      users = JSON.parse(usersJson)
    } catch {
      return NextResponse.json({ error: '服务器配置错误' }, { status: 500 })
    }
    const match = users.find(
      u => u.username === username && u.password === password
    )
    if (!match) {
      return NextResponse.json({ error: '用户名或密码错误' }, { status: 401 })
    }
    const res = NextResponse.json({ ok: true })
    res.cookies.set('szyqai_auth', 'valid', {
      httpOnly: true, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 7,
    })
    res.cookies.set('szyqai_user', match.username, {
      httpOnly: false, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 7,
    })
    return res
  }

  // Legacy fallback: single shared password (ACCESS_CODE)
  const code = password || username
  if (code !== process.env.ACCESS_CODE) {
    return NextResponse.json({ error: '密码错误' }, { status: 401 })
  }
  const res = NextResponse.json({ ok: true })
  res.cookies.set('szyqai_auth', 'valid', {
    httpOnly: true, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 7,
  })
  return res
}
