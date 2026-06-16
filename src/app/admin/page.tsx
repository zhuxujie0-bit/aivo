"use client";

import { useEffect, useState } from "react";
import { StatCard, Card, Table, Th, Td, PageTitle, Button, fenToYuan, MUTED, MUTED_2, PURPLE_LITE } from "@/components/Admin/ui";
import {
  ChartCard, LineChart, DualBarChart, DonutChart, HBarChart, Skeleton, yuan,
} from "@/components/Admin/charts";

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
interface SeriesPoint {
  d: string; date: string; revenueFen: number; orders: number;
  signups: number; issued: number; consumed: number;
}
interface Timeseries {
  days: number;
  series: SeriesPoint[];
  byReason: { reason: string; consumed: number }[];
  byStatus: { status: string; count: number }[];
}

const RANGES = [
  { label: "7 天", value: 7 },
  { label: "30 天", value: 30 },
  { label: "90 天", value: 90 },
];

// ledger reason 前缀 → 中文标签。
const REASON_LABELS: Record<string, string> = {
  "ai-tool": "AI 工具",
  "image-generate": "商品图",
  "detail-page": "详情图",
  "veo3-video": "Veo3 视频",
  "seeddance-video": "SeedDance 视频",
  "admin-adjust": "后台调整",
  "topup": "充值",
  "consume": "生成消耗",
  "other": "其他",
};
const STATUS_LABELS: Record<string, string> = {
  paid: "已支付", pending: "待支付", failed: "失败", expired: "已过期", refunded: "已退款",
};
const STATUS_COLORS: Record<string, string> = {
  paid: "linear-gradient(90deg,#6B4EFF,#9B6BFF)",
  pending: "linear-gradient(90deg,#7a5a1a,#ffb020)",
  failed: "linear-gradient(90deg,#7a2222,#ff6b6b)",
  expired: "rgba(255,255,255,0.22)",
  refunded: "rgba(255,255,255,0.3)",
};

export default function DashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [top, setTop] = useState<TopConsumer[]>([]);
  const [loading, setLoading] = useState(true);

  const [range, setRange] = useState(30);
  const [ts, setTs] = useState<Timeseries | null>(null);
  const [tsLoading, setTsLoading] = useState(true);
  const [tsError, setTsError] = useState(false);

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

  useEffect(() => {
    let alive = true;
    setTsLoading(true);
    setTsError(false);
    fetch(`/api/admin/stats/timeseries?range=${range}d`)
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((d) => { if (alive) setTs(d); })
      .catch(() => { if (alive) setTsError(true); })
      .finally(() => { if (alive) setTsLoading(false); });
    return () => { alive = false; };
  }, [range]);

  const series = ts?.series ?? [];
  const seriesEmpty = series.every((p) => !p.revenueFen && !p.orders && !p.signups && !p.issued && !p.consumed);

  return (
    <>
      <PageTitle title="仪表盘" subtitle="ENGINTEL 平台核心运营指标总览" />

      {/* 顶部指标卡 */}
      {loading ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 16, marginBottom: 24 }}>
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} height={88} />)}
        </div>
      ) : !stats ? (
        <Card style={{ marginBottom: 24 }}>
          <p style={{ color: MUTED, margin: 0 }}>暂无数据（Supabase 未配置或读取失败）</p>
        </Card>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 16, marginBottom: 16 }}>
            <StatCard label="总用户数" value={stats.totalUsers.toLocaleString()} />
            <StatCard label="封禁用户" value={stats.disabledUsers.toLocaleString()} />
            <StatCard label="算力余额总量" value={stats.totalCreditsOutstanding.toLocaleString()} accent />
            <StatCard label="今日收入" value={fenToYuan(stats.todayRevenueFen)} accent />
            <StatCard label="累计收入" value={fenToYuan(stats.totalRevenueFen)} />
            <StatCard label="待支付订单" value={stats.pendingOrders.toLocaleString()} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16, marginBottom: 26 }}>
            <StatCard label="累计发放算力" value={stats.creditsIssued.toLocaleString()} />
            <StatCard label="累计消耗算力" value={stats.creditsConsumed.toLocaleString()} />
          </div>
        </>
      )}

      {/* 图表区 */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 12 }}>
        <h2 style={{ fontSize: 17, fontWeight: 800, color: "#fff", margin: 0 }}>数据趋势</h2>
        <div style={{ display: "flex", gap: 6, background: "rgba(255,255,255,0.04)", padding: 4, borderRadius: 11 }}>
          {RANGES.map((r) => (
            <button
              key={r.value}
              onClick={() => setRange(r.value)}
              style={{
                padding: "6px 16px", borderRadius: 8, fontSize: 13, fontWeight: 600,
                fontFamily: "inherit", cursor: "pointer", border: "none",
                background: range === r.value ? "linear-gradient(135deg,#6B4EFF,#9B6BFF)" : "transparent",
                color: range === r.value ? "#fff" : MUTED,
              }}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {tsError ? (
        <Card style={{ marginBottom: 24 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, justifyContent: "space-between", flexWrap: "wrap" }}>
            <p style={{ color: "#ff6b6b", margin: 0, fontSize: 13 }}>图表数据加载失败，请重试。</p>
            <Button small variant="ghost" onClick={() => setRange((r) => r)}>重新加载</Button>
          </div>
        </Card>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(380px, 1fr))", gap: 16, marginBottom: 16 }}>
            <ChartCard title="营收趋势" subtitle={`已支付订单 · 近 ${range} 天`} loading={tsLoading} empty={seriesEmpty} emptyText="区间内暂无收入">
              <LineChart
                data={series.map((p) => ({ d: p.d, value: p.revenueFen, label: p.date }))}
                format={(v) => yuan(v)}
              />
            </ChartCard>
            <ChartCard title="新增用户" subtitle={`每日注册数 · 近 ${range} 天`} loading={tsLoading} empty={seriesEmpty} emptyText="区间内暂无新增">
              <LineChart data={series.map((p) => ({ d: p.d, value: p.signups, label: p.date }))} />
            </ChartCard>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(380px, 1fr))", gap: 16, marginBottom: 16 }}>
            <ChartCard title="算力收支" subtitle={`发放 vs 消耗 · 近 ${range} 天`} loading={tsLoading} empty={seriesEmpty} emptyText="区间内暂无算力流水">
              <DualBarChart
                data={series.map((p) => ({ d: p.d, a: p.issued, b: p.consumed, label: p.date }))}
                aName="发放" bName="消耗"
              />
            </ChartCard>
            <ChartCard title="功能消耗分布" subtitle={`按消费类型 · 近 ${range} 天`} loading={tsLoading} empty={!ts?.byReason?.length} emptyText="区间内暂无消耗">
              <DonutChart
                data={(ts?.byReason ?? []).map((s) => ({ label: REASON_LABELS[s.reason] ?? s.reason, value: s.consumed }))}
              />
            </ChartCard>
          </div>

          <div style={{ marginBottom: 26 }}>
            <ChartCard title="订单状态分布" subtitle="全部订单（不限区间）" loading={tsLoading} empty={!ts?.byStatus?.length} emptyText="暂无订单" height={160}>
              <HBarChart
                data={(ts?.byStatus ?? []).map((s) => ({
                  label: STATUS_LABELS[s.status] ?? s.status,
                  value: s.count,
                  color: STATUS_COLORS[s.status],
                }))}
              />
            </ChartCard>
          </div>
        </>
      )}

      {/* 消费榜 */}
      <Card>
        <h2 style={{ fontSize: 16, fontWeight: 700, color: "#fff", margin: "0 0 16px" }}>算力消费榜 TOP 10</h2>
        {loading ? (
          <Skeleton height={180} />
        ) : top.length === 0 ? (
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
                  <Td>{c.nickname || <span style={{ color: MUTED_2 }}>—</span>}</Td>
                  <Td>{c.phone || <span style={{ color: MUTED_2 }}>—</span>}</Td>
                  <Td style={{ textAlign: "right", fontWeight: 700 }}>{c.consumed.toLocaleString()}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
