import { NextRequest, NextResponse } from "next/server";
import { editImageOnce } from "@/lib/openai-image";
import { runAiToolCharge } from "@/lib/credit-guard";
import { safeErrorResponse } from "@/lib/client-error";
import { proxify, resolveInput } from "@/lib/media-proxy";

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    return await runAiToolCharge(req, "recolor", async () => {
    const { imageUrl: rawImageUrl, prompt } = await req.json();
    // Unseal a proxied /api/m/… url back to the REAL provider url before the provider call.
    const imageUrl = resolveInput(rawImageUrl);
    if (!imageUrl || !prompt) return NextResponse.json({ error: "imageUrl and prompt are required" }, { status: 400 });

    const url = await editImageOnce({
      prompt:
        `Recolor only the main product to ${prompt}. ` +
        `Preserve the exact product count, silhouette, proportions, camera angle, composition, background, shadows, reflections, logos, seams, sole structure, laces, and material finish. ` +
        `Do not add or remove any objects. Do not restyle the scene. Only change the product color while keeping the original texture and sheen realistic.`,
      imageUrl,
      quality: "high",
      outputFormat: "jpeg",
      inputFidelity: "high",
      providerScope: "ai-tool",
    });
    if (!url) throw new Error("No result image");
    return NextResponse.json({ url: proxify(url) });
    });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
