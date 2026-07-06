"use client";

import { Badge } from "@/components/Admin/ui";

export function OrderStatus({ status }: { status: string }) {
  const map: Record<string, { kind: "ok" | "warn" | "bad" | "muted"; label: string }> = {
    paid: { kind: "ok", label: "已支付" },
    pending: { kind: "warn", label: "待支付" },
    failed: { kind: "bad", label: "失败" },
    expired: { kind: "muted", label: "已过期" },
  };
  const m = map[status] ?? { kind: "muted" as const, label: status };
  return <Badge kind={m.kind}>{m.label}</Badge>;
}
