import { NextRequest } from "next/server";
import { fal } from "@fal-ai/client";
import {
  resolveUserId,
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsSSE,
  type ChargeHandle,
} from "@/lib/credit-guard";
import { IMAGE_COST } from "@/lib/credit-costs";
import { getModelCost } from "@/lib/model-configs";

export const maxDuration = 300;

fal.config({ credentials: process.env.FAL_KEY });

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
    imageUrl,
    ratio,
    numImages = 1,
    imageQuality = "medium",
  } = body as {
    prompt?: string;
    imageUrl?: string;
    ratio?: string;
    numImages?: number;
    imageQuality?: string;
  };

  const encoder = new TextEncoder();

  // 扣费（开流前）。每张图按 IMAGE_COST 计；余额不足直接返回 402 SSE 帧。
  // 生成失败（开流后抛错）→ 在 stream 的 catch 里退款。
  const count = Math.min(Math.max(1, Number(numImages) || 1), 4);
  const userId = resolveUserId(req);
  let charge: ChargeHandle;
  try {
    const unitCost = await getModelCost("image-generate", IMAGE_COST);
    charge = await chargeForGeneration(userId, unitCost * count, "image-generate");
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

      let timerId: ReturnType<typeof setInterval> | null = null;
      let elapsed = 0;

      try {
        if (!prompt?.trim()) throw new Error("Prompt is required");

        send({ event: "queue_status", data: { status: "running", position: 0 } });

        timerId = setInterval(() => {
          elapsed++;
          send({ event: "generating", elapsed });
        }, 1000);

        const image_size = ratioToSize(ratio ?? "1:1");
        const quality = imageQuality === "high" ? "high" : imageQuality === "low" ? "low" : "medium";

        let imageUrls: string[];

        if (imageUrl) {
          // Edit path — fal.ai GPT Image 2 edit API, run in parallel for each variant
          const results = await Promise.all(
            Array.from({ length: count }, () =>
              fal.subscribe("openai/gpt-image-2/edit", {
                input: {
                  prompt: prompt!,
                  image_urls: [imageUrl],
                  image_size,
                  quality,
                  num_images: 1,
                  output_format: "jpeg",
                },
              })
            )
          );
          imageUrls = results
            .flatMap((r) => ((r.data as { images?: Array<{ url: string }> })?.images ?? []).map((img) => img.url))
            .filter(Boolean);
        } else {
          // Text-to-image path — fal.ai GPT Image 2
          const result = await fal.subscribe("openai/gpt-image-2", {
            input: {
              prompt: prompt!,
              image_size,
              quality,
              num_images: count,
              output_format: "jpeg",
            },
          });
          imageUrls = ((result.data as { images?: Array<{ url: string }> })?.images ?? [])
            .map((img) => img.url)
            .filter(Boolean);
        }

        clearInterval(timerId);
        timerId = null;

        if (!imageUrls.length) throw new Error("No images returned");

        send({ event: "result", imageUrls, elapsed });
        send({ event: "queue_status", data: { status: "finished" } });
      } catch (err) {
        if (timerId) clearInterval(timerId);
        // 生成失败 → 退回已扣算力（幂等，安全）。
        await charge.refund();
        send({ event: "error", message: String(err) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}
