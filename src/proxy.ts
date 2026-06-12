import { NextRequest, NextResponse } from 'next/server'

const PROTECTED_PREFIXES = ['/agent', '/api/generate', '/api/expand-prompt', '/api/upload', '/api/add-overlay', '/api/generate-detail-page', '/api/payment/create', '/api/video-status', '/api/ai-tool', '/api/download', '/api/export', '/api/merge', '/api/api-key', '/api/feedback']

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
