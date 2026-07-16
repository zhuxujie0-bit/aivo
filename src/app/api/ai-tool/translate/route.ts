import { NextRequest, NextResponse } from "next/server";
import { editImageOnce } from "@/lib/openai-image";
import { runAiToolCharge } from "@/lib/credit-guard";
import { safeErrorResponse } from "@/lib/client-error";
import { proxify, resolveInput } from "@/lib/media-proxy";
import { buildProductImageTranslatePrompt } from "@/lib/product-image-translate";

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    return await runAiToolCharge(req, "translate", async () => {
    const { imageUrl: rawImageUrl, targetLang, mode, protectedTerms } = await req.json();
    // Unseal a proxied /api/m/… url back to the REAL provider url before the provider call.
    const imageUrl = resolveInput(rawImageUrl);
    if (!imageUrl) return NextResponse.json({ error: "imageUrl is required" }, { status: 400 });

    const prompt = buildProductImageTranslatePrompt({
      targetLang,
      mode,
      protectedTerms,
    });

    const url = await editImageOnce({
      imageUrl,
      prompt,
      size: "auto",
      outputFormat: "png",
      providerScope: "ai-tool",
    });
    if (!url) throw new Error("No result from gpt-image edit");
    return NextResponse.json({ url: proxify(url) });
    });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
