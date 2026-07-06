import { NextRequest } from "next/server";
import sharp from "sharp";
import { fal } from "@fal-ai/client";
import { applyCompliance, resolveIsFood, type Evidence, type ComplianceIssue } from "@/lib/compliance-guard";
import { generateImages, editImageOnce, editImagesFromBytes } from "@/lib/openai-image";
import { groundProductFromWeb, shouldGroundFromWeb, analyzeReferenceImages, assignRefsForRoles, type RefKind } from "@/lib/image-grounding";
import { getPlatformConfig } from "@/lib/platform-templates";
import { type PlatformCtx } from "@/lib/platform-templates/_shared";
import {
  resolveUserId, chargeForGeneration, GuardInsufficient, insufficientCreditsSSE, type ChargeHandle,
} from "@/lib/credit-guard";
import { DETAIL_PAGE_PER_SECTION } from "@/lib/credit-costs";
import { getModelCost } from "@/lib/model-configs";
import { safeClientMessage } from "@/lib/client-error";
import { proxify, resolveInput, resolveInputs } from "@/lib/media-proxy";
import { normalizeOutputLang, promptLangLabel } from "@/lib/lang";

// ── 通用「平台详情页」生成路由 ──────────────────────────────────────────────────
// body.platform → 取配置。IMAGE 模块:web-grounding → 首屏KV为锚 → 其余图生图锚定;
// TEXT 模块(参数/FAQ/售后):各平台配色 SVG → sharp PNG → fal.storage(像素级清晰)。
// ⚠️ SVG 中文需运行环境装 CJK 字体(生产 Linux:apt install fonts-noto-cjk)。
export const maxDuration = 300;
fal.config({ credentials: process.env.FAL_KEY });
const SSE_HEADERS = { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" };

// 用户上传多张参考图时,按模块挑最贴切的那张(分类见 image-grounding),这段提示再叮嘱:
// 只还原产品本体真实外观,忽略参考图里烧死的文字/角标/水印。
const REF_HINT =
  "Reproduce ONLY the real product's true appearance (shape / color / texture) from the reference image; ignore any text, badges, watermarks, or graphics baked into it. ";

async function renderTextModuleToUrl(svg: string): Promise<string> {
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return fal.storage.upload(new Blob([new Uint8Array(png)], { type: "image/png" }));
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return new Response(`data: ${JSON.stringify({ event: "error", message: "bad json" })}\n\n`, { status: 400, headers: SSE_HEADERS }); }

  const platform = String(body.platform ?? "").trim();
  const productName = String(body.productName ?? body.productDesc ?? body.userInput ?? "").trim();
  const imageUrl = typeof body.imageUrl === "string" && body.imageUrl ? resolveInput(body.imageUrl) : undefined;
  // 用户上传的全部参考图(多图优先,回退到单张)。多图时每个图片模块都吃全部,模型灵活取角度。
  const imageUrls: string[] = Array.isArray(body.imageUrls)
    ? resolveInputs((body.imageUrls as unknown[]).filter((u): u is string => typeof u === "string" && !!u))
    : [];
  const userRefs: string[] = imageUrls.length ? imageUrls : imageUrl ? [imageUrl] : [];
  const q = body.imageQuality;
  const imageQuality: "low" | "medium" | "high" = q === "high" ? "high" : q === "low" ? "low" : "medium";
  const category = typeof body.category === "string" ? body.category : undefined;
  const evidence = body.evidence as Evidence | undefined;
  const isFood = resolveIsFood(productName, category, body.isFood as boolean | undefined);
  const textLang = normalizeOutputLang(typeof body.outputLanguage === "string" ? body.outputLanguage : undefined);
  const textLangLabel = textLang ? promptLangLabel(textLang) : "English";
  const specs = Array.isArray(body.specs) ? (body.specs as PlatformCtx["specs"]) : undefined;
  const faqs = Array.isArray(body.faqs) ? (body.faqs as PlatformCtx["faqs"]) : undefined;

  const cfg = getPlatformConfig(platform);
  if (!cfg) return new Response(`data: ${JSON.stringify({ event: "error", message: `不支持的平台: ${platform || "(空)"}` })}\n\n`, { status: 400, headers: SSE_HEADERS });
  if (!productName) return new Response(`data: ${JSON.stringify({ event: "error", message: "productName is required" })}\n\n`, { status: 400, headers: SSE_HEADERS });

  const encoder = new TextEncoder();
  const modules = cfg.detailModules;
  const total = modules.length;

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
      const send = (d: object) => { try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(d)}\n\n`)); } catch { /* closed */ } };
      // 详情图同样可能静默几十秒以上；没有流量时本地 dev / 代理层会把 SSE 断开，
      // 前端就会看到 "TypeError: Load failed"。定时发注释心跳保活。
      const heartbeat = setInterval(() => {
        try { controller.enqueue(encoder.encode(`: hb\n\n`)); } catch { /* closed */ }
      }, 10000);
      let successCount = 0;
      const failedSections: { index: number; title: string; reason: string }[] = [];
      const issuesByKey = new Map<string, ComplianceIssue>();
      const collect = (issues: ComplianceIssue[]) => { for (const it of issues) issuesByKey.set(`${it.type}|${it.match}`, it); };

      try {
        console.log("[platform-detail] START platform=%s product=%s hasPhoto=%s", cfg.id, productName, !!imageUrl);
        send({ event: "planning", totalSections: total });
        send({ event: "plan", totalSections: total, brandColor: cfg.palette.main });

        let appearance = "";
        let groundRefBytes: Buffer | null = null;
        let groundRefMime = "image/jpeg";
        if (!imageUrl && shouldGroundFromWeb({ hasUserPhoto: false, productName, deliverable: "详情图" })) {
          send({ event: "grounding", status: "searching" });
          const g = await groundProductFromWeb(productName);
          if (g) {
            appearance = g.appearance;
            if (g.refImageBase64) { groundRefBytes = Buffer.from(g.refImageBase64, "base64"); groundRefMime = g.refImageMime ?? "image/jpeg"; }
            send({ event: "grounding", status: "done", confidence: g.confidence, hasRef: !!groundRefBytes });
          } else send({ event: "grounding", status: "skipped" });
        }
        // 多张上传参考图 → GPT 智能提取:真实外观(grounding)+ 客观卖点 + 每张分类;再按模块配最贴切
        // 的那张(同类轮换)。单图编辑可靠;直接全部喂会被强势图盖过(实测)。失败 fail-soft。
        let refKinds: RefKind[] = [];
        let refAssign: string[] = [];
        let sellingHint = "";
        if (userRefs.length > 1) {
          send({ event: "analyzing-refs", count: userRefs.length });
          const a = await analyzeReferenceImages(userRefs);
          refKinds = a.kinds;
          if (a.appearance) appearance = a.appearance; // 上传图提取的真实外观,作为 grounding 锚定
          if (a.selling.length) sellingHint = ` 本品客观卖点参考(只用真实事实,不编造数字/功效):${a.selling.join("、")}。`;
          refAssign = assignRefsForRoles(modules.map((m) => m.key), userRefs, refKinds);
          send({ event: "refs-analyzed", kinds: refKinds });
        }
        const ctx: PlatformCtx = { productName, appearance, isFood, specs, faqs, textLangLabel };

        const renderModule = async (idx: number, anchorUrl: string | null): Promise<string | undefined> => {
          const m = modules[idx];
          if (m.kind === "text" && m.buildSvg) return renderTextModuleToUrl(m.buildSvg(ctx, cfg.palette));
          if (!m.buildPrompt) return undefined;
          const wantsSelling = /selling|benefit|compare|detail|kv|卖点|对比|细节/.test(m.key);
          const guard = applyCompliance(m.buildPrompt(ctx) + (wantsSelling ? sellingHint : ""), { isFood, evidence });
          if (guard.issues.length) collect(guard.issues);
          if (!guard.ok) throw new Error(guard.errorMessage ?? "内容存在合规风险,已停止。");
          const safe = guard.text;
          // 用户上传了多张参考图 → 用为本模块分配好的那张(同类轮换),单图编辑。
          if (userRefs.length > 1) {
            const best = refAssign[idx] || userRefs[0];
            return (await editImageOnce({ prompt: REF_HINT + safe, imageUrl: best, size: cfg.detailSize, quality: imageQuality, outputFormat: "jpeg" })) ?? undefined;
          }
          const ref = anchorUrl ?? userRefs[0] ?? null;
          if (ref) return (await editImageOnce({ prompt: safe, imageUrl: ref, size: cfg.detailSize, quality: imageQuality, outputFormat: "jpeg" })) ?? undefined;
          if (groundRefBytes) return (await editImagesFromBytes({ prompt: safe, imageBytes: groundRefBytes, mimeType: groundRefMime, size: cfg.detailSize, quality: imageQuality, n: 1, outputFormat: "jpeg" }))[0];
          return (await generateImages({ prompt: safe, size: cfg.detailSize, quality: imageQuality, n: 1, outputFormat: "jpeg" }))[0];
        };

        // 模块① KV 先出(带版面)做锚,其余 IMAGE 模块锚定它;TEXT 模块独立渲染 SVG。
        let kvUrl: string | undefined;
        try { kvUrl = await renderModule(0, null); } catch (err) { throw new Error(`详情页首屏KV生成失败:${String(err)}`); }
        if (!kvUrl) throw new Error("详情页首屏KV生成失败,无法作为后续锚定基准。");
        send({ event: "section", index: 0, title: modules[0].title, url: proxify(kvUrl) });
        successCount++;

        await Promise.all(modules.slice(1).map(async (m) => {
          try {
            const url = await renderModule(m.index, m.kind === "image" ? kvUrl! : null);
            if (!url) { failedSections.push({ index: m.index, title: m.title, reason: "未返回图片" }); return; }
            send({ event: "section", index: m.index, title: m.title, url: proxify(url) });
            successCount++;
          } catch (err) {
            console.warn("[platform-detail] module %d (%s) failed: %s", m.index, m.title, String(err));
            failedSections.push({ index: m.index, title: m.title, reason: safeClientMessage(err) });
          }
        }));

        if (successCount === 0) throw new Error("详情页全部模块生成失败,请稍后重试。");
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
