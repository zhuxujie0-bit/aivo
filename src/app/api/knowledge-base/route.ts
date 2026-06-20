import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import OpenAI from "openai";
import { OPENAI_TEXT_MODEL } from "@/lib/openai-model";

let _openai: OpenAI | null = null;
const getOpenAI = () => (_openai ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY, baseURL: process.env.OPENAI_BASE_URL }));

const KB_PATH = path.join(process.cwd(), "src/lib/knowledge-base-user.json");

type KnowledgeBase = Record<string, string[]>;

async function readKB(): Promise<KnowledgeBase> {
  try {
    const raw = await fs.readFile(KB_PATH, "utf-8");
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

async function writeKB(kb: KnowledgeBase): Promise<void> {
  await fs.writeFile(KB_PATH, JSON.stringify(kb, null, 2), "utf-8");
}

// GET — return all saved examples
export async function GET() {
  const kb = await readKB();
  return NextResponse.json(kb);
}

// POST — analyze image + save, or save a text prompt directly
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { platform, imageUrl, promptText } = body as {
      platform: string;
      imageUrl?: string;
      promptText?: string;
    };

    if (!platform) {
      return NextResponse.json({ error: "platform is required" }, { status: 400 });
    }

    let example: string;

    if (promptText) {
      // Saving a prompt text directly (from the "Save as example" button)
      example = promptText.trim();
    } else if (imageUrl) {
      // Analyze the image and reverse-engineer a prompt description
      const response = await getOpenAI().chat.completions.create({
        model: OPENAI_TEXT_MODEL,
        messages: [
          {
            role: "system",
            content: `You are an e-commerce creative director. Analyze this ad image and write a detailed English prompt description that captures everything about it: the visual composition, lighting style, color palette, background, product placement, any text or graphic elements, and overall aesthetic mood. Write it as a prompt that could recreate this style of image. Be specific and detailed. Output only the prompt, no explanation.`,
          },
          {
            role: "user",
            content: [
              { type: "image_url", image_url: { url: imageUrl } },
              { type: "text", text: `Platform: ${platform}. Describe this ad image as a detailed prompt.` },
            ],
          },
        ],
        max_completion_tokens: 400,
      });
      example = response.choices[0]?.message?.content?.trim() ?? "";
      if (!example) throw new Error(`${OPENAI_TEXT_MODEL} returned empty analysis`);
    } else {
      return NextResponse.json({ error: "imageUrl or promptText is required" }, { status: 400 });
    }

    const kb = await readKB();
    if (!kb[platform]) kb[platform] = [];

    // Avoid exact duplicates
    if (!kb[platform].includes(example)) {
      kb[platform] = [example, ...kb[platform]].slice(0, 20);
    }

    await writeKB(kb);
    return NextResponse.json({ success: true, example, total: kb[platform].length });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

// DELETE — remove a specific example
export async function DELETE(req: NextRequest) {
  try {
    const { platform, index } = await req.json() as { platform: string; index: number };
    const kb = await readKB();
    if (kb[platform]) {
      kb[platform].splice(index, 1);
      if (kb[platform].length === 0) delete kb[platform];
      await writeKB(kb);
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
