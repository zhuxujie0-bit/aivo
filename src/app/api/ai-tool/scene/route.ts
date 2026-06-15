import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import { runAiToolCharge } from "@/lib/credit-guard";

fal.config({ credentials: process.env.FAL_KEY });
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    return await runAiToolCharge(req, "scene", async () => {
    const { imageUrl, prompt } = await req.json();
    if (!imageUrl || !prompt) return NextResponse.json({ error: "imageUrl and prompt are required" }, { status: 400 });

    const result = await fal.subscribe("fal-ai/bria/background/replace", {
      input: { image_url: imageUrl, prompt },
    });
    const url = ((result.data as { images?: Array<{ url: string }> })?.images ?? [])[0]?.url;
    if (!url) throw new Error("No result from bria/background/replace");
    return NextResponse.json({ url });
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
