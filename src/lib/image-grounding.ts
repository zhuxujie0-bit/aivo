// ── Web-search visual grounding (anti-hallucination) ──────────────────────────
//
// THE PROBLEM: for a text-to-image product 主图/hero with NO user-uploaded photo,
// the image model renders the category's ICONIC stand-in, not the real product —
// e.g. "加拿大海参" → the spiky Japanese 刺参. Worse, even the LLM's *knowledge* of
// the appearance is often wrong (it confidently mis-describes 加拿大海参), so a
// text-only "grounding" description is not enough.
//
// THE FIX (validated end-to-end): before generating, look the product up by IMAGE
// SEARCH, then use a VISION model to (a) THROW OUT deceptive results — AI-rendered
// marketing images, the wrong species, over-stylized renders — and (b) from the
// genuinely authentic photos, extract a precise appearance description AND pick the
// single best real reference photo. Generation then runs IMAGE-TO-IMAGE off that
// real photo + the grounded description (pixels lock the silhouette; text locks the
// staging) → the right product, not a hallucination.
//
// Sources: 百度图片 (works key-free, strong CN-product coverage). Bing can be added
// later behind an Azure key. The vision trust-filter — not the source count — is the
// real defense against deceptive images, so a single good source + the filter is
// already robust.
//
// Cost/latency: search + download + one vision call (~15-25s, ~$0.02). RESULTS ARE
// CACHED per normalized product name (disk + memory) so repeats / restyle / variant
// generations are instant and free. Caller decides WHEN to run this (shouldGroundFromWeb).

import OpenAI from "openai";
import fs from "fs";
import path from "path";

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

// Vision goes DIRECT to OpenAI (api.openai.com) by default — NOT the text proxy,
// which may be text-only. Override via OPENAI_VISION_* only if your vision endpoint
// is a proxy. Model defaults to the text model (gpt-5.4 is multimodal) then gpt-4o.
const VISION_MODEL =
  process.env.OPENAI_VISION_MODEL || process.env.OPENAI_TEXT_MODEL || "gpt-4o";
let _vision: OpenAI | null = null;
const visionClient = () =>
  (_vision ??= new OpenAI({
    apiKey: process.env.OPENAI_IMAGE_API_KEY || process.env.OPENAI_API_KEY,
    baseURL: process.env.OPENAI_VISION_BASE_URL || "https://api.openai.com/v1",
  }));

export interface GroundingResult {
  productName: string;
  /** Image-grounded appearance description (in the product's language), for the prompt. */
  appearance: string;
  /** Best authentic reference photo as base64 (for image-to-image). Null if none survived the filter. */
  refImageBase64: string | null;
  refImageMime: string | null;
  /** URLs the vision model judged authentic (debug/audit). */
  trustedUrls: string[];
  confidence: "high" | "medium" | "low";
  source: "baidu";
  cachedAt: number;
}

// ── Cache (disk + memory), keyed by normalized product name ───────────────────
const memCache = new Map<string, GroundingResult>();
const CACHE_FILE = path.join(process.cwd(), "src/lib/image-grounding-cache.json");
const CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30d — product looks don't change

function normName(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 80);
}
function loadDiskCache(): Record<string, GroundingResult> {
  try {
    return JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"));
  } catch {
    return {};
  }
}
function saveToCache(key: string, val: GroundingResult) {
  memCache.set(key, val);
  try {
    const all = loadDiskCache();
    all[key] = val;
    fs.writeFileSync(CACHE_FILE, JSON.stringify(all), "utf8");
  } catch (e) {
    console.warn("[grounding] cache write failed:", (e as Error).message);
  }
}
function getCached(key: string): GroundingResult | null {
  const m = memCache.get(key);
  if (m && Date.now() - m.cachedAt < CACHE_TTL_MS) return m;
  const disk = loadDiskCache()[key];
  if (disk && Date.now() - disk.cachedAt < CACHE_TTL_MS) {
    memCache.set(key, disk);
    return disk;
  }
  return null;
}

// ── Trigger: WHEN to spend a web lookup ───────────────────────────────────────
// Skip if the user uploaded a photo (that already grounds the product) or the
// deliverable isn't product-identity-critical. Otherwise trigger when the product
// name denotes a SPECIFIC real-world item likely to be mis-rendered — detected by
// origin/variety/species/grade qualifiers (加拿大/北极/阿拉斯加/进口/野生/specific
// names). The expand-prompt LLM can also pass an explicit `needsVisualGrounding`
// flag (preferred when available); this heuristic is the key-free fallback. When in
// doubt we lean toward triggering — a wrong product is far worse than ~15s latency.
const ORIGIN_VARIETY_HINTS =
  /(加拿大|北极|阿拉斯加|进口|野生|深海|纯种|原产|北纬|帝王|波士顿|挪威|智利|新西兰|西班牙|伊比利亚|和牛|藏|montenegro|canadian|arctic|alaska|wild|imported)/i;
const IDENTITY_DELIVERABLES = new Set(["主图", "详情图", "海报", "Banner"]);

export function shouldGroundFromWeb(opts: {
  hasUserPhoto: boolean;
  productName: string;
  deliverable?: string;
  needsVisualGrounding?: boolean; // explicit signal from the expand-prompt LLM
}): boolean {
  if (opts.hasUserPhoto) return false; // a real photo already grounds the product
  const name = (opts.productName || "").trim();
  if (name.length < 2) return false;
  if (opts.deliverable && !IDENTITY_DELIVERABLES.has(opts.deliverable)) return false;
  if (opts.needsVisualGrounding) return true;
  return ORIGIN_VARIETY_HINTS.test(name);
}

// ── 1) Baidu image search (key-free; robust regex extract over Baidu's dirty JSON) ─
async function searchBaiduImages(query: string, n: number): Promise<string[]> {
  const q = encodeURIComponent(query);
  const url =
    `https://image.baidu.com/search/acjson?tn=resultjson_com&ipn=rj&ct=201326592` +
    `&fp=result&queryWord=${q}&word=${q}&pn=0&rn=${Math.min(n * 4, 60)}`;
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Referer: "https://image.baidu.com/", "Accept-Language": "zh-CN,zh;q=0.9" },
    signal: AbortSignal.timeout(15000),
  });
  const raw = await res.text();
  const urls = [...raw.matchAll(/"thumbURL":"(https?:\/\/[^"]+)"/g)].map((m) => m[1]);
  // de-dup, keep order
  return [...new Set(urls)].slice(0, n * 3);
}

// ── 2) Download candidate bytes (skip tiny/broken) ────────────────────────────
async function fetchImage(url: string): Promise<{ b64: string; mime: string } | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Referer: "https://image.baidu.com/" },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 2500) return null; // placeholder / broken
    const mime = res.headers.get("content-type") || "image/jpeg";
    if (!/^image\//.test(mime)) return null;
    return { b64: buf.toString("base64"), mime };
  } catch {
    return null;
  }
}

// ── 3) Vision: filter deceptive + extract appearance + pick best real reference ─
interface VisionVerdict {
  authentic_indices: number[];
  deceptive_indices: number[];
  best_ref_index: number | null;
  appearance_zh: string;
  confidence?: string;
}
function parseVision(text: string): VisionVerdict | null {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    return JSON.parse(m[0]) as VisionVerdict;
  } catch {
    return null;
  }
}

// ── 多参考图智能分析 + 角色配图(图生图:GPT 提取全部图内容 + 不同角色用不同参考图)────────
export type RefKind = "whole" | "cut" | "lifestyle" | "detail" | "packaging" | "cooked" | "other";
const REF_KINDS: RefKind[] = ["whole", "cut", "lifestyle", "detail", "packaging", "cooked", "other"];

export interface RefAnalysis {
  /** 每张图的类别,与输入等长。 */
  kinds: RefKind[];
  /** 综合所有图提炼的产品真实外观(中文),喂进 grounding;空=未提取。 */
  appearance: string;
  /** 客观结构/工艺类卖点(不含营养功效与数字);供卖点/细节角色注入。 */
  selling: string[];
}

/**
 * 「智能提取」用户上传的全部参考图(一次 vision 调用):① 每张分类(按角色配图);
 * ② 综合产品真实外观(grounding);③ 客观卖点。任何失败 fail-soft → 空分析(调用方回退)。
 */
export async function analyzeReferenceImages(imageUrls: string[]): Promise<RefAnalysis> {
  const urls = imageUrls.filter((u) => typeof u === "string" && !!u).slice(0, 9);
  if (urls.length === 0) return { kinds: [], appearance: "", selling: [] };
  try {
    const imgs = await Promise.all(urls.map((u) => fetchImage(u)));
    const content: OpenAI.Chat.ChatCompletionContentPart[] = [
      {
        type: "text",
        text:
          "下面按顺序给到同一产品的多张参考图。请综合所有图:\n" +
          "1) 提炼该产品【真实外观】一段(形状/颜色/表面质感/切面内部/使用或泡发后样子),用于AI出图锚定,中文;\n" +
          "2) 提炼【客观卖点】(只要结构/工艺/形态类事实;不要营养健康功效与具体数字,如蛋白含量/氨基酸/胆固醇/无污染);\n" +
          "3) 给每张图分类(按顺序、数量一致):whole=完整产品整体;cut=切开/剖面露内部;" +
          "lifestyle=场景摆拍(道具/木盘/手持);cooked=烹饪/泡发/即食/摆盘食用态;detail=极致材质纹理特写;" +
          "packaging=包装/礼盒/配件;other。\n" +
          `共 ${urls.length} 张。只输出 JSON:` +
          '{"appearance":"...","selling":["..."],"kinds":["whole","cut",...]}',
      },
      ...imgs.map((d, i): OpenAI.Chat.ChatCompletionContentPart =>
        d
          ? { type: "image_url", image_url: { url: `data:${d.mime};base64,${d.b64}` } }
          : { type: "text", text: `(第${i + 1}张无法下载,记为 other)` },
      ),
    ];
    const resp = await visionClient().chat.completions.create({
      model: VISION_MODEL,
      messages: [{ role: "user", content }],
      max_completion_tokens: 700,
    });
    const text = resp.choices[0]?.message?.content ?? "";
    const m = text.match(/\{[\s\S]*\}/);
    const obj = m ? (JSON.parse(m[0]) as { kinds?: unknown; appearance?: unknown; selling?: unknown }) : null;
    if (obj) {
      const kindsArr = Array.isArray(obj.kinds) ? obj.kinds : null;
      const kinds = kindsArr
        ? urls.map((_, i) => (REF_KINDS.includes(kindsArr[i] as RefKind) ? (kindsArr[i] as RefKind) : "other"))
        : urls.map(() => "other" as RefKind);
      const appearance = typeof obj.appearance === "string" ? obj.appearance.trim() : "";
      const selling = Array.isArray(obj.selling) ? obj.selling.filter((s): s is string => typeof s === "string").slice(0, 8) : [];
      return { kinds, appearance, selling };
    }
  } catch (e) {
    console.warn("[analyzeRefs] failed, fallback empty:", String(e));
  }
  return { kinds: urls.map(() => "other"), appearance: "", selling: [] };
}

/** 兼容旧调用:仅要分类。 */
export async function classifyReferenceImages(imageUrls: string[]): Promise<RefKind[]> {
  return (await analyzeReferenceImages(imageUrls)).kinds;
}

// 角色 key/标题 → 偏好的参考图类别(按优先级)。匹配不到回退首图。
function preferredKinds(roleKey: string): RefKind[] {
  const k = roleKey.toLowerCase();
  if (/scene|lifestyle|usage|ugc|gift|cover|种草|场景|生活|使用|送礼/.test(k)) return ["cooked", "lifestyle", "whole", "other"];
  if (/detail|material|texture|细节|材质|质感|纹理|做工/.test(k)) return ["detail", "cut", "whole", "other"];
  if (/selling|benefit|compare|pain|effect|proof|test|卖点|对比|痛点|举证|功能/.test(k)) return ["cut", "detail", "whole", "other"];
  if (/pack|set|sku|配件|包装|套装|清单|规格/.test(k)) return ["packaging", "whole", "other"];
  // white / hero / search / size / structure / angle / trust / factory / service / kv …
  return ["whole", "lifestyle", "other"];
}

/** 按角色从已分类的参考图里挑最贴切的一张 URL;挑不到回退第一张。 */
export function pickRefForRole(roleKey: string, urls: string[], kinds: RefKind[]): string {
  if (urls.length <= 1) return urls[0] ?? "";
  for (const want of preferredKinds(roleKey)) {
    const idx = kinds.findIndex((kk) => kk === want);
    if (idx >= 0 && urls[idx]) return urls[idx];
  }
  return urls[0];
}

/**
 * 给一组角色按顺序分配参考图:每个角色取其偏好类别里的图,且【同类轮换】——多个角色想要同一类别时,
 * 依次用该类别的不同图(卖点用切面A、细节用切面B),增加套图内部多样性。返回与 roleKeys 等长的 URL 数组。
 */
export function assignRefsForRoles(roleKeys: string[], urls: string[], kinds: RefKind[]): string[] {
  if (urls.length <= 1) return roleKeys.map(() => urls[0] ?? "");
  const usedByKind: Record<string, number> = {};
  return roleKeys.map((key) => {
    for (const want of preferredKinds(key)) {
      const idxs = kinds.map((kk, i) => (kk === want && urls[i] ? i : -1)).filter((i) => i >= 0);
      if (idxs.length) {
        const n = usedByKind[want] ?? 0;
        usedByKind[want] = n + 1;
        return urls[idxs[n % idxs.length]];
      }
    }
    return urls[0];
  });
}

/**
 * Look a product up by image search and return image-grounded truth: a precise
 * appearance description + the single best authentic reference photo (base64) for
 * image-to-image. Cached per product name. Returns null if nothing usable was
 * found (caller falls back to prompt-only generation — never blocks the user).
 */
export async function groundProductFromWeb(
  productName: string,
  opts: { force?: boolean; lang?: string } = {},
): Promise<GroundingResult | null> {
  const key = normName(productName);
  if (!opts.force) {
    const hit = getCached(key);
    if (hit) {
      console.log("[grounding] cache hit:", key);
      return hit;
    }
  }

  try {
    const candidates = await searchBaiduImages(`${productName} 原只 实物`, 8);
    if (!candidates.length) {
      console.warn("[grounding] no search results for", productName);
      return null;
    }
    // download up to 6 valid images, preserving index→url mapping
    const downloaded: { url: string; b64: string; mime: string }[] = [];
    for (const url of candidates) {
      if (downloaded.length >= 6) break;
      const img = await fetchImage(url);
      if (img) downloaded.push({ url, ...img });
    }
    if (!downloaded.length) {
      console.warn("[grounding] all downloads failed for", productName);
      return null;
    }

    const lang = opts.lang || "中文简体";
    const instruction =
      `这些是图片搜索『${productName}』返回的候选图（按出现顺序 index 0..${downloaded.length - 1}）。` +
      `其中可能混有欺骗性图：AI 生成的营销图、错误物种/品类、过度修饰失真的渲染图、与该产品无关的图——这些都不能作为参考。` +
      `请你：1) 逐张判断是否为真实可信的实拍/正品图；2) 剔除欺骗性图；3) 基于可信图，提炼该产品真实外观的精确描述（整体剪影/形状、尺寸比例、颜色、表面质感、独特特征如切面），用于电商出图锚定，语言用${lang}；4) 选出最清晰、最能代表真实外观的一张作为参考图（best_ref_index）。` +
      `只输出 JSON：{"authentic_indices":[...],"deceptive_indices":[...],"best_ref_index":<int或null>,"appearance_zh":"<精确真实外观一段>","confidence":"high|medium|low"}`;

    const content: OpenAI.Chat.ChatCompletionContentPart[] = [
      { type: "text", text: instruction },
      ...downloaded.map(
        (d): OpenAI.Chat.ChatCompletionContentPart => ({
          type: "image_url",
          image_url: { url: `data:${d.mime};base64,${d.b64}` },
        }),
      ),
    ];

    const resp = await visionClient().chat.completions.create({
      model: VISION_MODEL,
      messages: [{ role: "user", content }],
      max_completion_tokens: 800,
    });
    const verdict = parseVision(resp.choices[0]?.message?.content ?? "");
    if (!verdict || !verdict.appearance_zh) {
      console.warn("[grounding] vision returned no usable verdict for", productName);
      return null;
    }

    const authentic = new Set(verdict.authentic_indices ?? []);
    let bestIdx = verdict.best_ref_index;
    if (bestIdx == null || !authentic.has(bestIdx)) {
      bestIdx = verdict.authentic_indices?.[0] ?? null;
    }
    const best = bestIdx != null ? downloaded[bestIdx] : null;

    const result: GroundingResult = {
      productName,
      appearance: verdict.appearance_zh.trim(),
      refImageBase64: best?.b64 ?? null,
      refImageMime: best?.mime ?? null,
      trustedUrls: [...authentic].map((i) => downloaded[i]?.url).filter(Boolean),
      confidence: (["high", "medium", "low"].includes(verdict.confidence ?? "")
        ? verdict.confidence
        : "medium") as GroundingResult["confidence"],
      source: "baidu",
      cachedAt: Date.now(),
    };
    saveToCache(key, result);
    console.log(
      "[grounding] grounded %s: authentic=%d, ref=%s, conf=%s",
      productName,
      authentic.size,
      best ? "yes" : "none",
      result.confidence,
    );
    return result;
  } catch (e) {
    console.error("[grounding] failed for", productName, "-", (e as Error).message);
    return null; // never block generation
  }
}
