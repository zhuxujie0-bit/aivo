import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import OpenAI from "openai";
import { PLATFORM_EXAMPLES, PLATFORM_RULES } from "@/lib/knowledge-base";
import { OPENAI_TEXT_MODEL } from "@/lib/openai-model";
import { buildCOTSystemPrompt, buildVideoCOTSystemPrompt } from "@/lib/prompt-framework";
import { runVideoScriptPipeline } from "@/lib/video-script-pipeline";

let _openai: OpenAI | null = null;
const getOpenAI = () => (_openai ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY }));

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
  try {
    const {
      userInput,
      deliverable,
      platform,
      style,
      mood,
      audience,
      outputLanguage,
      imageModel = "gpt-image-2",
      hasReferenceImage = false,
      imageUrl,
      variantNote,
      platformContext,
      ratio,
      ecomType,
      videoDuration,
      seedanceSkillContext,
    } = await req.json();

    if (!userInput?.trim() && !imageUrl) {
      return NextResponse.json({ error: "userInput is required" }, { status: 400 });
    }

    const effectiveInput = userInput?.trim() || "（请根据图片识别商品并生成内容）";
    const isVideo = imageModel === "video" || imageModel === "veo3";

    // ── Build user message (the brief) ────────────────────────────────────────
    const parts: string[] = [`Product/Creative brief: ${effectiveInput}`];
    if (deliverable)    parts.push(`Content type: ${deliverable}`);
    if (platform)       parts.push(`Platform: ${platform}`);
    if (style)          parts.push(`Style: ${style}`);
    if (mood)           parts.push(`Mood: ${mood}`);
    if (audience)       parts.push(`Target audience: ${audience}`);
    const textLang = outputLanguage === "中文" ? "Simplified Chinese (中文简体)" : (outputLanguage || "Simplified Chinese (中文简体)");
    parts.push(`In-image text language: any text, headlines, labels, or copy that appears visually in the generated image must be in ${textLang}. Write this prompt in Simplified Chinese (中文简体).`);
    if (imageUrl && !hasReferenceImage) parts.push("(Reference product image uploaded)");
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
      });
    }

    // Veo3: append CTA instruction
    let userText = parts.join("\n");
    if (imageModel === "veo3") {
      userText += "\n\n---\nAfter your video prompt, add a new line with exactly: CTA: <one short marketing call-to-action in the output language, max 6 words>. Output the CTA line after the video prompt, no other text.";
    }

    type ContentPart =
      | { type: "text"; text: string }
      | { type: "image_url"; image_url: { url: string } };

    const userContent: string | ContentPart[] =
      hasReferenceImage && imageUrl
        ? [
            { type: "image_url", image_url: { url: imageUrl } },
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
          outputLanguage,
        })
      ).trim();
    } else {
      const response = await getOpenAI().chat.completions.create({
        model: OPENAI_TEXT_MODEL,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userContent },
        ],
        max_completion_tokens: 1200,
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

    if (isVideo && expandedPrompt.length > 2000) {
      expandedPrompt = expandedPrompt.slice(0, 2000).replace(/\s+\S*$/, "");
    }

    return NextResponse.json({ expandedPrompt, suggestedCta });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
