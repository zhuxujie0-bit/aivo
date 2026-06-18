import type { Metadata } from "next";
import Link from "next/link";
import { getSiteContent } from "@/lib/site-content-store";
import { sanitizeHtml } from "@/lib/sanitize-html";
import { OfficialBackdrop } from "../../OfficialClient";
import "../../site.css";

// 页脚富文本模板的独立页面路由：/official/page/<slug>。
// 仅 source==='richtext' 的页脚模板项有对应路由（page / newtab 跳到这里）。
// 始终动态渲染，使后台保存后即时生效。

export const dynamic = "force-dynamic";

// Next 16：params 为 async。
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const c = await getSiteContent();
  const item = c.footerTemplates.items.find(
    (it) => it.source === "richtext" && it.slug === slug,
  );
  const title = item ? `${item.label} — 宁波引擎数智` : "未找到内容 — 宁波引擎数智";
  return { title, description: item ? `${item.label}` : "未找到对应页脚内容。" };
}

export default async function FooterTemplatePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const c = await getSiteContent();
  const item = c.footerTemplates.items.find(
    (it) => it.source === "richtext" && it.slug === slug,
  );

  const safeHtml = item ? sanitizeHtml(item.html) : "";

  return (
    <div className="official-root">
      <OfficialBackdrop />

      <main>
        <section className="section">
          <div className="container" style={{ maxWidth: 820 }}>
            <div style={{ marginBottom: 28 }}>
              <Link href="/official" className="btn btn-outline">
                ← 返回首页
              </Link>
            </div>

            {item ? (
              <article
                className="footer-template-article"
                style={{ color: "var(--text)", lineHeight: 1.85, fontSize: 15 }}
                dangerouslySetInnerHTML={{ __html: safeHtml }}
              />
            ) : (
              <div style={{ color: "var(--text-muted)" }}>
                <h2 style={{ fontFamily: "var(--font-heading)", color: "var(--text)", marginBottom: 12 }}>
                  未找到内容
                </h2>
                <p>该页脚内容不存在或已被移除。请返回首页查看其它内容。</p>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
