import { NextRequest } from "next/server";
import OpenAI from "openai";
import { OPENAI_TEXT_MODEL } from "@/lib/openai-model";
import { fal } from "@fal-ai/client";
import { DETAIL_PAGE_FORMAT_CHINESE, DETAIL_PAGE_FORMAT_WESTERN } from "@/lib/knowledge-base";
import {
  resolveUserId,
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsSSE,
  type ChargeHandle,
} from "@/lib/credit-guard";
import { DETAIL_PAGE_PER_SECTION } from "@/lib/credit-costs";
import { getModelCost } from "@/lib/model-configs";

export const maxDuration = 300;

let _openai: OpenAI | null = null;
const getOpenAI = () => (_openai ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY, baseURL: process.env.OPENAI_BASE_URL }));
fal.config({ credentials: process.env.FAL_KEY });

const SSE_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

function buildPlannerText(lang: string, isChinese: boolean): string {
  const textLang = !lang || lang === "中文" ? "Chinese" : lang;
  const titleNote = lang === "中文" || !lang ? "3-6 Chinese characters only" : `3-6 words in ${lang}`;
  const headlineNote = lang === "中文" || !lang
    ? `any Chinese headline text in quotes`
    : `any ${textLang} headline text in quotes — ALL text must be in ${lang}, NO Chinese characters`;

  const format = isChinese ? DETAIL_PAGE_FORMAT_CHINESE : DETAIL_PAGE_FORMAT_WESTERN;
  const sectionCount = isChinese ? 8 : 6;

  return `You are a product detail page (详情图) designer and AI prompt engineer.

Use Chain of Thought reasoning:
1. Identify the product category, target buyer, and key purchase motivators
2. Determine the visual style (premium/budget, functional/lifestyle)
3. Plan ${sectionCount} sections following the format below that builds desire and converts

SECTION FORMAT TO FOLLOW:
${format}

Output valid JSON ONLY — no markdown fences, no explanation, no preamble:
{
  "brandColor": "#RRGGBB",
  "sections": [
    { "title": "${titleNote}", "prompt": "90-130 word English visual prompt for GPT Image 2" }
  ]
}

Requirements:
- brandColor: color that matches the product's brand personality
- title: ${titleNote}
- prompt: English only. Describe EXACTLY what to render in a 1024x1536 portrait panel. Include: layout, ${headlineNote}, product placement, background, typography style, lighting.
- CRITICAL: Every word of text rendered in the image must be in ${textLang}. No other language.
- STRICT RULE: Every section prompt MUST feature the actual product as the primary visual subject. The final section must show the product itself with trust/warranty/quality messaging — NEVER introduce unrelated subjects such as craftsmen, instruments, factories, or metaphors. The product is always the hero.`;
}

function buildPlannerImage(lang: string, isChinese: boolean): string {
  const textLang = !lang || lang === "中文" ? "Chinese" : lang;
  const titleNote = lang === "中文" || !lang ? "3-6 Chinese characters" : `3-6 words in ${lang}`;
  const marketingTextNote = lang === "中文" || !lang
    ? `large Chinese headline text in quotes at top, benefit icons, callout boxes, spec table`
    : `large ${lang} headline text in quotes at top, benefit icons with ${lang} labels, callout boxes in ${lang}, spec table in ${lang}. ALL text must be ${lang} — absolutely NO Chinese characters anywhere`;

  const format = isChinese ? DETAIL_PAGE_FORMAT_CHINESE : DETAIL_PAGE_FORMAT_WESTERN;
  const sectionCount = isChinese ? 8 : 6;

  return `You are a product detail page (详情图) designer and AI prompt engineer. The user has uploaded their actual product photo.

ALL ${sectionCount} SECTIONS use the GPT Image 2 EDIT API — the actual product photo is passed to every section. The product must appear IDENTICAL in every slide. Your job is to design the composition and marketing layout AROUND the product.

OUTPUT LANGUAGE: ${textLang}. Every word of text rendered in the images must be in ${textLang}. No exceptions.

SECTION FORMAT TO FOLLOW:
${format}

Chain of Thought:
1. Examine the product photo — describe EVERY visual detail (exact colors, all text/logos quoted verbatim, shape, material, finish, brand name)
2. Identify key purchase motivators and objections
3. Plan ${sectionCount} sections following the format above as a narrative arc

Output valid JSON ONLY — no markdown fences, no explanation, no preamble:
{
  "brandColor": "#RRGGBB",
  "productDescription": "one precise English sentence: every color, exact text on packaging quoted, shape, material, finish",
  "sections": [
    { "title": "${titleNote}", "prompt": "edit prompt" }
  ]
}

ALL prompts — English only. Always start with "Keep the product exactly as-is." Then describe:
- For section 1 (hero): Staging only — new background, lighting, props, camera angle, atmosphere. No text overlays.
- For sections 2-${sectionCount} (marketing): Keep product in one area of the frame. Design the rest as a premium detail page: ${marketingTextNote}, deep colored background matching brandColor.
- CRITICAL: Every section must feature the actual product as the primary visual. The final section (guarantee) must show the product prominently with quality/warranty/trust text — do NOT generate craftsmen, musicians, factories, instruments, or any subject unrelated to the product itself.`;
}

type FalImages = { images?: Array<{ url: string }> };

export async function POST(req: NextRequest) {
  let productDesc: string;
  let imageUrl: string | undefined;
  let outputLanguage = "中文";
  let imageQuality: "low" | "medium" | "high" = "medium";
  let ecomType: "domestic" | "international" = "domestic";
  try {
    const body = await req.json();
    productDesc = body.productDesc?.trim();
    imageUrl = body.imageUrl ?? undefined;
    outputLanguage = body.outputLanguage ?? "中文";
    imageQuality = (body.imageQuality === "high" || body.imageQuality === "low") ? body.imageQuality : "medium";
    ecomType = body.ecomType === "international" ? "international" : "domestic";
    if (!productDesc) throw new Error("productDesc is required");
  } catch (err) {
    return new Response(
      `data: ${JSON.stringify({ event: "error", message: String(err) })}\n\n`,
      { status: 400, headers: SSE_HEADERS }
    );
  }

  const hasReferenceImage = !!imageUrl;
  const isChinese = ecomType !== "international";
  const maxSections = isChinese ? 8 : 6;
  const encoder = new TextEncoder();

  // 扣费（开流前）：按最大 section 数计费（中文 8 / 海外 6）。
  // 余额不足 → 402 SSE 帧；生成失败 → stream catch 里退款。
  const userId = resolveUserId(req);
  let charge: ChargeHandle;
  try {
    const perSection = await getModelCost("detail-page", DETAIL_PAGE_PER_SECTION);
    charge = await chargeForGeneration(userId, perSection * Math.max(1, maxSections), "detail-page");
  } catch (e) {
    if (e instanceof GuardInsufficient) return insufficientCreditsSSE(e.balance, e.needed, SSE_HEADERS);
    throw e;
  }

  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: object) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        } catch { /* closed */ }
      };

      try {
        console.log("[detail-page] START hasRef=%s ecomType=%s", hasReferenceImage, ecomType);
        send({ event: "planning" });

        type ContentPart =
          | { type: "text"; text: string }
          | { type: "image_url"; image_url: { url: string } };

        const userContent: string | ContentPart[] = hasReferenceImage && imageUrl
          ? [
              { type: "image_url", image_url: { url: imageUrl } },
              { type: "text", text: `产品描述：${productDesc}` },
            ]
          : `产品描述：${productDesc}`;

        const planResult = await getOpenAI().chat.completions.create({
          model: OPENAI_TEXT_MODEL,
          messages: [
            { role: "system", content: hasReferenceImage ? buildPlannerImage(outputLanguage, isChinese) : buildPlannerText(outputLanguage, isChinese) },
            { role: "user", content: userContent },
          ],
          max_completion_tokens: 3000,
        });

        let raw = planResult.choices[0]?.message?.content?.trim();
        if (!raw) throw new Error("LLM returned empty plan");
        raw = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").trim();

        if (!raw.startsWith("{") && (raw.toLowerCase().includes("sorry") || raw.toLowerCase().includes("can't assist") || raw.toLowerCase().includes("cannot assist"))) {
          throw new Error("描述无法处理，请改为描述商品本身（例如：「黑色手链，佛珠风格，送长辈礼品」），而不是描述广告目标。");
        }

        let plan: {
          brandColor: string;
          productDescription?: string;
          sections: Array<{ title: string; prompt: string; useReferenceImage?: boolean }>;
        };
        try {
          plan = JSON.parse(raw);
        } catch {
          throw new Error(`生成方案解析失败，请换一种方式描述商品后重试。`);
        }

        const sections = plan.sections.slice(0, maxSections);
        const brandColor = plan.brandColor || "#6B4EFF";
        const productDescription = plan.productDescription ?? "";

        console.log("[detail-page] PLAN done, sections=%d", sections.length);
        send({ event: "plan", totalSections: sections.length, brandColor });

        let completedCount = 0;
        await Promise.all(
          sections.map(async (section, idx) => {
            let url: string | undefined;

            console.log("[detail-page] section %d hasRef=%s", idx, hasReferenceImage);
            if (hasReferenceImage && imageUrl) {
              const sectionPrompt = productDescription
                ? `Keep the product (${productDescription}) exactly as-is. ${section.prompt}`
                : section.prompt;

              const result = await fal.subscribe("openai/gpt-image-2/edit", {
                input: {
                  prompt: sectionPrompt,
                  image_urls: [imageUrl],
                  image_size: { width: 1024, height: 1536 },
                  quality: imageQuality,
                  num_images: 1,
                  output_format: "jpeg",
                },
              });
              url = ((result.data as FalImages)?.images ?? [])[0]?.url;
            } else {
              const sectionPrompt = `${section.prompt} Portrait orientation. Premium Chinese e-commerce detail page section.`;

              const result = await fal.subscribe("openai/gpt-image-2", {
                input: {
                  prompt: sectionPrompt,
                  image_size: { width: 1024, height: 1536 },
                  quality: imageQuality,
                  num_images: 1,
                  output_format: "jpeg",
                },
              });
              url = ((result.data as FalImages)?.images ?? [])[0]?.url;
            }

            if (!url) throw new Error(`No image for section ${idx + 1}`);

            send({ event: "section", index: idx, title: section.title, url });
            completedCount++;
            if (completedCount === sections.length) {
              send({ event: "done", totalSections: sections.length });
            }
          })
        );
      } catch (err) {
        // 规划/生成失败 → 退回已扣算力（幂等）。
        await charge.refund();
        send({ event: "error", message: String(err) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}
