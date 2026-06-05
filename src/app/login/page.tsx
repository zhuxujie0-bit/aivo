'use client'
import { useState, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { LogoMark } from '@/components/Logo'

function LoginForm() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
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
      body: JSON.stringify({ username, password }),
    })
    setLoading(false)
    if (res.ok) {
      const redirect = searchParams.get('redirect')
      const dest = redirect && redirect.startsWith('/') ? redirect : '/agent/inspiration'
      router.push(dest)
    } else {
      setError('用户名或密码错误，请重试')
    }
  }

  const inputStyle = (hasError: boolean): React.CSSProperties => ({
    width: '100%',
    padding: '13px 16px',
    borderRadius: 10,
    border: `1px solid ${hasError ? 'rgba(255,80,80,0.5)' : 'rgba(255,255,255,0.1)'}`,
    background: 'rgba(255,255,255,0.04)',
    color: '#fff',
    fontSize: 15,
    outline: 'none',
    boxSizing: 'border-box',
    fontFamily: "'Noto Sans SC', 'PingFang SC', sans-serif",
  })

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
          <div style={{ display: 'inline-block', margin: '0 auto 16px', filter: 'drop-shadow(0 0 18px rgba(107,78,255,0.4))' }}>
            <LogoMark size={56} />
          </div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: '#fff', marginBottom: 6, letterSpacing: 2, fontFamily: "'Inter','Noto Sans SC',system-ui,sans-serif" }}>ENGINTEL</h1>
          <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.4)' }}>跨境电商 AI 设计平台</p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <input
            type="text"
            placeholder="用户名"
            value={username}
            onChange={e => setUsername(e.target.value)}
            autoFocus
            autoComplete="username"
            style={inputStyle(!!error)}
          />
          <input
            type="password"
            placeholder="密码"
            value={password}
            onChange={e => setPassword(e.target.value)}
            autoComplete="current-password"
            style={inputStyle(!!error)}
          />
          {error && (
            <p style={{ fontSize: 12, color: '#ff6b6b', textAlign: 'center', margin: 0 }}>{error}</p>
          )}
          <button
            type="submit"
            disabled={loading || !username || !password}
            style={{
              width: '100%',
              padding: '13px',
              borderRadius: 10,
              border: 'none',
              marginTop: 2,
              background: loading || !username || !password
                ? 'rgba(107,78,255,0.3)'
                : 'linear-gradient(135deg, #6B4EFF, #9B6BFF)',
              color: '#fff',
              fontSize: 15,
              fontWeight: 700,
              cursor: loading || !username || !password ? 'not-allowed' : 'pointer',
              transition: 'opacity 0.2s',
              fontFamily: "'Noto Sans SC', sans-serif",
            }}
          >
            {loading ? '验证中...' : '进入平台'}
          </button>
        </form>

        <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.2)', margin: 0, textAlign: 'center' }}>
          没有账号？请联系管理员
        </p>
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
