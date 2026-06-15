import { NextResponse } from "next/server";
import { rotateApiKey } from "@/lib/api-keys";

// POST /api/api-key/rotate — generate a new key, atomically invalidating the
// old one. The FULL key appears in this response exactly once (show-once);
// only its SHA-256 hash is persisted. Also serves first-time generation.
// Contract: .team/contracts/assets-menu-i18n.md
export async function POST() {
  try {
    const result = await rotateApiKey("default");
    return NextResponse.json(result);
  } catch (err) {
    console.error("[api-key] rotate failed:", String(err));
    return NextResponse.json({ error: "密钥服务暂时不可用" }, { status: 500 });
  }
}
