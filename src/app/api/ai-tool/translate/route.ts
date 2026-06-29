import { NextRequest, NextResponse } from "next/server";
import { editImageOnce } from "@/lib/openai-image";
import { runAiToolCharge } from "@/lib/credit-guard";
import { safeErrorResponse } from "@/lib/client-error";
import { proxify, resolveInput } from "@/lib/media-proxy";

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    return await runAiToolCharge(req, "translate", async () => {
    const { imageUrl: rawImageUrl, targetLang } = await req.json();
    // Unseal a proxied /api/m/… url back to the REAL provider url before the provider call.
    const imageUrl = resolveInput(rawImageUrl);
    if (!imageUrl) return NextResponse.json({ error: "imageUrl is required" }, { status: 400 });

    const lang = targetLang || "英文";
    // STRICT boundary: preserve the product/scene pixel-identical, only translate text.
    const prompt =
      `Keep the product/object EXACTLY as-is — pixel-identical product, background, layout, composition, colors, lighting. ` +
      `ONLY translate every piece of visible text/copy/labels into ${lang}, matching the original font style, size, color and position as closely as possible. ` +
      `Do NOT redesign, move, recolor or alter the product or any non-text element.`;

    const url = await editImageOnce({
      imageUrl,
      prompt,
      size: "auto",
      outputFormat: "png",
    });
    if (!url) throw new Error("No result from gpt-image edit");
    return NextResponse.json({ url: proxify(url) });
    });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
