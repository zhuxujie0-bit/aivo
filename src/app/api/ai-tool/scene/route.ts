import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import { runAiToolCharge } from "@/lib/credit-guard";
import { safeErrorResponse } from "@/lib/client-error";
import { proxify, resolveInput } from "@/lib/media-proxy";

fal.config({ credentials: process.env.FAL_KEY });
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    return await runAiToolCharge(req, "scene", async () => {
    const { imageUrl: rawImageUrl, prompt } = await req.json();
    // Unseal a proxied /api/m/… url back to the REAL provider url before the provider call.
    const imageUrl = resolveInput(rawImageUrl);
    if (!imageUrl || !prompt) return NextResponse.json({ error: "imageUrl and prompt are required" }, { status: 400 });

    const result = await fal.subscribe("fal-ai/bria/background/replace", {
      input: { image_url: imageUrl, prompt },
    });
    const url = ((result.data as { images?: Array<{ url: string }> })?.images ?? [])[0]?.url;
    if (!url) throw new Error("No result from bria/background/replace");
    return NextResponse.json({ url: proxify(url) });
    });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
