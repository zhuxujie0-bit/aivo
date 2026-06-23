import { NextRequest, NextResponse } from "next/server";
import { editImageOnce } from "@/lib/openai-image";
import { runAiToolCharge } from "@/lib/credit-guard";

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    return await runAiToolCharge(req, "recolor", async () => {
    const { imageUrl, prompt } = await req.json();
    if (!imageUrl || !prompt) return NextResponse.json({ error: "imageUrl and prompt are required" }, { status: 400 });

    const url = await editImageOnce({
      prompt: `Change the color of this product: ${prompt}. Keep the exact same product shape, material texture, composition, and lighting. Only change the color.`,
      imageUrl,
      quality: "medium",
      outputFormat: "jpeg",
    });
    if (!url) throw new Error("No result image");
    return NextResponse.json({ url });
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
