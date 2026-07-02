import { NextRequest } from "next/server";
import { chatCompletionWithFallback } from "@/lib/llm";
import {
  classifyCategory,
  getBlueprint,
  buildBlueprintBlock,
  sectionCapFor,
} from "@/lib/detail-blueprint";
import { resolveAnchorUrl, buildAnchoredEditPrompt } from "@/lib/product-anchor";
import { applyCompliance, resolveIsFood, type Evidence, type ComplianceIssue } from "@/lib/compliance-guard";
import { compileCopyPolicy, buildCopyPolicyBlock } from "@/lib/copy-policy";
import { generateImages, editImageOnce, editImagesFromBytes } from "@/lib/openai-image";
import { groundProductFromWeb, shouldGroundFromWeb } from "@/lib/image-grounding";
import {
  resolveUserId,
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsSSE,
  type ChargeHandle,
} from "@/lib/credit-guard";
import { DETAIL_PAGE_PER_SECTION } from "@/lib/credit-costs";
import { getModelCost } from "@/lib/model-configs";
import { safeClientMessage } from "@/lib/client-error";
import { proxify, resolveInput } from "@/lib/media-proxy";
import { detectLang, normalizeOutputLang, promptLangLabel, type InputLang } from "@/lib/lang";

export const maxDuration = 300;

const SSE_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

function buildPlannerText(lang: InputLang, blueprintBlock: string, sectionCount: number, copyPolicyBlock: string): string {
  const textLang = promptLangLabel(lang);
  const isChinese = lang === "中文";
  const titleNote = isChinese ? "3-6 Chinese characters only" : `3-6 short words in ${textLang}`;
  const promptLanguageNote = `Write the entire section prompt in ${textLang}.`;
  const headlineNote = isChinese
    ? `the APPROVED COPY rendered as a clear ${textLang} headline/callout in quotes`
    : `any ${textLang} headline text in quotes — ALL visible text must be in ${textLang}`;

  return `You are a product detail page (详情图) designer and AI prompt engineer.

Use Chain of Thought reasoning:
1. Identify the product category, target buyer, and key purchase motivators
2. Determine the visual style (premium/budget, functional/lifestyle)
3. Plan ${sectionCount} sections following the SECTION PLAN below that builds desire and converts — follow that plan's sections in order; do NOT substitute a structure meant for a different product category

SECTION PLAN TO FOLLOW:
${blueprintBlock}

${copyPolicyBlock}

Output valid JSON ONLY — no markdown fences, no explanation, no preamble:
{
  "brandColor": "#RRGGBB",
  "sections": [
    { "title": "${titleNote}", "prompt": "90-130 word visual prompt for GPT Image 2 in ${textLang}" }
  ]
}

Requirements:
- brandColor: color that matches the product's brand personality
- title: ${titleNote}
- prompt: ${promptLanguageNote} Describe EXACTLY what to render in a 1024x1536 portrait panel. Include: layout, ${headlineNote}, product placement, background, typography style, lighting.
- COPY: For detail-page (非主图) sections, the prompt MUST instruct the model to render the relevant APPROVED COPY phrases as clear, legible ${textLang} section headlines / selling-point callouts — quote them exactly. Do NOT leave panels almost text-free, and do NOT invent any copy, number, certification, rating, sales figure, or refund promise outside the APPROVED COPY. Keep the 主图/hero text-light (at most one short approved phrase). Render size numbers only if the user supplied real dimensions.
- CRITICAL: Every word of text rendered in the image must be in ${textLang}. No other language.
- STRICT RULE: Every section prompt MUST feature the actual product as the primary visual subject. The final section must show the product itself with trust/warranty/quality messaging — NEVER introduce unrelated subjects such as craftsmen, instruments, factories, or metaphors. The product is always the hero.`;
}

function buildPlannerImage(lang: InputLang, blueprintBlock: string, sectionCount: number, copyPolicyBlock: string): string {
  const textLang = promptLangLabel(lang);
  const isChinese = lang === "中文";
  const titleNote = isChinese ? "3-6 Chinese characters" : `3-6 short words in ${textLang}`;
  const marketingTextNote = isChinese
    ? `the relevant APPROVED COPY rendered as a large clear Chinese headline in quotes at top + selling-point callouts/labels (APPROVED COPY only), benefit icons, spec table`
    : `large ${textLang} headline text in quotes at top, benefit icons with ${textLang} labels, callout boxes in ${textLang}, spec table in ${textLang}. ALL visible text must be ${textLang}`;

  return `You are a product detail page (详情图) designer and AI prompt engineer. The user has uploaded their actual product photo.

ALL ${sectionCount} SECTIONS use the GPT Image 2 EDIT API — the actual product photo is passed to every section. The product must appear IDENTICAL in every slide. Your job is to design the composition and marketing layout AROUND the product.

OUTPUT LANGUAGE: ${textLang}. Every word of text rendered in the images must be in ${textLang}. No exceptions.

SECTION PLAN TO FOLLOW (follow these sections in order — do NOT substitute a structure meant for a different product category):
${blueprintBlock}

${copyPolicyBlock}

Chain of Thought:
1. Examine the product photo — describe EVERY visual detail (exact colors, all text/logos quoted verbatim, shape, material, finish, brand name)
2. Identify key purchase motivators and objections
3. Plan ${sectionCount} sections following the format above as a narrative arc

Output valid JSON ONLY — no markdown fences, no explanation, no preamble:
{
  "brandColor": "#RRGGBB",
  "productDescription": "one precise sentence in ${textLang}: every color, exact text on packaging quoted, shape, material, finish",
  "sections": [
    { "title": "${titleNote}", "prompt": "edit prompt" }
  ]
}

ALL prompts must be written in ${textLang}. Always start with the ${textLang} equivalent of "Keep the product exactly as-is." Then describe:
- For section 1 (hero): Staging only — new background, lighting, props, camera angle, atmosphere. Keep it text-light: at most one short APPROVED COPY phrase, no dense overlays.
- For sections 2-${sectionCount} (marketing): Keep product in one area of the frame. Design the rest as a premium detail page that clearly RENDERS ${marketingTextNote}, deep colored background matching brandColor. Render the APPROVED COPY phrases as legible ${textLang} headlines/callouts — do NOT leave panels almost text-free.
- COPY DISCIPLINE: only ever render text from the APPROVED COPY list. NEVER invent or render a certification, rating, sales/review number, refund promise, or food-efficacy claim. Render size numbers only if the user supplied real dimensions.
- CRITICAL: Every section must feature the actual product as the primary visual. The final section (guarantee) must show the product prominently with quality/warranty/trust text — do NOT generate craftsmen, musicians, factories, instruments, or any subject unrelated to the product itself.`;
}

// A section the compliance guard HARD-BLOCKED: it was never sent to the image model.
// Thrown by renderSection so the caller can record it under `droppedSections`
// (distinct from a section that reached the model but failed, which goes under
// `failedSections`). `reason` is the Chinese block message surfaced in `done`.
class BlockedSectionError extends Error {
  constructor(public readonly reason: string) {
    super(reason);
    this.name = "BlockedSectionError";
  }
}

// One row in the structured `done` for a section that did not produce an image.
type SectionOutcome = { index: number; title: string; reason: string };

export async function POST(req: NextRequest) {
  let productDesc: string;
  let imageUrl: string | undefined;
  let outputLanguage: InputLang = "中文";
  let imageQuality: "low" | "medium" | "high" = "medium";
  let ecomType: "domestic" | "international" = "domestic";
  let isFood = false;
  let evidence: Evidence | undefined;
  // Optional category hints from the request (future-proof; never required). Used to
  // pick the category-aware section blueprint AND to default the food-efficacy ban.
  let categoryHint: string | undefined;
  let subcategoryHint: string | undefined;
  try {
    const body = await req.json();
    productDesc = body.productDesc?.trim();
    imageUrl = body.imageUrl ? resolveInput(body.imageUrl) : undefined;
    // In-image text language follows an explicit language picker when present
    // (Korean/Japanese/etc.), otherwise falls back to the product description.
    // This is separate from chat/style-card language, which stays with user input.
    outputLanguage = normalizeOutputLang(body.outputLanguage) ?? detectLang(productDesc);
    imageQuality = (body.imageQuality === "high" || body.imageQuality === "low") ? body.imageQuality : "medium";
    ecomType = body.ecomType === "international" ? "international" : "domestic";
    categoryHint = typeof body.category === "string" ? body.category : undefined;
    subcategoryHint = typeof body.subcategory === "string" ? body.subcategory : undefined;
    // Food-efficacy ban defaults ON: auto-detect from the product description +
    // optional category; body.isFood can only force it ON. Resolved ONCE here and
    // threaded into every per-section guard so all sections share the same value.
    isFood = resolveIsFood(productDesc, categoryHint, body.isFood);
    evidence = body.evidence as Evidence | undefined;
    if (!productDesc) throw new Error("productDesc is required");
  } catch (err) {
    return new Response(
      `data: ${JSON.stringify({ event: "error", message: safeClientMessage(err) })}\n\n`,
      { status: 400, headers: SSE_HEADERS }
    );
  }

  const hasReferenceImage = !!imageUrl;
  const isChinese = ecomType !== "international";

  // ── Category-aware section blueprint (Phase-1 piece D) ───────────────────────
  // Classify the product, then pick its section plan. food_snack / general delegate
  // to the legacy fixed format (so 乳酸菌 / unknown products reproduce the current
  // good output unchanged); seafood / serum / drinkware / watch get distinct plans.
  const billingCap = sectionCapFor(isChinese); // historical 8 (中文) / 6 (海外)
  const detailCategory = classifyCategory(productDesc, categoryHint, subcategoryHint);
  const blueprint = getBlueprint(detailCategory, isChinese);
  const blueprintBlock = buildBlueprintBlock(blueprint, isChinese);
  // Render at most `billingCap` sections so the charge below is never exceeded; a
  // blueprint with fewer sections renders in full (and only those are charged).
  const sectionCount = Math.min(blueprint.sections.length, billingCap);
  console.log("[detail-page] category=%s legacy=%s plannedSections=%d cap=%d",
    detailCategory, blueprint.usesLegacyFormat, sectionCount, billingCap);

  const encoder = new TextEncoder();

  // 扣费（开流前）：按规划的 section 数计费（≤ 中文 8 / 海外 6 的封顶）。
  // 余额不足 → 402 SSE 帧；生成失败 → stream catch 里退款。
  const userId = resolveUserId(req);
  let charge: ChargeHandle;
  try {
    const perSection = await getModelCost("detail-page", DETAIL_PAGE_PER_SECTION);
    charge = await chargeForGeneration(userId, perSection * Math.max(1, sectionCount), "detail-page");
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

        // Compile the layered copy policy ONCE from the user's product description.
        // approved_copy is derived from the selling points the user typed; the block
        // tells the planner to RENDER that copy clearly (the main fix) while keeping
        // the hero text-light, gating size/trust signals, and hard-blocking efficacy.
        // hasDimensions: only allow size numbers when the description actually carries
        // a real measurement (digits + a length unit), else 尺寸图 stays number-free.
        const hasDimensions = /\d+\s*(?:mm|cm|m|毫米|厘米|米|英寸|inch|寸)\b/i.test(productDesc);
        const copyPolicy = compileCopyPolicy({ productDesc, isFood, evidence });
        const copyPolicyBlock = buildCopyPolicyBlock(copyPolicy, { hasDimensions });
        console.log("[detail-page] copy policy: approved=%d forbidden=%d gated=%d",
          copyPolicy.approved_copy.length, copyPolicy.forbidden_copy.length, copyPolicy.requires_evidence.length);

        const planResult = await chatCompletionWithFallback({
          messages: [
            { role: "system", content: hasReferenceImage
                ? buildPlannerImage(outputLanguage, blueprintBlock, sectionCount, copyPolicyBlock)
                : buildPlannerText(outputLanguage, blueprintBlock, sectionCount, copyPolicyBlock) },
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

        const sections = plan.sections.slice(0, sectionCount);
        const brandColor = plan.brandColor || "#6B4EFF";
        const productDescription = plan.productDescription ?? "";

        console.log("[detail-page] PLAN done, sections=%d", sections.length);
        send({ event: "plan", totalSections: sections.length, brandColor });
        // [DEBUG] expose the per-section planner prompts so we can inspect exactly what
        // each section asks the image model to render (review aid; safe to remove).
        send({ event: "sections_plan", sections: sections.map((s, i) => ({ index: i, title: s.title, prompt: s.prompt })) });

        // ── Product-consistency anchoring ───────────────────────────────────
        // The ANCHOR is the single reference image every section is edited FROM,
        // so the product is identical across all panels.
        //   · Uploaded photo present  → it is the anchor; every section is an
        //     /edit off it with PRODUCT_PRESERVE_CLAUSE injected.
        //   · No photo                → "hero-derive": generate section 0 (hero)
        //     FIRST as text-to-image, then use the hero's returned url as the
        //     anchor for sections 1..N via /edit, so they copy the hero's exact
        //     product instead of each inventing a different one (the old bug).
        // Partial-failure tolerant: a single bad later section never kills the set
        // (it's skipped); only a failed HERO (no anchor possible) aborts.
        const total = sections.length;
        // Structured-done bookkeeping (Phase-1 piece E):
        //   · successCount    — sections that streamed a `section` event (got an image).
        //   · droppedSections — HARD-BLOCKED by the compliance guard (never sent to fal).
        //   · failedSections  — reached fal but produced no image / errored.
        // successCount + dropped + failed === total once every section has settled.
        let successCount = 0;
        const droppedSections: SectionOutcome[] = [];
        const failedSections: SectionOutcome[] = [];

        // Collect compliance issues across all sections, deduped by type+match, so
        // the client gets ONE consolidated "what was removed and why" list (emitted
        // with the terminal `done`). The detail-page is multi-section; reporting per
        // section would spam identical reasons (e.g. every panel mentions 认证).
        const issuesByKey = new Map<string, ComplianceIssue>();
        const collectIssues = (issues: ComplianceIssue[]) => {
          for (const it of issues) issuesByKey.set(`${it.type}|${it.match}`, it);
        };

        // Build a section's image call. `anchorUrl` null → text-to-image; set → /edit
        // off the anchor (OpenAI GPT Image direct via openai-image helpers; the bytes
        // are re-hosted on fal.storage). Returns the produced url, or undefined on
        // no-image. Applies the compliance guard to the prompt BEFORE generating
        // (strip in-image violations; throw a Chinese error on a hard block so the
        // section is skipped, not rendered).
        const renderSection = async (
          section: { title: string; prompt: string },
          idx: number,
          anchorUrl: string | null,
          // Web-grounding for the hero (no photo): real reference photo bytes +
          // image-verified appearance, used to render the ACTUAL product.
          groundRef?: { bytes?: Buffer; mime?: string; appearance: string } | null,
        ): Promise<string | undefined> => {
          // Compliance scans the SECTION CONTENT only — never the
          // PRODUCT_PRESERVE_CLAUSE, whose anti-fabrication wording (e.g.
          // "certification") would otherwise trip the guard on its OWN instruction
          // and block every anchored section. Scan first, THEN prepend the clause.
          const guard = applyCompliance(section.prompt, { isFood, evidence });
          if (guard.issues.length) collectIssues(guard.issues);
          if (guard.stripped.length) {
            console.warn("[detail-page] section %d stripped %d compliance clause(s): %s",
              idx, guard.stripped.length, guard.stripped.map((v) => v.match).join(", "));
          }
          if (!guard.ok) {
            // Hard block (medical / food-efficacy / illegal-exaggeration) → skip
            // this section (partial-OK); the consolidated issue list still reports it.
            // Thrown as a BlockedSectionError so the caller files it under
            // `droppedSections` (never sent to the image model), not `failedSections`.
            console.warn("[detail-page] section %d BLOCKED: %s", idx, guard.blocked.map((v) => v.type).join(","));
            throw new BlockedSectionError(guard.errorMessage ?? "内容存在合规风险，已跳过该 section。");
          }
          const safeSection = guard.text;

          // Web-grounded hero (no photo): prefix the image-verified true appearance
          // and, when a real reference photo survived the filter, render the hero
          // image-to-image off it — so the hero is the ACTUAL product, not the icon.
          if (!anchorUrl && groundRef) {
            const gp = `【产品真实外观，以此为准（来自真实图片核对）】${groundRef.appearance}\n\n${safeSection} Portrait orientation. Premium Chinese e-commerce detail page section.`;
            console.log("[detail-page] section %d web-grounded (ref=%s)", idx, !!groundRef.bytes);
            return groundRef.bytes
              ? (await editImagesFromBytes({ prompt: gp, imageBytes: groundRef.bytes, mimeType: groundRef.mime || "image/jpeg", size: "1024x1536", quality: imageQuality, n: 1, outputFormat: "jpeg" }))[0]
              : (await generateImages({ prompt: gp, size: "1024x1536", quality: imageQuality, n: 1, outputFormat: "jpeg" }))[0];
          }

          const sectionPrompt = anchorUrl
            ? buildAnchoredEditPrompt(safeSection, productDescription || undefined)
            : `${safeSection} Portrait orientation. Premium Chinese e-commerce detail page section.`;

          console.log("[detail-page] section %d anchored=%s", idx, !!anchorUrl);
          const url = anchorUrl
            ? (await editImageOnce({
                prompt: sectionPrompt,
                imageUrl: anchorUrl,
                size: "1024x1536",
                quality: imageQuality,
                outputFormat: "jpeg",
              })) ?? undefined
            : (await generateImages({
                prompt: sectionPrompt,
                size: "1024x1536",
                quality: imageQuality,
                n: 1,
                outputFormat: "jpeg",
              }))[0];
          return url;
        };

        // Terminal `done` (Phase-1 piece E) carries success/dropped/failed bookkeeping
        // PLUS the consolidated compliance issues, so the client can show one
        // "rendered X, dropped Y (reason), failed Z (reason)" summary for the page.
        // IDEMPOTENT: maybeDone() may fire it the instant the last section settles AND
        // the post-run belt-and-suspenders calls it again — this flag makes the 2nd a
        // no-op so the client gets EXACTLY ONE `done`.
        let doneSent = false;
        const sendDone = () => {
          if (doneSent) return;
          doneSent = true;
          send({
            event: "done",
            totalSections: total,
            successSections: successCount,
            // sorted by index so the UI lists them in section order
            droppedSections: [...droppedSections].sort((a, b) => a.index - b.index),
            failedSections: [...failedSections].sort((a, b) => a.index - b.index),
            complianceIssues: [...issuesByKey.values()],
          });
        };

        // Fire the terminal `done` once every section has settled (success + dropped +
        // failed === total) AND at least one section succeeded. The all-failed/all-
        // dropped case is intentionally NOT closed here: the post-run check below
        // treats zero successes as a total failure → refund + `error` (never both a
        // `done` and an `error`), preserving the original contract.
        const settledCount = () => successCount + droppedSections.length + failedSections.length;
        const maybeDone = () => { if (settledCount() === total && successCount > 0) sendDone(); };

        const emit = (idx: number, title: string, url: string) => {
          send({ event: "section", index: idx, title, url: proxify(url) });
          successCount++;
          maybeDone();
        };

        // Classify a caught section error into dropped (hard compliance block, never
        // sent to fal) vs failed (reached fal but errored / no image). One helper so
        // the hero path and runRest record outcomes IDENTICALLY.
        const recordFailure = (idx: number, title: string, err: unknown) => {
          if (err instanceof BlockedSectionError) {
            droppedSections.push({ index: idx, title, reason: err.reason });
          } else {
            failedSections.push({ index: idx, title, reason: safeClientMessage(err) });
          }
        };

        // Run the remaining sections (after the anchor is known) in parallel, each
        // settling independently so one failure doesn't reject the rest.
        const runRest = async (startIdx: number, anchorUrl: string) => {
          await Promise.all(
            sections.slice(startIdx).map(async (section, offset) => {
              const idx = startIdx + offset;
              try {
                const url = await renderSection(section, idx, anchorUrl);
                if (!url) {
                  // Reached fal but no image came back → a failure, not a drop.
                  console.warn("[detail-page] section %d: no image", idx);
                  failedSections.push({ index: idx, title: section.title, reason: "模型未返回图片" });
                  maybeDone();
                  return;
                }
                emit(idx, section.title, url);
              } catch (err) {
                // Skip this section; keep the rest (partial-OK). Never reject the set.
                console.warn("[detail-page] section %d failed: %s", idx, String(err));
                recordFailure(idx, section.title, err);
                maybeDone();
              }
            })
          );
        };

        const uploadedAnchor = resolveAnchorUrl(imageUrl);
        if (uploadedAnchor) {
          // Photo uploaded → it anchors every section. All sections run in parallel.
          await runRest(0, uploadedAnchor);
        } else {
          // No photo → web-ground the product so the HERO (section 0) shows the ACTUAL
          // product (not the category icon), then derive every other section from it.
          let groundRef: { bytes?: Buffer; mime?: string; appearance: string } | null = null;
          if (shouldGroundFromWeb({ hasUserPhoto: false, productName: productDesc, deliverable: "详情图" })) {
            send({ event: "grounding", status: "searching" });
            const g = await groundProductFromWeb(productDesc);
            if (g) {
              groundRef = {
                appearance: g.appearance,
                bytes: g.refImageBase64 ? Buffer.from(g.refImageBase64, "base64") : undefined,
                mime: g.refImageMime ?? "image/jpeg",
              };
              send({ event: "grounding", status: "done", confidence: g.confidence, hasRef: !!groundRef.bytes });
            } else {
              send({ event: "grounding", status: "skipped" });
            }
          }
          const hero = sections[0];
          let heroUrl: string | undefined;
          try {
            heroUrl = await renderSection(hero, 0, null, groundRef); // web-grounded hero (text→img / img→img)
          } catch (err) {
            throw new Error(`详情图首图生成失败：${String(err)}`);
          }
          if (!heroUrl) throw new Error("详情图首图生成失败，无法作为后续锁定基准。");
          emit(0, hero.title, heroUrl);
          // Sections 1..N edit FROM the hero so the product stays identical.
          if (sections.length > 1) await runRest(1, heroUrl);
        }

        // If NOT a single section produced an image, refund + error (treat the whole
        // set as a failure — no terminal `done` is sent in that case, by design).
        // Otherwise guarantee a terminal `done`: maybeDone() already fired it once all
        // sections settled, but this is the belt-and-suspenders close in case a race /
        // early return left settledCount < total — the UI must never hang waiting.
        if (successCount === 0) {
          throw new Error("详情图全部 section 生成失败，请稍后重试。");
        }
        sendDone();
      } catch (err) {
        // 规划/生成失败 → 退回已扣算力（幂等）。
        await charge.refund();
        send({ event: "error", message: safeClientMessage(err) });
      } finally {
        // 客户端中途断开 → 流已被 cancel,close() 会抛 TypeError;吞掉,绝不让它崩进程。
        try { controller.close(); } catch { /* stream already closed (client disconnected) */ }
      }
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}
