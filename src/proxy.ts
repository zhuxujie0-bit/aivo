import { NextRequest, NextResponse } from 'next/server'
import {
  clearUserSessionCookies,
  inactiveSessionResponse,
  resolveRequestSession,
} from '@/lib/user-session'

// NOTE: /api/sms/send and /api/sms/verify are intentionally PUBLIC (a user
// logging in is not yet authenticated). /api/account is PROTECTED.
// NOTE: /api/credits/ledger and /api/referrals/me are deliberately NOT here:
// they self-guard via the signed engintel_uid cookie and return a clean 401 (not a
// redirect) so the frontend can react in-place instead of bouncing to /login.
const PROTECTED_PREFIXES = ['/agent', '/api/enterprise', '/api/agent', '/api/generate', '/api/expand-prompt', '/api/video-storyboard', '/api/storyboard-frames', '/api/storyboard-video', '/api/chat', '/api/upload', '/api/add-overlay', '/api/generate-detail-page', '/api/payment/create', '/api/payment/status', '/api/video-status', '/api/ai-tool', '/api/download', '/api/download-video', '/api/export', '/api/merge', '/api/api-key', '/api/feedback', '/api/generations', '/api/account', '/api/voice-clone', '/api/extract-script', '/api/extract-video', '/api/rewrite-script', '/api/tts', '/api/spokesperson', '/api/projects', '/api/hotel-promo', '/api/clip', '/api/clip-status', '/api/clip-reframe', '/api/queue']

// ── Admin gate (fully independent of the user szyqai_auth cookie) ────────────
// Everything under /admin and /api/admin requires the engintel_admin cookie,
// EXCEPT the login page (/admin/login) and the auth API (/api/admin/auth) which
// must stay reachable to obtain that cookie in the first place.
const ADMIN_COOKIE = 'engintel_admin'
const ADMIN_SESSION_VERSION = 'v1'

function adminSessionSecret(): string | null {
  return process.env.ADMIN_SESSION_SECRET
    || process.env.SESSION_SECRET
    || process.env.ADMIN_PASSWORD
    || null
}

function adminSessionMessage(expiresAt: number): string {
  return `aivo-admin:${ADMIN_SESSION_VERSION}:${expiresAt}`
}

function fromHex(value: string): ArrayBuffer {
  return Uint8Array.from(
    value.match(/.{2}/g) ?? [],
    byte => Number.parseInt(byte, 16),
  ).buffer as ArrayBuffer
}

async function hasValidAdminCookie(req: NextRequest): Promise<boolean> {
  const value = req.cookies.get(ADMIN_COOKIE)?.value
  const secret = adminSessionSecret()
  if (!value || !secret) return false
  const [version, rawExpiresAt, signature, ...rest] = value.split('.')
  if (
    rest.length > 0
    || version !== ADMIN_SESSION_VERSION
    || !/^\d+$/.test(rawExpiresAt ?? '')
    || !/^[a-f0-9]{64}$/.test(signature ?? '')
  ) {
    return false
  }
  const expiresAt = Number(rawExpiresAt)
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(Date.now() / 1000)) {
    return false
  }
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  return crypto.subtle.verify(
    'HMAC',
    key,
    fromHex(signature),
    new TextEncoder().encode(adminSessionMessage(expiresAt)),
  )
}

function isAdminPath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/') || pathname.startsWith('/api/admin')
}

function isAdminPublic(pathname: string): boolean {
  return pathname === '/admin/login' || pathname.startsWith('/api/admin/auth')
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl

  // 0) DEV-ONLY 本地免登录开关 —— 仅在 `npm run dev`(NODE_ENV==='development') 下生效。
  //    本地没有 Supabase / 短信 / SESSION_SECRET 等密钥，无法走真实登录；为了能在本地浏览器
  //    里查看 /agent/* 的改动效果，这里在【且仅在】开发环境放行所有路由。
  //    生产构建(NODE_ENV==='production')永远不会进入此分支，鉴权逻辑原样保留，不受影响。
  //    额外要求显式设置 DEV_AUTH_BYPASS=1，避免任何意外（即便误把 NODE_ENV 设成 development）。
  if (process.env.NODE_ENV === 'development' && process.env.DEV_AUTH_BYPASS === '1') {
    return NextResponse.next()
  }

  // 1) Admin gate first — a normal USER cookie must NOT grant admin access.
  if (isAdminPath(pathname)) {
    if (isAdminPublic(pathname)) return NextResponse.next()

    if (await hasValidAdminCookie(req)) return NextResponse.next()

    // API → 401 JSON; pages → redirect to the admin login.
    if (pathname.startsWith('/api/admin')) {
      return NextResponse.json({ error: '未授权' }, { status: 401 })
    }
    const loginUrl = req.nextUrl.clone()
    loginUrl.pathname = '/admin/login'
    return NextResponse.redirect(loginUrl)
  }

  // 1.5) Marketing homepage routing — moved OUT of page.tsx so the AIVO landing
  // can be a STATIC, ESA-cacheable page (no per-request SSR / origin round-trip).
  // Only the bare "/" path is handled here:
  //   · logged-in user        → /agent/inspiration
  //   · bare marketing domain → /official
  //   · otherwise             → static marketing page (next)
  // ESA is configured to BYPASS cache when the szyqai_auth cookie is present, so
  // logged-in users still reach this redirect; anonymous users get the cached page.
  if (pathname === '/') {
    const auth = req.cookies.get('szyqai_auth')
    if (auth?.value === 'valid') {
      const url = req.nextUrl.clone()
      url.pathname = '/agent/inspiration'
      return NextResponse.redirect(url)
    }
    const host = req.headers.get('host')?.toLowerCase() ?? ''
    if (host === 'szyqai.com' || host === 'www.szyqai.com') {
      const url = req.nextUrl.clone()
      url.pathname = '/official'
      return NextResponse.redirect(url)
    }
    return NextResponse.next()
  }

  // 2) Normal user gate (unchanged).
  const isProtected = PROTECTED_PREFIXES.some(p => pathname.startsWith(p))
  if (!isProtected) return NextResponse.next()

  // The admin console (site-content) reuses the shared /api/upload endpoint to
  // upload the official-site logo. An admin session carries engintel_admin but
  // NOT the user szyqai_auth cookie, so honor a valid admin cookie here too —
  // otherwise the upload is redirected to /login and fails. Scoped to /api/upload
  // so the admin gate stays otherwise independent of the user gate.
  if (pathname.startsWith('/api/upload')) {
    if (await hasValidAdminCookie(req)) return NextResponse.next()
  }

  const auth = req.cookies.get('szyqai_auth')
  if (auth?.value === 'valid') {
    const session = await resolveRequestSession(req)
    if (session.ok) return NextResponse.next()

    if (pathname.startsWith('/api/') || session.status === 503) {
      return inactiveSessionResponse(session)
    }

    const replacedUrl = req.nextUrl.clone()
    replacedUrl.pathname = '/login'
    replacedUrl.searchParams.set('reason', 'session_replaced')
    const response = NextResponse.redirect(replacedUrl)
    clearUserSessionCookies(response)
    return response
  }

  const loginUrl = req.nextUrl.clone()
  loginUrl.pathname = '/login'
  return NextResponse.redirect(loginUrl)
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|login).*)'],
}
