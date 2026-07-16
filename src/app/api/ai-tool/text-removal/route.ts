import { NextRequest, NextResponse } from "next/server";
import { editImageOnce } from "@/lib/openai-image";
import { runAiToolCharge } from "@/lib/credit-guard";
import { safeErrorResponse } from "@/lib/client-error";
import { proxify, resolveInput } from "@/lib/media-proxy";

export const maxDuration = 120;

// Remove ONLY overlay marketing/headline copy superimposed on the image, while
// keeping the product AND any text physically printed on the product/packaging
// (brand name, bottle label). The blanket text-removal model strips product
// labels too, so we use a prompt-guided edit instead.
const PROMPT =
  "Remove ONLY the overlay marketing text superimposed on the image — promotional " +
  "headlines, slogans, captions, decorative copy lines and price/badge text that sit " +
  "ON TOP of the photo. CRITICAL: do NOT remove or alter any text, logo, brand name or " +
  "label that is physically printed on the product itself or its packaging/bottle (e.g. " +
  "the brand name and product name on the bottle) — keep the product 100% unchanged. " +
  "Keep the background, lighting, colors, layout and composition identical. Cleanly fill " +
  "the areas where overlay text was removed so they blend seamlessly with the background.";

export async function POST(req: NextRequest) {
  try {
    return await runAiToolCharge(req, "text-removal", async () => {
    const { imageUrl: rawImageUrl } = await req.json();
    // Unseal a proxied /api/m/… url back to the REAL provider url before the provider call.
    const imageUrl = resolveInput(rawImageUrl);
    if (!imageUrl) return NextResponse.json({ error: "imageUrl is required" }, { status: 400 });

    const url = await editImageOnce({
      imageUrl,
      prompt: PROMPT,
      size: "auto",
      outputFormat: "png",
      providerScope: "ai-tool",
    });
    if (!url) throw new Error("No result from gpt-image edit (text separation)");
    return NextResponse.json({ url: proxify(url) });
    });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
