import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import OpenAI from "openai";
import { PLATFORM_EXAMPLES, PLATFORM_RULES } from "@/lib/knowledge-base";
import { OPENAI_TEXT_MODEL } from "@/lib/openai-model";
import { chatCompletionWithFallback } from "@/lib/llm";
import { buildCOTSystemPrompt, buildVideoCOTSystemPrompt } from "@/lib/prompt-framework";
import { runVideoScriptPipeline } from "@/lib/video-script-pipeline";
import { runImageDeepThinkPipeline } from "@/lib/image-deepthink-pipeline";
import { safeErrorResponse } from "@/lib/client-error";
import { unaliasModel } from "@/lib/model-alias";
import { detectLang, normalizeOutputLang, promptLangLabel } from "@/lib/lang";
import { resolveInput } from "@/lib/media-proxy";
import { publicBaseUrlFromHeaders, toPublicUrl } from "@/lib/public-url";
import {
  resolveUserId,
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsResponse,
  type ChargeHandle,
} from "@/lib/credit-guard";
import { PROMPT_OPTIMIZE_COST } from "@/lib/credit-costs";
import { getModelCost } from "@/lib/model-configs";
import {
  type HistoryTurn,
  type AssetEntry,
  buildAssetManifest,
  flattenAssets,
  snippet,
  RECENT_TURNS_VERBATIM,
  MAX_VISION_IMAGES,
  SUMMARIZE_OVER_TURNS,
} from "@/lib/chat-history";

let _openai: OpenAI | null = null;
const getOpenAI = () => (_openai ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY, baseURL: process.env.OPENAI_BASE_URL }));

// OpenAI chat content-part shapes (text + vision).
type ContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };
type ChatMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string | ContentPart[] }
  | { role: "assistant"; content: string };

// ── Conversational memory: turn the page's compact `history` into OpenAI
// `messages`, with token-budget management for long sessions. Strategy:
//   • Keep the most-recent RECENT_TURNS_VERBATIM turns verbatim.
//   • Collapse everything older into ONE short Chinese summary (a system note),
//     so a 30-turn session still fits — the model keeps the gist of the start.
//   • Attach at most MAX_VISION_IMAGES of the most-recent generated images as
//     real image_url parts (vision is the costly bit); every other image is
//     still referenceable via the text manifest (label + generating prompt).
// Generated image URLs are short fal.ai CDN links — never base64 — so the text
// of even a long history stays small.
async function buildHistoryMessages(
  history: HistoryTurn[],
  openai: OpenAI,
): Promise<ChatMessage[]> {
  if (!history.length) return [];

  const out: ChatMessage[] = [];

  // Split into "older" (to summarize) and "recent" (verbatim).
  const needsSummary = history.length > SUMMARIZE_OVER_TURNS;
  const recent = needsSummary ? history.slice(-RECENT_TURNS_VERBATIM) : history;
  const older = needsSummary ? history.slice(0, history.length - RECENT_TURNS_VERBATIM) : [];

  // 1) Summarize the overflow into a single running recap.
  if (older.length) {
    const summary = await summarizeOlderTurns(older, openai);
    if (summary) {
      out.push({
        role: "system",
        content: `之前对话的摘要（较早的轮次，已压缩；图片清单见下方系统说明）：\n${summary}`,
      });
    }
  }

  // 2) Decide which images become real vision parts: the last MAX_VISION_IMAGES
  //    generated images across the RECENT window (most useful for "这张/那张").
  const recentImageUrls: string[] = [];
  for (const t of recent) {
    if (t.role === "assistant" && t.imageRefs) {
      for (const r of t.imageRefs) recentImageUrls.push(r.url);
    }
  }
  const visionUrls = new Set(recentImageUrls.slice(-MAX_VISION_IMAGES));

  // 3) Replay recent turns verbatim. User turns → user text. Assistant turns →
  //    a short text recap ("已生成 图3、图4：<prompt>"); the actual pixels for the
  //    most-recent few are added as a trailing user image_url message so the
  //    model can SEE what "那张" looks like (helps angle/color edits land).
  for (const t of recent) {
    if (t.role === "user") {
      if (t.text?.trim()) out.push({ role: "user", content: t.text.trim() });
      continue;
    }
    // assistant
    const refs = t.imageRefs ?? [];
    const labelList = refs.map((r) => r.label).join("、");
    const recap =
      (t.text?.trim() ? t.text.trim() : "（已生成内容）") +
      (refs.length
        ? `\n[已生成图片 ${labelList}：${snippet(refs[0]?.prompt) || "见参考图"}]`
        : "");
    out.push({ role: "assistant", content: recap });

    // Attach the actual image(s) for the recent ones as a user vision message,
    // labeled so the model maps pixels ↔ 图号.
    const visible = refs.filter((r) => visionUrls.has(r.url));
    if (visible.length) {
      const parts: ContentPart[] = [
        { type: "text", text: `（以下是上面 ${visible.map((r) => r.label).join("、")} 的实际图片，供你识别"这张/那张/第N张"的具体内容）` },
      ];
      for (const r of visible) parts.push({ type: "image_url", image_url: { url: r.url } });
      out.push({ role: "user", content: parts });
    }
  }

  return out;
}

// Cheap, bounded summarization of older turns into a few Chinese bullet lines.
// Best-effort: on any failure we fall back to a deterministic text join so the
// model still gets *something* rather than losing the early context entirely.
async function summarizeOlderTurns(older: HistoryTurn[], openai: OpenAI): Promise<string> {
  const transcript = older
    .map((t) => {
      if (t.role === "user") return `用户：${snippet(t.text, 160)}`;
      const refs = t.imageRefs ?? [];
      const labels = refs.map((r) => r.label).join("、");
      return `助手：生成了${refs.length ? `图片(${labels})` : "内容"} — ${snippet(t.text || refs[0]?.prompt, 160)}`;
    })
    .join("\n");
  try {
    const resp = await openai.chat.completions.create({
      model: OPENAI_TEXT_MODEL,
      messages: [
        {
          role: "system",
          content:
            "把下面这段电商创意对话压缩成不超过 6 行的中文要点，保留：用户做的产品/主题、已生成图片的编号与各自风格、用户表达过的偏好与否定（不要什么）。只输出要点，不要解释。",
        },
        { role: "user", content: transcript },
      ],
      max_completion_tokens: 320,
    });
    return resp.choices[0]?.message?.content?.trim() || transcript;
  } catch {
    return transcript;
  }
}

const KB_PATH = path.join(process.cwd(), "src/lib/knowledge-base-user.json");

async function getUserExamples(platform: string, deliverable?: string): Promise<string[]> {
  try {
    const raw = await fs.readFile(KB_PATH, "utf-8");
    const kb = JSON.parse(raw) as Record<string, string[]>;
    // Pull examples by deliverable type first (more specific), then by platform
    const byDeliverable = deliverable ? (kb[deliverable] ?? []) : [];
    const byPlatform = platform ? (kb[platform] ?? []) : [];
    // Interleave: 3 deliverable examples + 2 platform examples
    return [...byDeliverable.slice(0, 3), ...byPlatform.slice(0, 2)];
  } catch {
    return [];
  }
}

export async function POST(req: NextRequest) {
  let charge: ChargeHandle | null = null;
  try {
    const {
      userInput,
      deliverable,
      platform,
      style,
      mood,
      audience,
      outputLanguage,
      imageModel: imageModelRaw = "gpt-image-2",
      hasReferenceImage = false,
      imageUrl,
      variantNote,
      billPromptOptimize = false,
      platformContext,
      ratio,
      ecomType,
      videoDuration,
      seedanceSkillContext,
      // 分镜引擎(video-storyboard)传入:出镜方式锁定 + 已审定的「必遵分镜表」。
      presenter,
      shotPlan,
      // 「深入思考」/ Deep Think: when true, the IMAGE path runs a multi-step
      // reasoning chain (ANALYZE → STRATEGY → WRITE → CRITIQUE) instead of one
      // GPT call, producing a stronger prompt at the cost of a few extra seconds
      // and several LLM calls. Absent/false → unchanged single-call behavior.
      // Video already has its own multi-step pipeline, so deepThink is ignored there.
      deepThink = false,
      // ── Conversational memory (chat-edit-iterate Phase 2/3) ──────────────────
      // `history`: compact prior turns (user texts + generated image refs), may be
      // trimmed by the page. `assetList`: the FULL 图N→url map of the session, used
      // to resolve EDIT_TARGET even for images outside the trimmed replay window.
      // `assetManifest` (optional): page-computed "图1 — …" text; else derived.
      history,
      assetList: assetListIn,
      assetManifest: assetManifestIn,
    } = await req.json();
    // Client sends an opaque engine code (so the F12 payload never names a
    // provider); map it back to the real label the logic below branches on.
    const imageModel = unaliasModel(imageModelRaw);

    if (!userInput?.trim() && !imageUrl) {
      return NextResponse.json({ error: "userInput is required" }, { status: 400 });
    }

    const publicBaseUrl = publicBaseUrlFromHeaders(req.headers, req.url);
    const publicInputUrl = (url: unknown) => toPublicUrl(resolveInput(typeof url === "string" ? url : ""), publicBaseUrl);

    const shouldChargePromptOptimize = billPromptOptimize === true && !variantNote;
    if (shouldChargePromptOptimize) {
      try {
        const cost = await getModelCost("expand-prompt", PROMPT_OPTIMIZE_COST);
        charge = await chargeForGeneration(resolveUserId(req), cost, "expand-prompt");
      } catch (e) {
        if (e instanceof GuardInsufficient) return insufficientCreditsResponse(e.balance, e.needed);
        throw e;
      }
    }

    // Normalize + bound the history (defensive — never trust client size).
    const historyTurns: HistoryTurn[] = Array.isArray(history)
      ? (history as HistoryTurn[]).filter(
          (t) => t && (t.role === "user" || t.role === "assistant"),
        ).map((t) =>
          t.role === "assistant"
            ? { ...t, imageRefs: t.imageRefs?.map((r) => ({ ...r, url: publicInputUrl(r.url) })) }
            : t,
        )
      : [];
    const isContinuation = historyTurns.length > 0;
    // Full session asset list (preferred). Falls back to whatever the trimmed
    // history carries, so resolution still works for older clients.
    const assetList: AssetEntry[] = Array.isArray(assetListIn)
      ? (assetListIn as AssetEntry[]).filter((a) => a && a.label && a.url)
          .map((a) => ({ ...a, url: publicInputUrl(a.url) }))
      : flattenAssets(historyTurns);
    const assetManifest =
      (typeof assetManifestIn === "string" && assetManifestIn.trim())
        ? assetManifestIn
        : buildAssetManifest(assetList);

    const effectiveInput = userInput?.trim() || "（请根据图片识别商品并生成内容）";
    const isVideo = imageModel === "video" || imageModel === "veo3";
    // Two separate language tracks:
    // 1) The prompt/card the user reads and edits is always Chinese in the UI.
    // 2) Text rendered inside the generated image may follow the explicit language
    //    picker (Korean/Japanese/etc.) so export copy does not drift back to English.
    const promptInputLang = detectLang(effectiveInput);
    const imageTextLang = normalizeOutputLang(outputLanguage) ?? promptInputLang;
    const promptLang = promptLangLabel("中文");
    const imageTextLangLabel = promptLangLabel(imageTextLang);

    // ── Build user message (the brief) ────────────────────────────────────────
    const parts: string[] = [`Product/Creative brief: ${effectiveInput}`];
    if (deliverable)    parts.push(`Content type: ${deliverable}`);
    if (platform)       parts.push(`Platform: ${platform}`);
    if (style)          parts.push(`Style: ${style}`);
    if (mood)           parts.push(`Mood: ${mood}`);
    if (audience)       parts.push(`Target audience: ${audience}`);
    parts.push(`In-image text language: any text, headlines, labels, or copy that appears visually in the generated image must be in ${imageTextLangLabel}. Write this prompt in ${promptLang}.`);
    const referenceImageUrl = publicInputUrl(imageUrl);
    if (referenceImageUrl && !hasReferenceImage) parts.push("(Reference product image uploaded)");
    if (variantNote)    parts.push(`Variant direction: ${variantNote}`);
    if (ratio)          parts.push(`Aspect ratio: ${ratio}`);

    // ── Inject knowledge base context (image mode only) ────────────────────
    if (!isVideo) {
      if (platform) {
        const rules = PLATFORM_RULES[platform];
        if (rules) parts.push(`\nPlatform visual rules: ${rules}`);
      }

      const userSaved = await getUserExamples(platform, deliverable);
      const staticExamples = platform ? (PLATFORM_EXAMPLES[platform] ?? []) : [];
      const allExamples = [...userSaved, ...staticExamples].slice(0, 5);

      if (allExamples.length > 0) {
        const label = deliverable ? `${deliverable} style` : (platform ?? "ad");
        parts.push(
          `\nHigh-converting ${label} prompt examples (match this composition and visual style):\n` +
          allExamples.map((e, i) => `${i + 1}. ${e}`).join("\n")
        );
      }
    }

    // Orchestration context — cinematic template for video, visual template for images
    if (platformContext) {
      parts.push(`\n${isVideo ? "Cinematic template" : "Orchestration context"}: ${platformContext}`);
    }

    // ── Select system prompt (COT framework) ─────────────────────────────────
    let systemPrompt: string;
    if (isVideo) {
      systemPrompt = buildVideoCOTSystemPrompt({
        model: imageModel as "veo3" | "video",
        hasReferenceImage,
        platform,
        deliverable,
        style,
        mood,
        audience,
        ecomType,
        duration: videoDuration,
        seedanceSkillContext,
        presenter,
        shotPlan,
        // Spoken 台词 follows the detected INPUT language, not the market.
        promptLang,
      });
    } else {
      systemPrompt = buildCOTSystemPrompt({
        platform,
        deliverable,
        style,
        mood,
        audience,
        hasReferenceImage,
        ratio,
        ecomType,
        promptLang,
        // Memory: only for the image path (video uses a separate pipeline).
        isContinuation,
        assetManifest,
      });
    }

    // Veo3: append CTA instruction
    let userText = parts.join("\n");
    if (imageModel === "veo3") {
      userText += "\n\n---\nAfter your video prompt, add a new line with exactly: CTA: <one short marketing call-to-action in the output language, max 6 words>. Output the CTA line after the video prompt, no other text.";
    }

    // ContentPart / ChatMessage are declared at module scope (shared with the
    // history builder).
    const userContent: string | ContentPart[] =
      hasReferenceImage && referenceImageUrl
        ? [
            { type: "image_url", image_url: { url: referenceImageUrl } },
            { type: "text", text: userText },
          ]
        : userText;

    let raw: string;
    if (isVideo) {
      // Video: multi-step reasoning pipeline (PLAN → WRITE → SELF-CRITIQUE)
      // instead of a single shot. Fixes 语速过快 + uneven quality.
      raw = (
        await runVideoScriptPipeline({
          openai: getOpenAI(),
          systemPrompt,
          userText,
          userContent,
          isVeo3: imageModel === "veo3",
          durationSecs: videoDuration ?? 8,
          // Dialogue/prompt language follows what the user typed, not the market picker.
          promptLang: promptInputLang,
        })
      ).trim();
    } else if (deepThink) {
      // 深入思考 (Deep Think): multi-step reasoning chain for images
      // (ANALYZE → STRATEGY → WRITE → SELF-CRITIQUE) instead of a single shot.
      // Reuses the same COT systemPrompt (which already carries the continuation
      // preamble + asset manifest, so EDIT_TARGET back-references still resolve).
      raw = (
        await runImageDeepThinkPipeline({
          openai: getOpenAI(),
          systemPrompt,
          userText,
          userContent,
          hasReferenceImage,
        })
      ).trim();
    } else {
      // Memory: [system, <older-summary?>, ...recent turns (multimodal), current user].
      // Empty history → historyMessages is [] → identical to the old one-shot call.
      const historyMessages = isContinuation
        ? await buildHistoryMessages(historyTurns, getOpenAI())
        : [];
      // Primary expand call goes through the provider fallback chain so a blocked
      // primary (e.g. OpenAI from the 北京 ECS) transparently fails over. The
      // multi-step pipelines + history summarizer below keep their own client.
      const response = await chatCompletionWithFallback({
        messages: [
          { role: "system", content: systemPrompt },
          ...historyMessages,
          { role: "user", content: userContent },
        ],
        max_completion_tokens: 1200,
        // Low temperature — reduce language drift / non-determinism on this
        // language-sensitive expand call (output must match the input language).
        temperature: 0.3,
      });
      raw = response.choices[0]?.message?.content?.trim() ?? "";
    }
    if (!raw) throw new Error("LLM returned empty output");

    let expandedPrompt = raw;
    let suggestedCta: string | undefined;
    if (imageModel === "veo3") {
      const ctaMatch = raw.match(/\nCTA:\s*(.+)$/m);
      if (ctaMatch) {
        suggestedCta = ctaMatch[1].trim().replace(/^["']|["']$/g, "");
        expandedPrompt = raw.slice(0, ctaMatch.index).trim();
      }
    }

    // ── Reference resolution (Phase 3): EDIT_TARGET line ──────────────────────
    // When the model decided the user wants to edit a SPECIFIC prior image it
    // prefixes `EDIT_TARGET: <图号>`. Strip that line from the prompt and resolve
    // the 图号 back to the concrete asset URL via the same manifest order the
    // model saw, so the page can route image-to-image onto exactly that asset.
    let editTargetUrl: string | undefined;
    let editTargetLabel: string | undefined;
    if (!isVideo && isContinuation) {
      const m = expandedPrompt.match(/EDIT_TARGET:\s*图?\s*(\d+)/i);
      if (m) {
        const n = parseInt(m[1], 10);
        // 图N is the Nth generated image (1-based) over the WHOLE session.
        const hit = assetList.find((a) => a.label === `图${n}`) ?? assetList[n - 1];
        if (hit) {
          editTargetUrl = hit.url;
          editTargetLabel = hit.label;
        }
        // Remove the whole EDIT_TARGET line from the prompt regardless.
        expandedPrompt = expandedPrompt.replace(/^.*EDIT_TARGET:.*$/im, "").trim();
      }
    }

    if (isVideo && expandedPrompt.length > 2000) {
      expandedPrompt = expandedPrompt.slice(0, 2000).replace(/\s+\S*$/, "");
    }

    return NextResponse.json({ expandedPrompt, suggestedCta, editTargetUrl, editTargetLabel });
  } catch (err) {
    if (charge) {
      try { await charge.refund(); } catch (refundErr) { console.error("[expand-prompt] refund failed:", refundErr); }
    }
    return safeErrorResponse(err);
  }
}
