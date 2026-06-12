import { NextResponse } from "next/server";
import { getApiKeyMetadata } from "@/lib/api-keys";

// GET /api/api-key — key metadata only (never the full key).
// Contract: .team/contracts/assets-menu-i18n.md
export async function GET() {
  try {
    const metadata = await getApiKeyMetadata("default");
    return NextResponse.json(metadata);
  } catch (err) {
    console.error("[api-key] GET failed:", String(err));
    return NextResponse.json({ error: "密钥服务暂时不可用" }, { status: 500 });
  }
}
