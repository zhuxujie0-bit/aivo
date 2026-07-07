"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Card, Table, Th, Td, Pager, PageTitle, Input,
  TableSkeleton, EmptyState, ErrorState, useDebounced,
  fmtDate, MUTED, MUTED_2,
} from "@/components/Admin/ui";

interface LeadRow {
  id: string;
  name: string;
  phone: string;
  company: string;
  title: string;
  industry: string;
  email: string | null;
  need: string;
  referer: string | null;
  created_at: string;
}

function clip(text: string, max = 36): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

export default function OfficialLeadsPage() {
  const [rows, setRows] = useState<LeadRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [searchInput, setSearchInput] = useState("");
  const search = useDebounced(searchInput.trim(), 350);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => { setPage(1); }, [search]);

  const load = useCallback(() => {
    setLoading(true);
    setError(false);
    const q = new URLSearchParams({ page: String(page), pageSize: String(pageSize), search });
    fetch(`/api/admin/official-leads?${q}`)
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((d) => {
        setRows(d.rows ?? []);
        setTotal(d.total ?? 0);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [page, search]);

  useEffect(() => { load(); }, [load]);

  return (
    <>
      <PageTitle
        title="了解产品线索"
        subtitle="szyqai.com 首页「了解产品」表单提交记录"
        right={
          <Input
            placeholder="搜索姓名 / 手机 / 公司 / 邮箱 / 需求"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            style={{ width: 320 }}
          />
        }
      />

      <Card>
        {loading ? (
          <TableSkeleton rows={8} cols={7} />
        ) : error ? (
          <ErrorState onRetry={load} />
        ) : rows.length === 0 ? (
          <EmptyState title={search ? "没有匹配的线索" : "暂无线索"} hint={search ? "试试其它关键词" : undefined} />
        ) : (
          <>
            <div style={{ fontSize: 12, color: MUTED, marginBottom: 12 }}>
              共 {total.toLocaleString()} 条线索{search && ` · 匹配 “${search}”`}
            </div>
            <Table>
              <thead>
                <tr>
                  <Th>提交时间</Th>
                  <Th>姓名 / 手机</Th>
                  <Th>公司 / 职位</Th>
                  <Th>行业</Th>
                  <Th>邮箱</Th>
                  <Th>核心需求</Th>
                  <Th>来源页面</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <Td style={{ whiteSpace: "nowrap", color: MUTED }}>{fmtDate(r.created_at)}</Td>
                    <Td>
                      <div style={{ fontWeight: 700 }}>{r.name}</div>
                      <div style={{ color: MUTED, fontSize: 12 }}>{r.phone}</div>
                    </Td>
                    <Td>
                      <div style={{ fontWeight: 700 }}>{r.company}</div>
                      <div style={{ color: MUTED, fontSize: 12 }}>{r.title}</div>
                    </Td>
                    <Td>{r.industry}</Td>
                    <Td>{r.email || <span style={{ color: MUTED_2 }}>未填写</span>}</Td>
                    <Td>
                      <div title={r.need}>{clip(r.need, 48)}</div>
                    </Td>
                    <Td>
                      <div title={r.referer || ""}>
                        {r.referer ? clip(r.referer.replace(/^https?:\/\//, ""), 40) : <span style={{ color: MUTED_2 }}>—</span>}
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pager page={page} pageSize={pageSize} total={total} onPage={setPage} />
          </>
        )}
      </Card>
    </>
  );
}
