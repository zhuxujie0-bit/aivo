"use client";

import { useEffect, useState } from "react";
import { StatCard, Card, Table, Th, Td, PageTitle, fenToYuan, MUTED, PURPLE_LITE } from "@/components/Admin/ui";

interface Stats {
  totalUsers: number;
  disabledUsers: number;
  totalCreditsOutstanding: number;
  creditsIssued: number;
  creditsConsumed: number;
  todayRevenueFen: number;
  totalRevenueFen: number;
  pendingOrders: number;
}
interface TopConsumer {
  user_id: string;
  phone: string | null;
  nickname: string | null;
  consumed: number;
}

export default function DashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [top, setTop] = useState<TopConsumer[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/admin/stats")
      .then((r) => r.json())
      .then((d) => {
        setStats(d.stats ?? null);
        setTop(d.topConsumers ?? []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <>
      <PageTitle title="仪表盘" subtitle="ENGINTEL 平台核心运营指标总览" />

      {loading ? (
        <p style={{ color: MUTED }}>加载中…</p>
      ) : !stats ? (
        <p style={{ color: MUTED }}>暂无数据（Supabase 未配置或读取失败）</p>
      ) : (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
              gap: 16,
              marginBottom: 24,
            }}
          >
            <StatCard label="总用户数" value={stats.totalUsers.toLocaleString()} />
            <StatCard label="封禁用户" value={stats.disabledUsers.toLocaleString()} />
            <StatCard label="算力余额总量" value={stats.totalCreditsOutstanding.toLocaleString()} accent />
            <StatCard label="今日收入" value={fenToYuan(stats.todayRevenueFen)} accent />
            <StatCard label="累计收入" value={fenToYuan(stats.totalRevenueFen)} />
            <StatCard label="待支付订单" value={stats.pendingOrders.toLocaleString()} />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16, marginBottom: 24 }}>
            <StatCard label="累计发放算力" value={stats.creditsIssued.toLocaleString()} />
            <StatCard label="累计消耗算力" value={stats.creditsConsumed.toLocaleString()} />
          </div>

          <Card>
            <h2 style={{ fontSize: 16, fontWeight: 700, color: "#fff", margin: "0 0 16px" }}>算力消费榜 TOP 10</h2>
            {top.length === 0 ? (
              <p style={{ color: MUTED, fontSize: 13 }}>暂无消费记录</p>
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>排名</Th>
                    <Th>用户</Th>
                    <Th>手机号</Th>
                    <Th style={{ textAlign: "right" }}>累计消耗</Th>
                  </tr>
                </thead>
                <tbody>
                  {top.map((c, i) => (
                    <tr key={c.user_id}>
                      <Td><span style={{ color: PURPLE_LITE, fontWeight: 700 }}>{i + 1}</span></Td>
                      <Td>{c.nickname || "—"}</Td>
                      <Td>{c.phone || "—"}</Td>
                      <Td style={{ textAlign: "right", fontWeight: 700 }}>{c.consumed.toLocaleString()}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </>
      )}
    </>
  );
}
