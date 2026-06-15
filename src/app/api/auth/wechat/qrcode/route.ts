import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { createLoginQr } from "@/lib/wechat";
import { createLoginScene } from "@/lib/supabase";

export const runtime = "nodejs";

// POST /api/auth/wechat/qrcode — create a per-login scene + parametric QR.
// Contract: .team/contracts/wechat-oa-login.md
// Auth: PUBLIC (user is logging in, not yet authenticated).

const SCENE_TTL_MS = 10 * 60 * 1000; // 10 min — mirrors the QR expire_seconds=600

export async function POST() {
  try {
    const scene = "login_" + randomBytes(16).toString("hex");
    const expiresAt = new Date(Date.now() + SCENE_TTL_MS).toISOString();

    // Create the QR first so we never persist a scene we can't show.
    const { ticket, qrUrl } = await createLoginQr(scene);

    const ok = await createLoginScene(scene, expiresAt, ticket);
    if (!ok) {
      return NextResponse.json({ error: "二维码生成失败" }, { status: 500 });
    }

    return NextResponse.json({ scene, qrUrl, expiresIn: 600 });
  } catch (err) {
    console.error("[wechat/qrcode] failed:", err);
    return NextResponse.json({ error: "二维码生成失败" }, { status: 500 });
  }
}
