'use client'
import { useState, useEffect, useCallback } from 'react'

const IMAGE_LIMIT = 10
const VIDEO_LIMIT = 3
const KEY = 'szyqai_quota'

interface QuotaState {
  date: string
  images: number
  videos: number
}

function today() {
  return new Date().toISOString().slice(0, 10)
}

function readQuota(): QuotaState {
  if (typeof window === 'undefined') return { date: today(), images: 0, videos: 0 }
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { date: today(), images: 0, videos: 0 }
    const parsed: QuotaState = JSON.parse(raw)
    // Reset if it's a new day
    if (parsed.date !== today()) return { date: today(), images: 0, videos: 0 }
    return parsed
  } catch {
    return { date: today(), images: 0, videos: 0 }
  }
}

function writeQuota(q: QuotaState) {
  localStorage.setItem(KEY, JSON.stringify(q))
}

export function useGenerationQuota() {
  const [quota, setQuota] = useState<QuotaState>({ date: today(), images: 0, videos: 0 })

  useEffect(() => {
    setQuota(readQuota())
  }, [])

  const canGenerateImage = quota.images < IMAGE_LIMIT
  const canGenerateVideo = quota.videos < VIDEO_LIMIT
  const imagesRemaining = Math.max(0, IMAGE_LIMIT - quota.images)
  const videosRemaining = Math.max(0, VIDEO_LIMIT - quota.videos)

  const incrementImage = useCallback(() => {
    const next = { ...readQuota(), images: readQuota().images + 1 }
    writeQuota(next)
    setQuota(next)
  }, [])

  const incrementVideo = useCallback(() => {
    const next = { ...readQuota(), videos: readQuota().videos + 1 }
    writeQuota(next)
    setQuota(next)
  }, [])

  return {
    canGenerateImage,
    canGenerateVideo,
    imagesRemaining,
    videosRemaining,
    incrementImage,
    incrementVideo,
  }
}
