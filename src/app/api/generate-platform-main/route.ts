import { NextRequest } from "next/server";
import { applyCompliance, resolveIsFood, type Evidence, type ComplianceIssue } from "@/lib/compliance-guard";
import { generateImages, editImageOnce, editImagesFromBytes } from "@/lib/openai-image";
import { groundProductFromWeb, shouldGroundFromWeb, analyzeReferenceImages, assignRefsForRoles, type RefKind } from "@/lib/image-grounding";
import { getPlatformConfig } from "@/lib/platform-templates";
import { type PlatformCtx } from "@/lib/platform-templates/_shared";
import {
  resolveUserId, chargeForGeneration, GuardInsufficient, insufficientCreditsSSE, type ChargeHandle,
} from "@/lib/credit-guard";
import { IMAGE_COST } from "@/lib/credit-costs";
import { getModelCost } from "@/lib/model-configs";
import { safeClientMessage } from "@/lib/client-error";
import { proxify, resolveInput, resolveInputs } from "@/lib/media-proxy";
import { withDbRetry } from "@/lib/pg";
import { normalizeOutputLang, promptLangLabel } from "@/lib/lang";

// ── 通用「平台主图套图」生成路由 ────────────────────────────────────────────────
// body.platform(淘宝/京东/拼多多/小红书/抖音/1688) → 取该平台配置(规则见
// src/lib/platform-templates/configs.ts)→ web-grounding 拿真实外观 → 第1张为锚 →
// 其余图生图锚定它(产品一致)→ 逐张流式(detail-page SSE 协议,UI 复用)。
export const maxDuration = 300;
const SSE_HEADERS = { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" };

// 用户上传多张参考图时,先按角色挑最贴切的那张(分类见 image-grounding),这段提示再叮嘱模型:
// 只还原产品本体真实外观,忽略参考图里烧死的文字/角标/水印(上传素材常带详情页文字)。
const REF_HINT =
  "Reproduce ONLY the real product's true appearance (shape / color / texture) from the reference image; ignore any text, badges, watermarks, or graphics baked into it. ";

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return new Response(`data: ${JSON.stringify({ event: "error", message: "bad json" })}\n\n`, { status: 400, headers: SSE_HEADERS }); }

  const platform = String(body.platform ?? "").trim();
  const productName = String(body.productName ?? body.userInput ?? "").trim();
  const imageUrl = typeof body.imageUrl === "string" && body.imageUrl ? resolveInput(body.imageUrl) : undefined;
  // 用户上传的全部参考图(多图优先,回退到单张 imageUrl)。多图时每个角色都吃全部,模型灵活取角度。
  const imageUrls: string[] = Array.isArray(body.imageUrls)
    ? resolveInputs((body.imageUrls as unknown[]).filter((u): u is string => typeof u === "string" && !!u))
    : [];
  const userRefs: string[] = imageUrls.length ? imageUrls : imageUrl ? [imageUrl] : [];
  const q = body.imageQuality;
  const imageQuality: "low" | "medium" | "high" = q === "high" ? "high" : q === "low" ? "low" : "medium";
  const category = typeof body.category === "string" ? body.category : undefined;
  const evidence = body.evidence as Evidence | undefined;
  const hook = typeof body.hook === "string" ? body.hook : undefined;
  const isFood = resolveIsFood(productName, category, body.isFood as boolean | undefined);
  const textLang = normalizeOutputLang(typeof body.outputLanguage === "string" ? body.outputLanguage : undefined);
  const textLangLabel = textLang ? promptLangLabel(textLang) : "English";

  const cfg = getPlatformConfig(platform);
  if (!cfg) return new Response(`data: ${JSON.stringify({ event: "error", message: `不支持的平台: ${platform || "(空)"}` })}\n\n`, { status: 400, headers: SSE_HEADERS });
  if (!productName) return new Response(`data: ${JSON.stringify({ event: "error", message: "productName is required" })}\n\n`, { status: 400, headers: SSE_HEADERS });

  const encoder = new TextEncoder();
  const roles = cfg.mainRoles;
  const total = roles.length;

  const userId = resolveUserId(req);
  let charge: ChargeHandle;
  try {
    const perImage = await withDbRetry(() => getModelCost("image-generate", IMAGE_COST));
    charge = await withDbRetry(() => chargeForGeneration(userId, perImage * total, "image-generate"));
  } catch (e) {
    if (e instanceof GuardInsufficient) return insufficientCreditsSSE(e.balance, e.needed, SSE_HEADERS);
    throw e;
  }

  const stream = new ReadableStream({
    async start(controller) {
      const send = (d: object) => { try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(d)}\n\n`)); } catch { /* closed */ } };
      // SSE 心跳:首图/套图生成可达数十秒,这期间没有任何数据流过,ESA / nginx 等中间层会
      // 因「回源空闲超时」掐断连接 → 前端报 "TypeError: network error"。首次外部图像 API 是
      // 冷连接、更慢,最易触发;二次预热变快侥幸躲过 → 表现为「第一次失败、第二次成功」。
      // 每 10s 发一个 SSE 注释行(':' 开头,前端 EventSource/reader 自动忽略)保活,杜绝断连。
      const heartbeat = setInterval(() => {
        try { controller.enqueue(encoder.encode(`: hb\n\n`)); } catch { /* closed */ }
      }, 10000);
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
        // 多张上传参考图 → GPT 智能提取:真实外观(grounding)+ 客观卖点 + 每张分类;再按角色配最贴切
        // 的那张(同类轮换)。单图编辑可靠;直接全部喂会被"更完整/更强势"的那张盖过(实测)。失败 fail-soft。
        let refKinds: RefKind[] = [];
        let refAssign: string[] = [];
        let sellingHint = "";
        if (userRefs.length > 1) {
          send({ event: "analyzing-refs", count: userRefs.length });
          const a = await analyzeReferenceImages(userRefs);
          refKinds = a.kinds;
          if (a.appearance) appearance = a.appearance; // 上传图提取的真实外观,作为 grounding 锚定
          if (a.selling.length) sellingHint = ` 本品客观卖点参考(只用真实事实,不编造数字/功效):${a.selling.join("、")}。`;
          refAssign = assignRefsForRoles(roles.map((r) => r.key), userRefs, refKinds);
          send({ event: "refs-analyzed", kinds: refKinds });
        }
        const ctx: PlatformCtx = { productName, appearance, isFood, hook, textLangLabel };

        const renderRole = async (idx: number, anchorUrl: string | null): Promise<string | undefined> => {
          const role = roles[idx];
          // 卖点/对比/细节角色注入提取到的客观卖点(平台配置是通用模板,本品卖点由此补足)。
          const wantsSelling = /selling|benefit|compare|detail|卖点|对比|细节/.test(role.key);
          const guard = applyCompliance(role.buildPrompt(ctx) + (wantsSelling ? sellingHint : ""), { isFood, evidence });
          if (guard.issues.length) collect(guard.issues);
          if (!guard.ok) throw new Error(guard.errorMessage ?? "内容存在合规风险,已停止。");
          const safe = guard.text;
          // 用户上传了多张参考图 → 用为本角色分配好的那张(同类轮换),单图编辑。
          if (userRefs.length > 1) {
            const best = refAssign[idx] || userRefs[0];
            return (await editImageOnce({ prompt: REF_HINT + safe, imageUrl: best, size: cfg.mainSize, quality: imageQuality, outputFormat: "jpeg" })) ?? undefined;
          }
          const ref = anchorUrl ?? userRefs[0] ?? null;
          if (ref) return (await editImageOnce({ prompt: safe, imageUrl: ref, size: cfg.mainSize, quality: imageQuality, outputFormat: "jpeg" })) ?? undefined;
          if (groundRefBytes) return (await editImagesFromBytes({ prompt: safe, imageBytes: groundRefBytes, mimeType: groundRefMime, size: cfg.mainSize, quality: imageQuality, n: 1, outputFormat: "jpeg" }))[0];
          return (await generateImages({ prompt: safe, size: cfg.mainSize, quality: imageQuality, n: 1, outputFormat: "jpeg" }))[0];
        };

        // 第1张为锚(京东=纯白底,其它=搜索首图),其余图生图锚定它。
        let anchorImg: string | undefined;
        try { anchorImg = await renderRole(0, null); } catch (err) { throw new Error(`首图生成失败:${String(err)}`); }
        if (!anchorImg) throw new Error("首图生成失败,无法作为后续套图基准。");
        send({ event: "section", index: 0, title: roles[0].title, url: proxify(anchorImg) });
        successCount++;

        await Promise.all(roles.slice(1).map(async (role) => {
          try {
            const url = await renderRole(role.index, anchorImg!);
            if (!url) { failedSections.push({ index: role.index, title: role.title, reason: "模型未返回图片" }); return; }
            send({ event: "section", index: role.index, title: role.title, url: proxify(url) });
            successCount++;
          } catch (err) {
            console.warn("[platform-main] role %d (%s) failed: %s", role.index, role.title, String(err));
            failedSections.push({ index: role.index, title: role.title, reason: safeClientMessage(err) });
          }
        }));

        if (successCount === 0) throw new Error("主图全部生成失败,请稍后重试。");
        send({ event: "done", totalSections: total, successSections: successCount, droppedSections: [], failedSections: failedSections.sort((a, b) => a.index - b.index), complianceIssues: [...issuesByKey.values()] });
      } catch (err) {
        await charge.refund();
        send({ event: "error", message: safeClientMessage(err) });
      } finally {
        clearInterval(heartbeat);
        // 客户端中途断开 → 流已被 cancel,close() 会抛 TypeError;吞掉,绝不让它崩进程。
        try { controller.close(); } catch { /* stream already closed (client disconnected) */ }
      }
    },
  });
  return new Response(stream, { headers: SSE_HEADERS });
}
