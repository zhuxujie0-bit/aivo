import { NextRequest, NextResponse } from "next/server";
import { generateImages, editImageOnce, type ImageSize } from "@/lib/openai-image";
import { safeErrorResponse } from "@/lib/client-error";
import { resolveInput } from "@/lib/media-proxy";

const RATIO_TO_SIZE: Record<string, ImageSize> = {
  "1:1":     "1024x1024",
  "智能比例": "1024x1024",
  "9:16":    "1024x1536",
  "4:5":     "1024x1536",
  "3:4":     "1024x1536",
  "2:3":     "1024x1536",
  "16:9":    "1536x1024",
  "3:2":     "1536x1024",
  "4:3":     "1536x1024",
  "5:4":     "1536x1024",
  "21:9":    "1536x1024",
};

export async function POST(req: NextRequest) {
  try {
    const { prompt, imageUrl, ratio } = await req.json();
    if (!prompt?.trim()) {
      return NextResponse.json({ error: "Prompt is required" }, { status: 400 });
    }

    const size: ImageSize = RATIO_TO_SIZE[ratio] ?? "1024x1024";
    const resolvedImageUrl = typeof imageUrl === "string" && imageUrl.trim()
      ? resolveInput(imageUrl.trim())
      : "";

    const resultUrl = resolvedImageUrl
      ? await editImageOnce({ prompt, imageUrl: resolvedImageUrl, size, quality: "medium", outputFormat: "jpeg" })
      : (await generateImages({ prompt, size, quality: "medium", n: 1, outputFormat: "jpeg" }))[0];

    if (!resultUrl) {
      return NextResponse.json({ error: "No image returned" }, { status: 500 });
    }

    return NextResponse.json({ imageUrl: resultUrl });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
