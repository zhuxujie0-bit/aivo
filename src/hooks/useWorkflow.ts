'use client'
import { useState, useMemo } from 'react'
import {
  deriveOrchestration,
  DELIVERABLE_SHORT,
  IMAGE_DELIVERABLES,
  VIDEO_DELIVERABLES,
} from '@/lib/workflow'
import type { Engine, Deliverable, Platform, StyleTag, Audience, Mood } from '@/lib/workflow'
import type { TemplateLang } from '@/lib/prompt-templates-i18n'
import type { PresenterMode } from '@/lib/video-genres'

// Default specs are pre-selected so the 类型 pill always shows a highlighted choice
// from the start (an empty 类型 pill was confusing users about what's selected).
// Image mode → 产品主图, video mode → 主图视频; engine switches swap between them.
const DEFAULT_IMAGE_DELIVERABLE: Deliverable = '产品主图'
const DEFAULT_VIDEO_DELIVERABLE: Deliverable = '主图视频'

// `promptLang` (optional) overrides the FALLBACK template language. When omitted,
// deriveOrchestration derives it from market (China → zh, Western → en). Pass a
// value (e.g. detectPromptLang(userInput)) to honor a Chinese brief on a Western
// platform. Backward-compatible: callers that omit it get the old market-only
// behavior, which is enough to fix the reported all-English 拼多多 fallback.
export function useWorkflow(
  ecomType: 'international' | 'domestic' = 'international',
  promptLang?: TemplateLang,
) {
  // Engine is the top-level switch — everything cascades from it
  const [engine, setEngineState] = useState<Engine>('图片生成')
  const [deliverable, setDeliverableState] = useState<Deliverable | null>(DEFAULT_IMAGE_DELIVERABLE)
  const [platform, setPlatform] = useState<Platform | null>(null)
  const [style, setStyle] = useState<StyleTag | null>(null)
  const [audience, setAudience] = useState<Audience | null>(null)
  const [mood, setMood] = useState<Mood | null>(null)
  const [numImages, setNumImages] = useState(1)
  const [ratio, setRatio] = useState('智能比例')
  const [videoDuration, setVideoDuration] = useState(15) // 多镜成片的【目标总时长】(秒)
  const [videoModel, setVideoModelRaw] = useState<'seeddance' | 'veo3'>('seeddance')
  const [seedanceSkill, setSeedanceSkill] = useState<string | null>(null)
  // 出镜方式(视频)。null = 跟随平台/题材默认(引擎里 defaultPresenter 决定)。
  const [presenter, setPresenter] = useState<PresenterMode | null>(null)

  // Engine switch keeps a valid deliverable for the new mode: preserve the user's
  // pick if it already belongs to this engine, otherwise fall back to that mode's
  // default (never null — an empty 类型 pill is what confused users).
  const setEngine = (e: Engine) => {
    setEngineState(e)
    setDeliverableState(prev => {
      const valid = e === '视频生成' ? VIDEO_DELIVERABLES : IMAGE_DELIVERABLES
      if (prev && valid.includes(prev)) return prev
      return e === '视频生成' ? DEFAULT_VIDEO_DELIVERABLE : DEFAULT_IMAGE_DELIVERABLE
    })
    if (e !== '视频生成') setSeedanceSkill(null)
  }

  // Clear seedance skill when switching to Veo3 (skills only apply to SeedDance)
  const setVideoModel = (m: 'seeddance' | 'veo3') => {
    setVideoModelRaw(m)
    if (m === 'veo3') setSeedanceSkill(null)
  }

  // Single-select setters — passing null clears the selection
  const setDeliverable = (d: Deliverable | null) => setDeliverableState(d)

  // Derived: which deliverables are valid for the current engine
  const availableDeliverables = engine === '视频生成' ? VIDEO_DELIVERABLES : IMAGE_DELIVERABLES

  // Orchestration config is always computed, never stored
  const orchestration = useMemo(() => deriveOrchestration({
    engine, deliverable, platform, style, audience, mood, ratio, videoModel, ecomType, promptLang,
  }), [engine, deliverable, platform, style, audience, mood, ratio, videoModel, ecomType, promptLang])

  const contextTrail = [
    deliverable ? DELIVERABLE_SHORT[deliverable] : null,
    platform,
    audience,
    mood,
    style,
  ].filter(Boolean).join(' · ')

  return {
    engine, deliverable, platform, style, audience, mood,
    numImages, ratio, videoDuration, videoModel, seedanceSkill, presenter,
    availableDeliverables,
    setEngine,
    setDeliverable,
    setPlatform,
    setStyle,
    setAudience,
    setMood,
    setNumImages,
    setRatio,
    setVideoDuration,
    setVideoModel,
    setSeedanceSkill,
    setPresenter,
    orchestration,
    contextTrail,
  }
}
