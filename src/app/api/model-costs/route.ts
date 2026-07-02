import { NextResponse } from "next/server";
import { IMAGE_COST, PROMPT_OPTIMIZE_COST } from "@/lib/credit-costs";
import { getModelCost } from "@/lib/model-configs";

export async function GET() {
  const imageGenerate = await getModelCost("image-generate", IMAGE_COST);
  const promptOptimize = await getModelCost("expand-prompt", PROMPT_OPTIMIZE_COST);
  return NextResponse.json({ imageGenerate, promptOptimize });
}
