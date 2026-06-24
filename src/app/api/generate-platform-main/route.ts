import { NextRequest } from "next/server";
import { applyCompliance, resolveIsFood, type Evidence, type ComplianceIssue } from "@/lib/compliance-guard";
import { generateImages, editImageOnce, editImagesFromBytes } from "@/lib/openai-image";
import { groundProductFromWeb, shouldGroundFromWeb } from "@/lib/image-grounding";
import { getPlatformConfig } from "@/lib/platform-templates";
import { type PlatformCtx } from "@/lib/platform-templates/_shared";
import {
  resolveUserId, chargeForGeneration, GuardInsufficient, insufficientCreditsSSE, type ChargeHandle,
} from "@/lib/credit-guard";
import { IMAGE_COST } from "@/lib/credit-costs";
import { getModelCost } from "@/lib/model-configs";

// ── 通用「平台主图套图」生成路由 ────────────────────────────────────────────────
// body.platform(淘宝/京东/拼多多/小红书/抖音/1688) → 取该平台配置(规则见
// src/lib/platform-templates/configs.ts)→ web-grounding 拿真实外观 → 第1张为锚 →
// 其余图生图锚定它(产品一致)→ 逐张流式(detail-page SSE 协议,UI 复用)。
export const maxDuration = 300;
const SSE_HEADERS = { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" };

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return new Response(`data: ${JSON.stringify({ event: "error", message: "bad json" })}\n\n`, { status: 400, headers: SSE_HEADERS }); }

  const platform = String(body.platform ?? "").trim();
  const productName = String(body.productName ?? body.userInput ?? "").trim();
  const imageUrl = typeof body.imageUrl === "string" && body.imageUrl ? body.imageUrl : undefined;
  const q = body.imageQuality;
  const imageQuality: "low" | "medium" | "high" = q === "high" ? "high" : q === "low" ? "low" : "medium";
  const category = typeof body.category === "string" ? body.category : undefined;
  const evidence = body.evidence as Evidence | undefined;
  const hook = typeof body.hook === "string" ? body.hook : undefined;
  const isFood = resolveIsFood(productName, category, body.isFood as boolean | undefined);

  const cfg = getPlatformConfig(platform);
  if (!cfg) return new Response(`data: ${JSON.stringify({ event: "error", message: `不支持的平台: ${platform || "(空)"}` })}\n\n`, { status: 400, headers: SSE_HEADERS });
  if (!productName) return new Response(`data: ${JSON.stringify({ event: "error", message: "productName is required" })}\n\n`, { status: 400, headers: SSE_HEADERS });

  const encoder = new TextEncoder();
  const roles = cfg.mainRoles;
  const total = roles.length;

  const userId = resolveUserId(req);
  let charge: ChargeHandle;
  try {
    const perImage = await getModelCost("image", IMAGE_COST);
    charge = await chargeForGeneration(userId, perImage * total, "image");
  } catch (e) {
    if (e instanceof GuardInsufficient) return insufficientCreditsSSE(e.balance, e.needed, SSE_HEADERS);
    throw e;
  }

  const stream = new ReadableStream({
    async start(controller) {
      const send = (d: object) => { try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(d)}\n\n`)); } catch { /* closed */ } };
      let successCount = 0;
      const failedSections: { index: number; title: string; reason: string }[] = [];
      const issuesByKey = new Map<string, ComplianceIssue>();
      const collect = (issues: ComplianceIssue[]) => { for (const it of issues) issuesByKey.set(`${it.type}|${it.match}`, it); };

      try {
        console.log("[platform-main] START platform=%s product=%s hasPhoto=%s", cfg.id, productName, !!imageUrl);
        send({ event: "planning", totalSections: total });
        send({ event: "plan", totalSections: total, brandColor: cfg.palette.main });

        let appearance = "";
        let groundRefBytes: Buffer | null = null;
        let groundRefMime = "image/jpeg";
        if (!imageUrl && shouldGroundFromWeb({ hasUserPhoto: false, productName, deliverable: "主图" })) {
          send({ event: "grounding", status: "searching" });
          const g = await groundProductFromWeb(productName);
          if (g) {
            appearance = g.appearance;
            if (g.refImageBase64) { groundRefBytes = Buffer.from(g.refImageBase64, "base64"); groundRefMime = g.refImageMime ?? "image/jpeg"; }
            send({ event: "grounding", status: "done", confidence: g.confidence, hasRef: !!groundRefBytes });
          } else send({ event: "grounding", status: "skipped" });
        }
        const ctx: PlatformCtx = { productName, appearance, isFood, hook };

        const renderRole = async (idx: number, anchorUrl: string | null): Promise<string | undefined> => {
          const role = roles[idx];
          const guard = applyCompliance(role.buildPrompt(ctx), { isFood, evidence });
          if (guard.issues.length) collect(guard.issues);
          if (!guard.ok) throw new Error(guard.errorMessage ?? "内容存在合规风险,已停止。");
          const safe = guard.text;
          const ref = anchorUrl ?? imageUrl ?? null;
          if (ref) return (await editImageOnce({ prompt: safe, imageUrl: ref, size: cfg.mainSize, quality: imageQuality, outputFormat: "jpeg" })) ?? undefined;
          if (groundRefBytes) return (await editImagesFromBytes({ prompt: safe, imageBytes: groundRefBytes, mimeType: groundRefMime, size: cfg.mainSize, quality: imageQuality, n: 1, outputFormat: "jpeg" }))[0];
          return (await generateImages({ prompt: safe, size: cfg.mainSize, quality: imageQuality, n: 1, outputFormat: "jpeg" }))[0];
        };

        // 第1张为锚(京东=纯白底,其它=搜索首图),其余图生图锚定它。
        let anchorImg: string | undefined;
        try { anchorImg = await renderRole(0, null); } catch (err) { throw new Error(`首图生成失败:${String(err)}`); }
        if (!anchorImg) throw new Error("首图生成失败,无法作为后续套图基准。");
        send({ event: "section", index: 0, title: roles[0].title, url: anchorImg });
        successCount++;

        await Promise.all(roles.slice(1).map(async (role) => {
          try {
            const url = await renderRole(role.index, anchorImg!);
            if (!url) { failedSections.push({ index: role.index, title: role.title, reason: "模型未返回图片" }); return; }
            send({ event: "section", index: role.index, title: role.title, url });
            successCount++;
          } catch (err) {
            console.warn("[platform-main] role %d (%s) failed: %s", role.index, role.title, String(err));
            failedSections.push({ index: role.index, title: role.title, reason: String(err) });
          }
        }));

        if (successCount === 0) throw new Error("主图全部生成失败,请稍后重试。");
        send({ event: "done", totalSections: total, successSections: successCount, droppedSections: [], failedSections: failedSections.sort((a, b) => a.index - b.index), complianceIssues: [...issuesByKey.values()] });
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
