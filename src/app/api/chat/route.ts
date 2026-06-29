import { NextRequest, NextResponse } from "next/server";
import { routeIntent } from "@/lib/intent";
import { safeErrorResponse } from "@/lib/client-error";

// Intent-routing endpoint (Claude-Code-style). Sits in FRONT of generation so
// chit-chat / questions get a text reply instead of silently burning 算力.
//
// FREE by design: no credit-guard, no charge. The whole point is to STOP wasted
// charges on inputs that were never a generation request.
//
// Runtime: one text-only LLM call (no vision, no fal.ai). 30s is plenty; the
// router falls back to `{ intent: "generate" }` on any internal failure so it
// can never block the real generation that the page will fire next.
export const maxDuration = 30;

export async function POST(req: NextRequest) {
  try {
    const { userInput, history, assetList, outputLanguage } = await req.json();

    // Need *something* to act on: either a non-empty message, or prior history
    // to interpret a bare follow-up against.
    const hasInput = typeof userInput === "string" && userInput.trim().length > 0;
    const hasHistory = Array.isArray(history) && history.length > 0;
    if (!hasInput && !hasHistory) {
      return NextResponse.json({ error: "userInput is required" }, { status: 400 });
    }

    const result = await routeIntent({
      userInput: typeof userInput === "string" ? userInput : "",
      history,
      assetList,
      outputLanguage,
    });

    return NextResponse.json(result);
  } catch (err) {
    return safeErrorResponse(err);
  }
}
