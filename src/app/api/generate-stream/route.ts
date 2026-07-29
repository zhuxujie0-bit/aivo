import { NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { generateImages, editImages, editImagesFromBytes, editImagesMulti, toImageSize, type ImageQuality } from "@/lib/openai-image";
import { groundProductFromWeb, shouldGroundFromWeb } from "@/lib/image-grounding";
import {
  resolveUserId,
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsSSE,
  type ChargeHandle,
} from "@/lib/credit-guard";
import { IMAGE_COST } from "@/lib/credit-costs";
import { getModelCost } from "@/lib/model-configs";
import { normalizeOutputLang, promptLangLabel } from "@/lib/lang";
import { createPending, markDone, markFailed } from "@/lib/generated-assets";
import { applyCompliance, resolveIsFood, type Evidence } from "@/lib/compliance-guard";
import { safeClientMessage } from "@/lib/client-error";
import { proxifyAll, resolveInput, resolveInputs } from "@/lib/media-proxy";
import { normalizeImageReferences } from "@/lib/generation-reference";

export const maxDuration = 300;

const SSE_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

type FalImageSize = { width: number; height: number };

function ratioToSize(ratio: string): FalImageSize {
  if (["9:16", "4:5", "3:4", "2:3"].includes(ratio)) return { width: 1024, height: 1536 };
  if (["16:9", "3:2", "4:3", "5:4"].includes(ratio)) return { width: 1536, height: 1024 };
  return { width: 1024, height: 1024 };
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return new Response(
      `data: ${JSON.stringify({ event: "error", message: "Invalid request body" })}\n\n`,
      { status: 400, headers: SSE_HEADERS }
    );
  }

  const {
    prompt,
    ratio,
    numImages = 1,
    imageQuality = "medium",
    // promptPreview / context: client-supplied so the persisted asset keeps the
    // same display label + gallery grouping the old client-side save used to set.
    promptPreview,
    context,
    isFood,
    category,
    evidence,
    // The user's ORIGINAL product text (e.g. "加拿大海参") — used to web-search the
    // product's real appearance when no reference photo was uploaded, so the model
    // renders the actual product, not the category's iconic stand-in. Optional.
    productName,
    deliverable,
    outputLanguage,
  } = body as {
    prompt?: string;
    imageUrl?: string;
    ratio?: string;
    numImages?: number;
    imageQuality?: string;
    promptPreview?: string;
    context?: string;
    isFood?: boolean;
    category?: string;
    evidence?: Evidence;
    productName?: string;
    deliverable?: string;
    outputLanguage?: string;
  };

  // Client may send back a url we earlier proxied (/api/m/…). Unseal to the REAL
  // provider url BEFORE it is used as a generation input (edit) / passed to the
  // provider, so the downstream provider sees the genuine fal CDN host.
  const imageUrl = resolveInput((body as { imageUrl?: string }).imageUrl) || undefined;

  // 用户上传的全部参考图(多图优先,回退单张 imageUrl)。多图时所有变体都吃全部参考图,
  // 模型按提示词灵活取角度,而不是锁死第一张。编辑单张生成图时 imageUrls 为空 → 单图路径。
  const refImageUrls: string[] = resolveInputs(
    Array.isArray((body as { imageUrls?: unknown }).imageUrls)
      ? ((body as { imageUrls?: unknown[] }).imageUrls as unknown[]).filter((u): u is string => typeof u === "string" && !!u)
      : []
  );
  const references = normalizeImageReferences(imageUrl, refImageUrls);
  const userRefs = references.references;

  // Resolve the food flag SERVER-SIDE (food-efficacy ban defaults ON): auto-detect
  // from the prompt + optional category; body.isFood can only force it ON. This is
  // the single value threaded into the guard so the SAME isFood drives every scan.
  const resolvedIsFood = resolveIsFood(prompt, category, isFood);

  const encoder = new TextEncoder();

  // 扣费（开流前）。每张图按 IMAGE_COST 计；余额不足直接返回 402 SSE 帧。
  // 生成失败（fal 没返回图）→ 退款；成功 → 服务端落库，离开页面也不丢。
  const count = Math.min(Math.max(1, Number(numImages) || 1), 4);
  const userId = resolveUserId(req);
  const REASON = "image-generate";
  const chargeRef = randomUUID(); // explicit ref so the persisted row can reconstruct the charge
  let totalCost = 0;
  let charge: ChargeHandle;
  try {
    const unitCost = await getModelCost("image-generate", IMAGE_COST);
    totalCost = unitCost * count;
    charge = await chargeForGeneration(userId, totalCost, REASON, chargeRef);
  } catch (e) {
    if (e instanceof GuardInsufficient) return insufficientCreditsSSE(e.balance, e.needed, SSE_HEADERS);
    throw e;
  }

  // 提交前先落一条 pending 行：即使生成中进程崩溃 / 流被中断，也留有可追溯记录。
  // 图片是同步生成，成功即 markDone（服务端持久化，先于发往客户端 SSE），所以
  // 用户提前离开也能在「我的资产」看到图。失败（无图）→ markFailed + 退款。
  const pending = await createPending({
    userId,
    kind: "image",
    provider: "openai",
    model: references.mode === "none" ? "gpt-image" : "gpt-image-edit",
    cost: charge.charged ? totalCost : 0,
    chargeRef: charge.charged ? chargeRef : null,
    chargeReason: REASON,
    promptPreview: (typeof promptPreview === "string" ? promptPreview : prompt ?? "").slice(0, 280),
    context: typeof context === "string" ? context : "",
  });

  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: object) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        } catch { /* closed */ }
      };

      let timerId: ReturnType<typeof setInterval> | null = null;
      let elapsed = 0;

      try {
        if (!prompt?.trim()) throw new Error("Prompt is required");

        // Preflight compliance (local, no network), THREE-TIER:
        //   · BLOCK  → medical / food-efficacy / illegal-exaggeration → refuse here.
        //   · STRIP  → unverified 认证/评分/销量/退款/竞品/100%-成分 → removed; the
        //              image still generates and we report what was removed via the
        //              `compliance` SSE event so the UI can prompt for proof.
        //   · ALLOW  → matching `evidence` keeps the wording (frontend feeds later).
        const guard = applyCompliance(prompt, { isFood: resolvedIsFood, evidence });
        if (guard.stripped.length) {
          console.warn("[generate-stream] stripped %d compliance clause(s): %s",
            guard.stripped.length, guard.stripped.map((v) => v.match).join(", "));
        }
        if (guard.issues.length) {
          // Surface every issue (block + strip) so the client can tell the user what
          // was removed and why. Sent before the block-throw too, so a refusal still
          // carries the per-item reasons alongside the terminal error.
          send({ event: "compliance", issues: guard.issues });
        }
        if (!guard.ok) {
          console.warn("[generate-stream] BLOCKED: %s", guard.blocked.map((v) => v.type).join(","));
          throw new Error(guard.errorMessage ?? "内容存在合规风险，已停止生成。");
        }
        const safePrompt = guard.text;

        // Hand the persisted pending-row id to the client up front (Bug 4 resume).
        // If the user leaves mid-generation the SSE dies, but this fal call still
        // completes server-side and markDone persists the image below — so on
        // return the client polls /api/generate-status?assetId=<id> to surface the
        // finished image into chat instead of being told it was cancelled/refunded.
        if (pending) send({ event: "pending", assetId: pending.id });

        send({ event: "queue_status", data: { status: "running", position: 0 } });

        // ── Web visual grounding (anti-hallucination) ─────────────────────────
        // No reference photo + a specific named product → look up its REAL look by
        // image search (cached, deceptive results vision-filtered) so we render the
        // ACTUAL product, not the category's iconic stand-in (加拿大海参, not the spiky
        // 刺参). The web-verified appearance OVERRIDES the LLM's (often wrong) knowledge,
        // and the best real photo drives image-to-image. Non-blocking: any failure or a
        // non-triggering product just falls through to plain generation.
        const lang = normalizeOutputLang(outputLanguage);
        const languageGuard = lang
          ? `CRITICAL LANGUAGE REQUIREMENT: Any visible text, headline, label, packaging copy, UI text, or caption rendered inside the image must be in ${promptLangLabel(lang)} only. Do not render English text unless the target language is English.\n\n`
          : "";
        const productIdentityLock = references.mode === "none"
          ? ""
          : "PRODUCT IDENTITY LOCK (MANDATORY): The supplied reference photo is the authoritative product. Reproduce only that exact product's geometry, proportions, material, finish, holes, fasteners, markings, and color. A broad text label must never replace it with a generic or unrelated product. Do not turn the referenced product into a watch, wearable, electronics device, or any other category unless the reference itself is that product.\n\n";
        let genPrompt = languageGuard + productIdentityLock + safePrompt;
        let groundRefBytes: Buffer | null = null;
        let groundRefMime = "image/jpeg";
        if (references.mode === "none" && productName && shouldGroundFromWeb({ hasUserPhoto: false, productName, deliverable })) {
          send({ event: "grounding", status: "searching" });
          const g = await groundProductFromWeb(productName);
          if (g) {
            genPrompt = `${languageGuard}【产品真实外观，以此为准（来自真实图片核对）】${g.appearance}\n\n${safePrompt}`;
            if (g.refImageBase64) {
              groundRefBytes = Buffer.from(g.refImageBase64, "base64");
              groundRefMime = g.refImageMime ?? "image/jpeg";
            }
            send({ event: "grounding", status: "done", confidence: g.confidence, hasRef: !!groundRefBytes });
          } else {
            send({ event: "grounding", status: "skipped" });
          }
        }

        timerId = setInterval(() => {
          elapsed++;
          send({ event: "generating", elapsed });
        }, 1000);

        const size = toImageSize(ratioToSize(ratio ?? "1:1"));
        const quality: ImageQuality =
          imageQuality === "high" ? "high" : imageQuality === "low" ? "low" : "medium";

        // Generation runs directly against OpenAI GPT Image; bytes re-hosted on fal.storage.
        // Priority: user photo edit → web-grounded image-to-image (real ref) → plain text gen.
        // `genPrompt` is the compliance-guarded prompt, prefixed with the web-verified
        // appearance when grounding fired.
        const MULTI_REF_HINT =
          "[Multiple reference photos] You are given several photos of the SAME product from different angles / states (some may have text or overlays baked in). Reproduce ONLY the real product's true appearance, choosing the angle / state most relevant to the requested image; ignore any text, badges, or graphics in the references. ";
        const imageUrls: string[] = userRefs.length > 1
          ? await editImagesMulti({ prompt: MULTI_REF_HINT + genPrompt, imageUrls: userRefs, size, quality, n: count })
          : references.mode === "single" && references.primary
          ? await editImages({ prompt: genPrompt, imageUrl: references.primary, size, quality, n: count })
          : groundRefBytes
          ? await editImagesFromBytes({ prompt: genPrompt, imageBytes: groundRefBytes, mimeType: groundRefMime, size, quality, n: count })
          : await generateImages({ prompt: genPrompt, size, quality, n: count });

        clearInterval(timerId);
        timerId = null;

        if (!imageUrls.length) throw new Error("No images returned");

        // 关键：先服务端落库，再发往客户端。这样即便客户端已离开（send 进了
        // 一条已关闭的流被 catch 吞掉），图片也已持久化到该用户资产 —— 扣费即公平。
        if (pending) await markDone(pending.id, imageUrls);

        // Proxify ONLY the copy sent to the client; markDone above keeps raw urls (DB/server).
        send({ event: "result", imageUrls: proxifyAll(imageUrls), elapsed });
        send({ event: "queue_status", data: { status: "finished" } });
      } catch (err) {
        if (timerId) clearInterval(timerId);
        // 真失败（fal 没出图 / 抛错）→ 标记失败并退回已扣算力（幂等，安全）。
        if (pending) await markFailed(pending.id, String(err));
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
