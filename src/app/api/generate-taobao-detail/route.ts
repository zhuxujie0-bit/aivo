import { NextRequest } from "next/server";
import sharp from "sharp";
import { fal } from "@fal-ai/client";
import { applyCompliance, resolveIsFood, type Evidence, type ComplianceIssue } from "@/lib/compliance-guard";
import { generateImages, editImageOnce, editImagesFromBytes } from "@/lib/openai-image";
import { groundProductFromWeb, shouldGroundFromWeb } from "@/lib/image-grounding";
import { TAOBAO_DETAIL_MODULES, type TaobaoDetailCtx } from "@/lib/taobao-detail-template";
import {
  resolveUserId,
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsSSE,
  type ChargeHandle,
} from "@/lib/credit-guard";
import { DETAIL_PAGE_PER_SECTION } from "@/lib/credit-costs";
import { getModelCost } from "@/lib/model-configs";

// ── 天猫/淘宝「详情页 10 模块固定标准」生成路由 ─────────────────────────────────
// 平台=淘宝 且 deliverable=详情图 → 走这里（规则见 src/lib/taobao-detail-template.ts）。
// IMAGE 模块（①②③④⑥⑦⑧）：web-grounding 拿真实外观 → 第①张KV为锚 → 其余图生图锚定（产品一致）。
// TEXT  模块（⑤参数 ⑨FAQ ⑩催单）：SVG 文字模板 → sharp 转 PNG → fal.storage（像素级清晰文字）。
//   ⚠️ SVG 中文渲染需运行环境装有 CJK 字体（生产 Linux：apt install fonts-noto-cjk）。
export const maxDuration = 300;

fal.config({ credentials: process.env.FAL_KEY });

const SSE_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

// SVG → PNG → fal.storage（同 fal.media 输出，下游 allowlist/落库/下载无需改）。
async function renderTextModuleToUrl(svg: string): Promise<string> {
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  const blob = new Blob([new Uint8Array(png)], { type: "image/png" });
  return fal.storage.upload(blob);
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return new Response(`data: ${JSON.stringify({ event: "error", message: "bad json" })}\n\n`, { status: 400, headers: SSE_HEADERS });
  }

  const productName = String(body.productName ?? body.productDesc ?? body.userInput ?? "").trim();
  const imageUrl = typeof body.imageUrl === "string" && body.imageUrl ? body.imageUrl : undefined;
  const q = body.imageQuality;
  const imageQuality: "low" | "medium" | "high" = q === "high" ? "high" : q === "low" ? "low" : "medium";
  const category = typeof body.category === "string" ? body.category : undefined;
  const evidence = body.evidence as Evidence | undefined;
  const isFood = resolveIsFood(productName, category, body.isFood as boolean | undefined);
  const specs = Array.isArray(body.specs) ? (body.specs as TaobaoDetailCtx["specs"]) : undefined;
  const faqs = Array.isArray(body.faqs) ? (body.faqs as TaobaoDetailCtx["faqs"]) : undefined;

  if (!productName) {
    return new Response(`data: ${JSON.stringify({ event: "error", message: "productName is required" })}\n\n`, { status: 400, headers: SSE_HEADERS });
  }

  const encoder = new TextEncoder();
  const total = TAOBAO_DETAIL_MODULES.length; // 10

  const userId = resolveUserId(req);
  let charge: ChargeHandle;
  try {
    const perSection = await getModelCost("detail-page", DETAIL_PAGE_PER_SECTION);
    charge = await chargeForGeneration(userId, perSection * total, "detail-page");
  } catch (e) {
    if (e instanceof GuardInsufficient) return insufficientCreditsSSE(e.balance, e.needed, SSE_HEADERS);
    throw e;
  }

  const stream = new ReadableStream({
    async start(controller) {
      const send = (d: object) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(d)}\n\n`));
        } catch {
          /* closed */
        }
      };

      let successCount = 0;
      const failedSections: { index: number; title: string; reason: string }[] = [];
      const issuesByKey = new Map<string, ComplianceIssue>();
      const collect = (issues: ComplianceIssue[]) => {
        for (const it of issues) issuesByKey.set(`${it.type}|${it.match}`, it);
      };

      try {
        console.log("[taobao-detail] START product=%s hasPhoto=%s", productName, !!imageUrl);
        send({ event: "planning", totalSections: total });
        send({ event: "plan", totalSections: total, brandColor: "#1b2a4a" });

        // ── Web visual grounding (no photo + triggering product) ──────────────
        let appearance = "";
        let groundRefBytes: Buffer | null = null;
        let groundRefMime = "image/jpeg";
        if (!imageUrl && shouldGroundFromWeb({ hasUserPhoto: false, productName, deliverable: "详情图" })) {
          send({ event: "grounding", status: "searching" });
          const g = await groundProductFromWeb(productName);
          if (g) {
            appearance = g.appearance;
            if (g.refImageBase64) {
              groundRefBytes = Buffer.from(g.refImageBase64, "base64");
              groundRefMime = g.refImageMime ?? "image/jpeg";
            }
            send({ event: "grounding", status: "done", confidence: g.confidence, hasRef: !!groundRefBytes });
          } else {
            send({ event: "grounding", status: "skipped" });
          }
        }

        const ctx: TaobaoDetailCtx = { productName, appearance, isFood, specs, faqs };

        // Render one module → url | undefined.
        //  · TEXT module → SVG → PNG → fal.storage.
        //  · IMAGE module → grounded image-to-image; `anchorUrl` set → edit off the KV.
        const renderModule = async (moduleIdx: number, anchorUrl: string | null): Promise<string | undefined> => {
          const m = TAOBAO_DETAIL_MODULES[moduleIdx];
          if (m.kind === "text" && m.buildSvg) {
            return renderTextModuleToUrl(m.buildSvg(ctx));
          }
          if (!m.buildPrompt) return undefined;
          const guard = applyCompliance(m.buildPrompt(ctx), { isFood, evidence });
          if (guard.issues.length) collect(guard.issues);
          if (!guard.ok) throw new Error(guard.errorMessage ?? "内容存在合规风险，已停止。");
          const safe = guard.text;
          const ref = anchorUrl ?? imageUrl ?? null;
          if (ref) {
            return (await editImageOnce({ prompt: safe, imageUrl: ref, size: "1024x1536", quality: imageQuality, outputFormat: "jpeg" })) ?? undefined;
          }
          if (groundRefBytes) {
            return (await editImagesFromBytes({ prompt: safe, imageBytes: groundRefBytes, mimeType: groundRefMime, size: "1024x1536", quality: imageQuality, n: 1, outputFormat: "jpeg" }))[0];
          }
          return (await generateImages({ prompt: safe, size: "1024x1536", quality: imageQuality, n: 1, outputFormat: "jpeg" }))[0];
        };

        // 模块① KV FIRST — the visual anchor every IMAGE module edits FROM (product consistency).
        let kvUrl: string | undefined;
        try {
          kvUrl = await renderModule(0, null);
        } catch (err) {
          throw new Error(`详情页首屏KV生成失败：${String(err)}`);
        }
        if (!kvUrl) throw new Error("详情页首屏KV生成失败，无法作为后续锚定基准。");
        send({ event: "section", index: 0, title: TAOBAO_DETAIL_MODULES[0].title, url: kvUrl });
        successCount++;

        // 模块②..⑩ in parallel. IMAGE modules edit off the KV; TEXT modules render SVG.
        await Promise.all(
          TAOBAO_DETAIL_MODULES.slice(1).map(async (m) => {
            try {
              const url = await renderModule(m.index, m.kind === "image" ? kvUrl! : null);
              if (!url) {
                failedSections.push({ index: m.index, title: m.title, reason: "未返回图片" });
                return;
              }
              send({ event: "section", index: m.index, title: m.title, url });
              successCount++;
            } catch (err) {
              console.warn("[taobao-detail] module %d (%s) failed: %s", m.index, m.title, String(err));
              failedSections.push({ index: m.index, title: m.title, reason: String(err) });
            }
          }),
        );

        if (successCount === 0) throw new Error("淘宝详情页全部模块生成失败，请稍后重试。");
        send({
          event: "done",
          totalSections: total,
          successSections: successCount,
          droppedSections: [],
          failedSections: failedSections.sort((a, b) => a.index - b.index),
          complianceIssues: [...issuesByKey.values()],
        });
      } catch (err) {
        await charge.refund();
        send({ event: "error", message: String(err) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}
