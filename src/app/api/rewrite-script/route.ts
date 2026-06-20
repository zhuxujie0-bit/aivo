import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { OPENAI_TEXT_MODEL } from "@/lib/openai-model";
import { buildScriptRewritePrompt } from "@/lib/prompt-framework";
import { CHARS_PER_SECOND } from "@/lib/video-script-pipeline";
import {
  resolveUserId,
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsResponse,
} from "@/lib/credit-guard";
import { REWRITE_SCRIPT_COST } from "@/lib/credit-costs";

export const maxDuration = 60;

let _openai: OpenAI | null = null;
const getOpenAI = () => (_openai ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY, baseURL: process.env.OPENAI_BASE_URL }));

// Stage 3: rewrite a reference 口播 script into an original spoken script for the
// user's own product. Reuses OPENAI_TEXT_MODEL + buildScriptRewritePrompt (a
// thin sibling to /api/expand-prompt). Output is plain spoken text → goes to TTS.
//
// Charge = REWRITE_SCRIPT_COST, refunded on failure.

interface RewriteBody {
  sourceScript?: string;
  product?: string; // user's product / selling points (recommended)
  platform?: string;
  targetSeconds?: number; // desired spoken duration; controls length budget
  tone?: "default" | "casual" | "shorter"; // 重新改写 / 更口语 / 更短 buttons
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as RewriteBody;
    const sourceScript = (body.sourceScript || "").trim();
    const product = (body.product || "").trim();

    if (!sourceScript) {
      return NextResponse.json({ error: "sourceScript is required" }, { status: 400 });
    }

    const userId = resolveUserId(req);
    let charge;
    try {
      charge = await chargeForGeneration(userId, REWRITE_SCRIPT_COST, "rewrite-script");
    } catch (e) {
      if (e instanceof GuardInsufficient) return insufficientCreditsResponse(e.balance, e.needed);
      throw e;
    }

    try {
      const systemPrompt = buildScriptRewritePrompt({
        platform: body.platform,
        targetSeconds: body.targetSeconds,
      });

      const toneHint =
        body.tone === "casual"
          ? "\n额外要求：更口语、更像朋友随口分享，去掉任何书面/广告腔。"
          : body.tone === "shorter"
            ? "\n额外要求：更短、更精炼，砍掉冗余，只留最有冲击力的句子。"
            : "";

      const userParts = [
        `参考口播脚本（原文，需去重改写、不要照抄）：\n${sourceScript}`,
        product ? `\n我的产品 / 卖点：${product}` : "\n（用户未填产品信息，请保持通用，可用占位如「这款产品」并提示用户补充卖点。）",
        toneHint,
      ];

      const response = await getOpenAI().chat.completions.create({
        model: OPENAI_TEXT_MODEL,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userParts.join("\n") },
        ],
        max_completion_tokens: 800,
      });

      const rewritten = response.choices[0]?.message?.content?.trim() ?? "";
      if (!rewritten) {
        await charge.refund();
        return NextResponse.json({ error: "LLM returned empty output" }, { status: 502 });
      }

      // Estimate spoken duration from char count (≈3.5 中文字/秒), for the UI label.
      const charCount = rewritten.replace(/\s/g, "").length;
      const estSeconds = Math.round(charCount / CHARS_PER_SECOND);

      return NextResponse.json({ rewritten, estSeconds, cost: REWRITE_SCRIPT_COST });
    } catch (err) {
      await charge.refund();
      throw err;
    }
  } catch (err) {
    console.error("[rewrite-script] error:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
