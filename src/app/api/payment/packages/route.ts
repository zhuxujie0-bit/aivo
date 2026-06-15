import { NextRequest, NextResponse } from "next/server";
import { listPackages, type CreditPackage } from "@/lib/credits";

export const runtime = "nodejs";

/**
 * GET /api/payment/packages — 充值套餐目录（公开，无需登录）
 *
 * 套餐 id 由 migration 0002 的 gen_random_uuid() 生成，前端无法硬编码，
 * 故必须从库里读取真实 packageId 再下单（contract: alipay-payment.md）。
 * 仅返回前端展示/下单所需字段，金额/算力以服务端为准。
 *
 * 库未配置 / 迁移未执行时返回空数组，前端据此回退到合约种子清单（仅展示）。
 */
export async function GET(req: NextRequest) {
  try {
    const typeParam = req.nextUrl.searchParams.get("type");
    const packageType =
      typeParam === "topup" || typeParam === "plan"
        ? (typeParam as CreditPackage["package_type"])
        : undefined;
    const rows = await listPackages(packageType);
    const packages = rows.map((p) => ({
      packageId: p.id,
      title: p.title,
      type: p.package_type ?? "topup",
      amountFen: p.price_fen,
      credits: p.credits,
    }));
    return NextResponse.json({ ok: true, packages });
  } catch {
    // Supabase 未配置 / 迁移未执行 —— 不让前端崩溃，回退由客户端处理。
    return NextResponse.json({ ok: true, packages: [] });
  }
}
