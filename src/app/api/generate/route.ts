import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";

fal.config({ credentials: process.env.FAL_KEY });

type FalImageSize = { width: number; height: number };

const RATIO_TO_SIZE: Record<string, FalImageSize> = {
  "1:1":     { width: 1024, height: 1024 },
  "智能比例": { width: 1024, height: 1024 },
  "9:16":    { width: 1024, height: 1536 },
  "4:5":     { width: 1024, height: 1536 },
  "3:4":     { width: 1024, height: 1536 },
  "2:3":     { width: 1024, height: 1536 },
  "16:9":    { width: 1536, height: 1024 },
  "3:2":     { width: 1536, height: 1024 },
  "4:3":     { width: 1536, height: 1024 },
  "5:4":     { width: 1536, height: 1024 },
  "21:9":    { width: 1536, height: 1024 },
};

export async function POST(req: NextRequest) {
  try {
    const { prompt, imageUrl, ratio } = await req.json();
    if (!prompt?.trim()) {
      return NextResponse.json({ error: "Prompt is required" }, { status: 400 });
    }

    const image_size: FalImageSize = RATIO_TO_SIZE[ratio] ?? { width: 1024, height: 1024 };
    let resultUrl: string | undefined;

    if (imageUrl) {
      // Edit path — fal.ai GPT Image 2 edit API
      const result = await fal.subscribe("openai/gpt-image-2/edit", {
        input: {
          prompt,
          image_urls: [imageUrl],
          image_size,
          quality: "medium",
          num_images: 1,
          output_format: "jpeg",
        },
      });
      resultUrl = ((result.data as { images?: Array<{ url: string }> })?.images ?? [])[0]?.url;
    } else {
      // Text-to-image path — fal.ai GPT Image 2
      const result = await fal.subscribe("openai/gpt-image-2", {
        input: {
          prompt,
          image_size,
          quality: "medium",
          num_images: 1,
          output_format: "jpeg",
        },
      });
      resultUrl = ((result.data as { images?: Array<{ url: string }> })?.images ?? [])[0]?.url;
    }

    if (!resultUrl) {
      return NextResponse.json({ error: "No image returned" }, { status: 500 });
    }

    return NextResponse.json({ imageUrl: resultUrl });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
