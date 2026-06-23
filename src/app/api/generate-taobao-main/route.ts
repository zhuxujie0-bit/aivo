import { NextRequest } from "next/server";
import { applyCompliance, resolveIsFood, type Evidence, type ComplianceIssue } from "@/lib/compliance-guard";
import { generateImages, editImageOnce, editImagesFromBytes } from "@/lib/openai-image";
import { groundProductFromWeb, shouldGroundFromWeb } from "@/lib/image-grounding";
import { TAOBAO_MAIN_ROLES } from "@/lib/taobao-main-template";
import {
  resolveUserId,
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsSSE,
  type ChargeHandle,
} from "@/lib/credit-guard";
import { IMAGE_COST } from "@/lib/credit-costs";
import { getModelCost } from "@/lib/model-configs";

// ── 天猫/淘宝「5 张主图固定套图」生成路由 ───────────────────────────────────────
// 平台=淘宝/天猫 且 deliverable=主图 时走这里（规则见 src/lib/taobao-main-template.ts）。
// 流程：web-grounding 拿真实外观 → 第1张(搜索首图)为锚 → ②③④⑤ 图生图锚定 → 5 张产品一致。
// 用户上传了产品图 → 直接用它做每张的锚（真图优先）。第5张强制纯白底。逐张流式返回。
export const maxDuration = 300;

const SSE_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return new Response(`data: ${JSON.stringify({ event: "error", message: "bad json" })}\n\n`, { status: 400, headers: SSE_HEADERS });
  }

  const productName = String(body.productName ?? body.userInput ?? "").trim();
  const imageUrl = typeof body.imageUrl === "string" && body.imageUrl ? body.imageUrl : undefined;
  const q = body.imageQuality;
  const imageQuality: "low" | "medium" | "high" = q === "high" ? "high" : q === "low" ? "low" : "medium";
  const category = typeof body.category === "string" ? body.category : undefined;
  const evidence = body.evidence as Evidence | undefined;
  const hook = typeof body.hook === "string" ? body.hook : undefined;
  const isFood = resolveIsFood(productName, category, body.isFood as boolean | undefined);

  if (!productName) {
    return new Response(`data: ${JSON.stringify({ event: "error", message: "productName is required" })}\n\n`, { status: 400, headers: SSE_HEADERS });
  }

  const encoder = new TextEncoder();
  const total = TAOBAO_MAIN_ROLES.length; // 5

  // 扣费（开流前）：5 张图。余额不足 → 402 SSE；生成失败 → catch 里退款。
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
        console.log("[taobao-main] START product=%s hasPhoto=%s", productName, !!imageUrl);
        send({ event: "planning", totalSections: total });
        send({ event: "plan", totalSections: total, brandColor: "#6B4EFF" });

        // ── Web visual grounding (no user photo + triggering product) ─────────
        let appearance = "";
        let groundRefBytes: Buffer | null = null;
        let groundRefMime = "image/jpeg";
        if (!imageUrl && shouldGroundFromWeb({ hasUserPhoto: false, productName, deliverable: "主图" })) {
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

        // Render one role. `anchorUrl` set → image-to-image off it (product consistency).
        // The HERO (anchorUrl null) is grounded: user photo → web reference photo → text.
        const renderRole = async (roleIdx: number, anchorUrl: string | null): Promise<string | undefined> => {
          const role = TAOBAO_MAIN_ROLES[roleIdx];
          const guard = applyCompliance(role.buildPrompt({ productName, appearance, hook }), { isFood, evidence });
          if (guard.issues.length) collect(guard.issues);
          if (!guard.ok) throw new Error(guard.errorMessage ?? "内容存在合规风险，已停止。");
          const safe = guard.text;
          const ref = anchorUrl ?? imageUrl ?? null; // hero anchors on user photo if present
          if (ref) {
            return (await editImageOnce({ prompt: safe, imageUrl: ref, size: "1024x1024", quality: imageQuality, outputFormat: "jpeg" })) ?? undefined;
          }
          if (groundRefBytes) {
            return (await editImagesFromBytes({ prompt: safe, imageBytes: groundRefBytes, mimeType: groundRefMime, size: "1024x1024", quality: imageQuality, n: 1, outputFormat: "jpeg" }))[0];
          }
          return (await generateImages({ prompt: safe, size: "1024x1024", quality: imageQuality, n: 1, outputFormat: "jpeg" }))[0];
        };

        // 第1张(搜索首图) FIRST — it becomes the visual anchor every other image edits FROM,
        // so all 5 show an identical product.
        let heroUrl: string | undefined;
        try {
          heroUrl = await renderRole(0, null);
        } catch (err) {
          throw new Error(`主图首图生成失败：${String(err)}`);
        }
        if (!heroUrl) throw new Error("主图首图生成失败，无法作为后续套图基准。");
        send({ event: "section", index: 0, title: TAOBAO_MAIN_ROLES[0].title, url: heroUrl });
        successCount++;

        // ②③④⑤ in parallel, each edited off the hero (identical product, different role).
        await Promise.all(
          TAOBAO_MAIN_ROLES.slice(1).map(async (role) => {
            try {
              const url = await renderRole(role.index, heroUrl!);
              if (!url) {
                failedSections.push({ index: role.index, title: role.title, reason: "模型未返回图片" });
                return;
              }
              send({ event: "section", index: role.index, title: role.title, url });
              successCount++;
            } catch (err) {
              console.warn("[taobao-main] role %d (%s) failed: %s", role.index, role.title, String(err));
              failedSections.push({ index: role.index, title: role.title, reason: String(err) });
            }
          }),
        );

        if (successCount === 0) throw new Error("淘宝主图全部生成失败，请稍后重试。");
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
