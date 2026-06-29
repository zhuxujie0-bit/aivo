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
      prompt: `Change the color of this product: ${prompt}. Keep the exact same product shape, material texture, composition, and lighting. Only change the color.`,
      imageUrl,
      outputFormat: "jpeg",
    });
    if (!url) throw new Error("No result image");
    return NextResponse.json({ url: proxify(url) });
    });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
