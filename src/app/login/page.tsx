'use client'
import { useState, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'

function LoginForm() {
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const router = useRouter()
  const searchParams = useSearchParams()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    const res = await fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    })
    setLoading(false)
    if (res.ok) {
      const redirect = searchParams.get('redirect')
      const dest = redirect && redirect.startsWith('/') ? redirect : '/agent/inspiration'
      router.push(dest)
    } else {
      setError('访问密码错误，请重试')
    }
  }

  return (
    <div style={{
      minHeight: '100vh',
      background: '#0d0d1a',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontFamily: "'Noto Sans SC', 'PingFang SC', sans-serif",
    }}>
      <div style={{
        width: 380,
        background: '#111118',
        border: '1px solid rgba(107,78,255,0.25)',
        borderRadius: 20,
        padding: '48px 40px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 24,
      }}>
        {/* Logo */}
        <div style={{ textAlign: 'center' }}>
          <div style={{
            background: 'linear-gradient(135deg, #6B4EFF, #9B6BFF)',
            borderRadius: 14,
            width: 56,
            height: 56,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 26,
            margin: '0 auto 16px',
          }}>
            ✦
          </div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: '#fff', marginBottom: 6 }}>SZYQAI</h1>
          <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.4)' }}>跨境电商 AI 设计平台</p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <input
            type="password"
            placeholder="请输入访问密码"
            value={code}
            onChange={e => setCode(e.target.value)}
            autoFocus
            style={{
              width: '100%',
              padding: '13px 16px',
              borderRadius: 10,
              border: `1px solid ${error ? 'rgba(255,80,80,0.5)' : 'rgba(255,255,255,0.1)'}`,
              background: 'rgba(255,255,255,0.04)',
              color: '#fff',
              fontSize: 15,
              outline: 'none',
              letterSpacing: 3,
              boxSizing: 'border-box',
            }}
          />
          {error && (
            <p style={{ fontSize: 12, color: '#ff6b6b', textAlign: 'center', margin: 0 }}>{error}</p>
          )}
          <button
            type="submit"
            disabled={loading || !code}
            style={{
              width: '100%',
              padding: '13px',
              borderRadius: 10,
              border: 'none',
              background: loading || !code
                ? 'rgba(107,78,255,0.3)'
                : 'linear-gradient(135deg, #6B4EFF, #9B6BFF)',
              color: '#fff',
              fontSize: 15,
              fontWeight: 700,
              cursor: loading || !code ? 'not-allowed' : 'pointer',
              transition: 'opacity 0.2s',
            }}
          >
            {loading ? '验证中...' : '进入平台'}
          </button>
        </form>
      </div>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  )
}
