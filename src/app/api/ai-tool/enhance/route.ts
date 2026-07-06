import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import { runAiToolCharge } from "@/lib/credit-guard";
import { safeErrorResponse } from "@/lib/client-error";
import { proxify, resolveInput } from "@/lib/media-proxy";

fal.config({ credentials: process.env.FAL_KEY });
export const maxDuration = 180;

export async function POST(req: NextRequest) {
  try {
    return await runAiToolCharge(req, "enhance", async () => {
      const { imageUrl: rawImageUrl } = await req.json();
      // Unseal a proxied /api/m/… url back to the REAL provider url before the provider call.
      const imageUrl = resolveInput(rawImageUrl);
      if (!imageUrl) return NextResponse.json({ error: "imageUrl is required" }, { status: 400 });

      const pickUrl = (data: unknown): string | null => {
        const payload = data as {
          image?: { url?: string };
          images?: Array<{ url?: string }>;
          output?: { url?: string };
        };
        return payload?.image?.url ?? payload?.images?.[0]?.url ?? payload?.output?.url ?? null;
      };

      let workingUrl = imageUrl;

      // Step 1: visibly recover blur/softness. If the model refuses or has a
      // transient issue, we gracefully fall back to the original image instead
      // of hard-failing the whole tool.
      try {
        const deblur = await fal.subscribe("fal-ai/nafnet/deblur", {
          input: { image_url: imageUrl },
        });
        workingUrl = pickUrl(deblur.data) ?? imageUrl;
      } catch (error) {
        console.warn("[ai-tool/enhance] deblur skipped:", error);
      }

      let url: string | null = null;

      // Step 2: make the enhancement visually obvious. AuraSR is fal's 4x
      // specialist upscaler, so it gives a clearer perceived lift than a mild
      // sharpen-only pass. Keep clarity-upscaler as a graceful fallback.
      try {
        const upscale = await fal.subscribe("fal-ai/aura-sr", {
          input: {
            image_url: workingUrl,
            upscale_factor: 4,
            overlapping_tiles: true,
          },
        });
        url = pickUrl(upscale.data);
      } catch (error) {
        console.warn("[ai-tool/enhance] aura-sr fallback to clarity:", error);
      }

      if (!url) {
        const result = await fal.subscribe("fal-ai/clarity-upscaler", {
          input: {
            image_url: workingUrl,
            creativity: 0.18,
            resemblance: 1,
            num_inference_steps: 22,
          },
        });
        url = pickUrl(result.data);
      }

      if (!url) throw new Error("No result from enhance pipeline");
      return NextResponse.json({ url: proxify(url) });
    });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
