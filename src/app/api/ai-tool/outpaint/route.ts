import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import { runAiToolCharge } from "@/lib/credit-guard";
import { safeErrorResponse } from "@/lib/client-error";
import { proxify, resolveInput } from "@/lib/media-proxy";

fal.config({ credentials: process.env.FAL_KEY });
export const maxDuration = 120;

type Direction = "up" | "down" | "left" | "right" | "all";

export async function POST(req: NextRequest) {
  try {
    return await runAiToolCharge(req, "outpaint", async () => {
    const { imageUrl: rawImageUrl, direction, amount } = await req.json();
    // Unseal a proxied /api/m/… url back to the REAL provider url before the provider call.
    const imageUrl = resolveInput(rawImageUrl);
    if (!imageUrl) return NextResponse.json({ error: "imageUrl is required" }, { status: 400 });

    const dir: Direction = (["up", "down", "left", "right", "all"].includes(direction) ? direction : "all") as Direction;
    const px = Math.min(700, Math.max(64, Number.isFinite(Number(amount)) ? Number(amount) : 256));

    const pick = (d: Direction) => (dir === "all" || dir === d ? px : 0);

    const result = await fal.subscribe("fal-ai/image-apps-v2/outpaint", {
      input: {
        image_url: imageUrl,
        expand_left: pick("left"),
        expand_right: pick("right"),
        expand_top: pick("up"),
        expand_bottom: pick("down"),
        prompt:
          "Naturally extend the existing background and scene. Keep the existing product/subject, its position, and the overall composition, style and lighting unchanged — only fill the newly added margins consistently.",
        output_format: "png",
      },
    });
    const url = ((result.data as { images?: Array<{ url: string }> })?.images ?? [])[0]?.url;
    if (!url) throw new Error("No result from image-apps-v2/outpaint");
    return NextResponse.json({ url: proxify(url) });
    });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
