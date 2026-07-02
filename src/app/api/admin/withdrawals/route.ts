import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { listWithdrawalRequests } from "@/lib/referral-withdrawals";

function yuanToFen(value: string | null): number | undefined {
  if (!value) return undefined;
  const match = value.trim().match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return undefined;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0") || "0");
}

function csvCell(value: unknown): string {
  const text = value == null ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(rows: Awaited<ReturnType<typeof listWithdrawalRequests>>["rows"]): string {
  const header = [
    "申请ID",
    "用户手机号",
    "用户昵称",
    "金额(元)",
    "提现方式",
    "收款人",
    "支付宝账号",
    "开户行",
    "银行卡号",
    "状态",
    "审核备注",
    "申请时间",
    "处理时间",
  ];
  const body = rows.map((row) => [
    row.id,
    row.user_phone,
    row.user_nickname,
    (row.amount_fen / 100).toFixed(2),
    row.payout_method === "bank" ? "银行卡" : "支付宝",
    row.account_name,
    row.alipay_account,
    row.bank_name,
    row.bank_card_no,
    row.status,
    row.admin_note,
    row.created_at,
    row.processed_at,
  ]);
  return [header, ...body].map((cells) => cells.map(csvCell).join(",")).join("\n");
}

export async function GET(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const { searchParams } = req.nextUrl;
  const format = searchParams.get("format");
  try {
    const result = await listWithdrawalRequests({
      page: Number(searchParams.get("page")) || 1,
      pageSize: Number(searchParams.get("pageSize")) || 20,
      status: (searchParams.get("status") as "pending" | "paid" | "rejected" | "all" | null) || "all",
      payoutMethod: (searchParams.get("payoutMethod") as "alipay" | "bank" | "all" | null) || "all",
      search: searchParams.get("search") || undefined,
      createdFrom: searchParams.get("createdFrom") || undefined,
      createdTo: searchParams.get("createdTo") || undefined,
      minAmountFen: yuanToFen(searchParams.get("minAmount")),
      maxAmountFen: yuanToFen(searchParams.get("maxAmount")),
      exportAll: format === "csv",
    });
    if (format === "csv") {
      return new NextResponse(toCsv(result.rows), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="referral-withdrawals-${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      });
    }
    return NextResponse.json(result);
  } catch (err) {
    console.error("[admin/withdrawals] failed:", String(err));
    return NextResponse.json({ error: "提现申请读取失败" }, { status: 500 });
  }
}
