import { NextRequest, NextResponse } from 'next/server'

// NOTE: /api/sms/send and /api/sms/verify are intentionally PUBLIC (a user
// logging in is not yet authenticated). /api/account is PROTECTED.
const PROTECTED_PREFIXES = ['/agent', '/api/generate', '/api/expand-prompt', '/api/upload', '/api/add-overlay', '/api/generate-detail-page', '/api/payment/create', '/api/payment/status', '/api/video-status', '/api/ai-tool', '/api/download', '/api/export', '/api/merge', '/api/api-key', '/api/feedback', '/api/account']

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl

  const isProtected = PROTECTED_PREFIXES.some(p => pathname.startsWith(p))
  if (!isProtected) return NextResponse.next()

  const auth = req.cookies.get('szyqai_auth')
  if (auth?.value === 'valid') return NextResponse.next()

  const loginUrl = req.nextUrl.clone()
  loginUrl.pathname = '/login'
  return NextResponse.redirect(loginUrl)
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|login).*)'],
}
