"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Card, PageTitle, Button, Toast, TableSkeleton, ErrorState,
  MUTED, PURPLE_LITE, BORDER, BG, FONT,
} from "@/components/Admin/ui";
import { Field, TextArea, FieldGrid, Section, ArrayEditor } from "@/components/Admin/SiteEditorFields";
import { RichTextEditor } from "@/components/Admin/RichTextEditor";
import {
  DEFAULT_SITE_CONTENT,
  type SiteContent,
  type Product,
  type Solution,
  type Testimonial,
  type NavLink,
  type HeroStat,
  type AboutFeature,
  type FooterColumn,
  type FooterTemplateItem,
} from "@/lib/site-content";
import { LogoMark } from "@/app/official/LogoMark";

// 后台「官网内容」编辑器。读 /api/admin/site-content → 编辑整份配置 → PUT 保存。
// 外观沿用 App 后台品牌锁；编辑对象是独立官网 (/official) 的内容。

export default function SiteContentPage() {
  const [data, setData] = useState<SiteContent | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [toast, setToast] = useState<{ msg: string; kind: "ok" | "bad" }>({ msg: "", kind: "ok" });
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);

  const showToast = (msg: string, kind: "ok" | "bad" = "ok") => {
    setToast({ msg, kind });
    setTimeout(() => setToast({ msg: "", kind }), 2400);
  };

  const load = useCallback(() => {
    setLoading(true);
    setError(false);
    fetch("/api/admin/site-content")
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((d) => { setData(d.content ?? DEFAULT_SITE_CONTENT); setDirty(false); })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  // 整份配置的局部更新（按顶层 section）。
  const set = <K extends keyof SiteContent>(key: K, value: SiteContent[K]) => {
    setData((prev) => (prev ? { ...prev, [key]: value } : prev));
    setDirty(true);
  };

  const save = async () => {
    if (!data) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/site-content", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: data }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { showToast(d.error || "保存失败", "bad"); return; }
      setData(d.content ?? data);
      setDirty(false);
      showToast("已保存，官网即时生效");
    } catch {
      showToast("保存失败（网络错误）", "bad");
    } finally {
      setSaving(false);
    }
  };

  // 上传 logo 图片 → /api/upload → 取 fal CDN url，切到 image 模式。
  const onUploadLogo = async (file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.url) { showToast(d.error || "上传失败", "bad"); return; }
      if (data) set("logo", { ...data.logo, mode: "image", imageUrl: d.url });
      showToast("Logo 已上传");
    } catch {
      showToast("上传失败", "bad");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  if (loading) {
    return (
      <>
        <PageTitle title="官网内容" subtitle="编辑 /official 官网的全部内容 —— 改完点保存即时生效。" />
        <Card><TableSkeleton rows={8} cols={2} /></Card>
      </>
    );
  }
  if (error || !data) {
    return (
      <>
        <PageTitle title="官网内容" />
        <Card><ErrorState onRetry={load} /></Card>
      </>
    );
  }

  return (
    <>
      <PageTitle
        title="官网内容"
        subtitle="编辑母公司官网 /official 的全部内容（logo / 各板块 / 案例）。改完点「保存」，官网下次访问即更新。"
        right={
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <a
              href="/official"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                fontSize: 13, fontWeight: 600, color: PURPLE_LITE, textDecoration: "none",
                padding: "10px 16px", borderRadius: 10, border: BORDER,
              }}
            >
              预览官网 ↗
            </a>
            <Button onClick={save} disabled={saving || !dirty}>
              {saving ? "保存中…" : dirty ? "保存修改" : "已保存"}
            </Button>
          </div>
        }
      />

      {/* ── Logo ───────────────────────────────────────────────────────────── */}
      <Section title="Logo 与品牌" desc="可上传图片 logo 或使用内置 SVG；编辑品牌文字。">
        <div style={{ display: "flex", gap: 24, flexWrap: "wrap", alignItems: "flex-start" }}>
          {/* 实时预览 */}
          <div
            style={{
              minWidth: 220, padding: "18px 22px", borderRadius: 12,
              background: "#0a0e27", border: BORDER,
              display: "flex", alignItems: "center", gap: 10,
              fontFamily: "'Rajdhani', 'Noto Sans SC', sans-serif",
              fontWeight: 700, fontSize: 22, color: "#fff", letterSpacing: "-0.5px",
            }}
          >
            <LogoMark logo={data.logo} size={28} />
          </div>

          <div style={{ flex: 1, minWidth: 260, display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", gap: 8 }}>
              <Button
                small
                variant={data.logo.mode === "svg" ? "primary" : "ghost"}
                onClick={() => set("logo", { ...data.logo, mode: "svg" })}
              >
                内置 SVG 标志
              </Button>
              <Button
                small
                variant={data.logo.mode === "image" ? "primary" : "ghost"}
                onClick={() => set("logo", { ...data.logo, mode: "image" })}
                disabled={!data.logo.imageUrl}
              >
                上传图片
              </Button>
            </div>

            <Field
              label="品牌文字"
              value={data.logo.brandText}
              onChange={(v) => set("logo", { ...data.logo, brandText: v })}
              placeholder="引擎数智"
            />

            <Field
              label="图片地址 (URL / 站内路径)"
              value={data.logo.imageUrl}
              onChange={(v) => set("logo", { ...data.logo, imageUrl: v, mode: v ? "image" : data.logo.mode })}
              placeholder="/engintel-logo.svg 或 https://…"
              hint="想要矢量 SVG 请用此框填站内静态资源（如 /engintel-logo.svg，CDN 不内联 SVG，故 SVG 必须走静态路径）。下方「上传」按钮：PNG 透明保留；上传 SVG 会自动转成透明 PNG 以便显示。"
            />

            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                style={{ display: "none" }}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) onUploadLogo(f); }}
              />
              <Button small variant="ghost" onClick={() => fileRef.current?.click()} disabled={uploading}>
                {uploading ? "上传中…" : "⬆ 上传 Logo 图片"}
              </Button>
              {data.logo.imageUrl && (
                <span style={{ fontSize: 11, color: MUTED, wordBreak: "break-all", maxWidth: 360 }}>
                  {data.logo.imageUrl}
                </span>
              )}
            </div>
            <p style={{ fontSize: 11, color: MUTED, margin: 0, opacity: 0.7 }}>
              上传后自动切换到「上传图片」模式；随时可切回内置 SVG。图片经 /api/upload 处理并存于 CDN。
            </p>
          </div>
        </div>
      </Section>

      {/* ── Hero ───────────────────────────────────────────────────────────── */}
      <Section title="首屏 Hero" desc="顶部主视觉：徽标文案、标题两行、副标题、按钮、数据。">
        <Field label="徽标文案" value={data.hero.badge} onChange={(v) => set("hero", { ...data.hero, badge: v })} />
        <FieldGrid>
          <Field label="标题第一行（渐变高亮）" value={data.hero.titleLine1} onChange={(v) => set("hero", { ...data.hero, titleLine1: v })} />
          <Field label="标题第二行" value={data.hero.titleLine2} onChange={(v) => set("hero", { ...data.hero, titleLine2: v })} />
        </FieldGrid>
        <TextArea label="副标题" value={data.hero.sub} onChange={(v) => set("hero", { ...data.hero, sub: v })} rows={3} />
        <FieldGrid>
          <Field label="按钮文案" value={data.hero.ctaSecondaryLabel} onChange={(v) => set("hero", { ...data.hero, ctaSecondaryLabel: v })} />
        </FieldGrid>
        <div>
          <p style={{ fontSize: 12, color: MUTED, fontWeight: 600, margin: "0 0 8px" }}>数据指标</p>
          <ArrayEditor<HeroStat>
            items={data.hero.stats}
            onChange={(next) => set("hero", { ...data.hero, stats: next })}
            makeNew={() => ({ val: "", label: "" })}
            addLabel="新增指标"
            itemLabel={(i) => `指标 ${i + 1}`}
            renderItem={(it, _i, patch) => (
              <FieldGrid>
                <Field label="数值" value={it.val} onChange={(v) => patch({ val: v })} placeholder="30s" />
                <Field label="说明" value={it.label} onChange={(v) => patch({ label: v })} placeholder="极速生成" />
              </FieldGrid>
            )}
          />
        </div>
      </Section>

      {/* ── Nav ────────────────────────────────────────────────────────────── */}
      <Section title="导航菜单" desc="顶部导航链接。target 填站内锚点（about / products / solutions / testimonials）或完整网址。">
        <ArrayEditor<NavLink>
          items={data.nav.links}
          onChange={(next) => set("nav", { links: next })}
          makeNew={() => ({ label: "", target: "about" })}
          addLabel="新增导航项"
          itemLabel={(i) => `导航 ${i + 1}`}
          renderItem={(it, _i, patch) => (
            <FieldGrid>
              <Field label="文字" value={it.label} onChange={(v) => patch({ label: v })} />
              <Field label="跳转 target" value={it.target} onChange={(v) => patch({ target: v })} placeholder="about" />
            </FieldGrid>
          )}
        />
      </Section>

      {/* ── About ──────────────────────────────────────────────────────────── */}
      <Section title="关于我们 About" desc="公司介绍板块：标签、标题、正文段落、特性卡、右侧视觉。">
        <FieldGrid>
          <Field label="小标签 (label)" value={data.about.label} onChange={(v) => set("about", { ...data.about, label: v })} placeholder="ABOUT US" />
          <Field label="大标题" value={data.about.heading} onChange={(v) => set("about", { ...data.about, heading: v })} />
        </FieldGrid>
        <Field label="副标题" value={data.about.subheading} onChange={(v) => set("about", { ...data.about, subheading: v })} />
        <Field label="正文小标题" value={data.about.bodyHeading} onChange={(v) => set("about", { ...data.about, bodyHeading: v })} />
        <div>
          <p style={{ fontSize: 12, color: MUTED, fontWeight: 600, margin: "0 0 8px" }}>正文段落</p>
          <ArrayEditor<string>
            items={data.about.paragraphs}
            onChange={(next) => set("about", { ...data.about, paragraphs: next })}
            makeNew={() => ""}
            addLabel="新增段落"
            itemLabel={(i) => `段落 ${i + 1}`}
            renderItem={(it, idx) => (
              <TextArea
                label=""
                value={it}
                rows={2}
                onChange={(v) => {
                  const next = data.about.paragraphs.slice();
                  next[idx] = v;
                  set("about", { ...data.about, paragraphs: next });
                }}
              />
            )}
          />
        </div>
        <div>
          <p style={{ fontSize: 12, color: MUTED, fontWeight: 600, margin: "0 0 8px" }}>特性卡（4 个为佳）</p>
          <ArrayEditor<AboutFeature>
            items={data.about.features}
            onChange={(next) => set("about", { ...data.about, features: next })}
            makeNew={() => ({ icon: "✨", tone: "blue", title: "", desc: "" })}
            addLabel="新增特性"
            itemLabel={(i) => `特性 ${i + 1}`}
            renderItem={(it, _i, patch) => (
              <>
                <FieldGrid cols={3}>
                  <Field label="图标 emoji" value={it.icon} onChange={(v) => patch({ icon: v })} placeholder="🎯" />
                  <ToneSelect value={it.tone} onChange={(v) => patch({ tone: v })} />
                  <Field label="标题" value={it.title} onChange={(v) => patch({ title: v })} />
                </FieldGrid>
                <Field label="描述" value={it.desc} onChange={(v) => patch({ desc: v })} />
              </>
            )}
          />
        </div>
        <FieldGrid cols={2}>
          <Field label="右侧视觉图标 emoji" value={data.about.visualIcon} onChange={(v) => set("about", { ...data.about, visualIcon: v })} placeholder="🚀" />
          <Field label="右侧视觉标题" value={data.about.visualTitle} onChange={(v) => set("about", { ...data.about, visualTitle: v })} />
        </FieldGrid>
        <Field label="右侧视觉描述" value={data.about.visualDesc} onChange={(v) => set("about", { ...data.about, visualDesc: v })} />
        <TagsEditor
          label="右侧视觉标签"
          tags={data.about.visualTags}
          onChange={(next) => set("about", { ...data.about, visualTags: next })}
        />
      </Section>

      {/* ── Products ───────────────────────────────────────────────────────── */}
      <Section title="产品卡 Products" desc="两大产品入口卡。每张卡可设主题配色、图标、文案、指标、标签与跳转地址。">
        <FieldGrid>
          <Field label="小标签" value={data.products.label} onChange={(v) => set("products", { ...data.products, label: v })} />
          <Field label="大标题" value={data.products.heading} onChange={(v) => set("products", { ...data.products, heading: v })} />
        </FieldGrid>
        <Field label="副标题" value={data.products.subheading} onChange={(v) => set("products", { ...data.products, subheading: v })} />
        <ArrayEditor<Product>
          items={data.products.items}
          onChange={(next) => set("products", { ...data.products, items: next })}
          makeNew={() => ({ theme: "szyq", icon: "🤖", name: "", subtitle: "", desc: "", metrics: [], tags: [], ctaLabel: "进入 →", href: "" })}
          addLabel="新增产品卡"
          itemLabel={(i) => `产品卡 ${i + 1}`}
          renderItem={(it, _i, patch) => (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <FieldGrid cols={3}>
                <ThemeSelect value={it.theme} onChange={(v) => patch({ theme: v })} />
                <Field label="图标 emoji" value={it.icon} onChange={(v) => patch({ icon: v })} />
                <Field label="名称" value={it.name} onChange={(v) => patch({ name: v })} />
              </FieldGrid>
              <Field label="副标题" value={it.subtitle} onChange={(v) => patch({ subtitle: v })} />
              <TextArea label="描述" value={it.desc} onChange={(v) => patch({ desc: v })} rows={3} />
              <FieldGrid>
                <Field label="按钮文案" value={it.ctaLabel} onChange={(v) => patch({ ctaLabel: v })} />
                <Field label="跳转地址 (http/https)" value={it.href} onChange={(v) => patch({ href: v })} placeholder="https://…" />
              </FieldGrid>
              <MetricsEditor metrics={it.metrics} onChange={(m) => patch({ metrics: m })} />
              <TagsEditor label="标签" tags={it.tags} onChange={(t) => patch({ tags: t })} />
            </div>
          )}
        />
      </Section>

      {/* ── Solutions ──────────────────────────────────────────────────────── */}
      <Section title="解决方案 Solutions" desc="解决方案卡片网格 —— 一键增删任意数量。">
        <FieldGrid>
          <Field label="小标签" value={data.solutions.label} onChange={(v) => set("solutions", { ...data.solutions, label: v })} />
          <Field label="大标题" value={data.solutions.heading} onChange={(v) => set("solutions", { ...data.solutions, heading: v })} />
        </FieldGrid>
        <Field label="副标题" value={data.solutions.subheading} onChange={(v) => set("solutions", { ...data.solutions, subheading: v })} />
        <ArrayEditor<Solution>
          items={data.solutions.items}
          onChange={(next) => set("solutions", { ...data.solutions, items: next })}
          makeNew={() => ({ icon: "🧩", title: "", target: "", desc: "", tools: "" })}
          addLabel="新增方案"
          itemLabel={(i) => `方案 ${i + 1}`}
          renderItem={(it, _i, patch) => (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <FieldGrid cols={3}>
                <Field label="图标 emoji" value={it.icon} onChange={(v) => patch({ icon: v })} />
                <Field label="标题" value={it.title} onChange={(v) => patch({ title: v })} />
                <Field label="目标人群" value={it.target} onChange={(v) => patch({ target: v })} />
              </FieldGrid>
              <TextArea label="描述" value={it.desc} onChange={(v) => patch({ desc: v })} rows={2} />
              <Field label="工具 / 说明" value={it.tools} onChange={(v) => patch({ tools: v })} />
            </div>
          )}
        />
      </Section>

      {/* ── Testimonials / 案例 ────────────────────────────────────────────── */}
      <Section title="客户评价 / 案例 Testimonials" desc="一键增加案例：每条含评分、引述、头像首字、名称、角色。">
        <FieldGrid>
          <Field label="小标签" value={data.testimonials.label} onChange={(v) => set("testimonials", { ...data.testimonials, label: v })} />
          <Field label="大标题" value={data.testimonials.heading} onChange={(v) => set("testimonials", { ...data.testimonials, heading: v })} />
        </FieldGrid>
        <Field label="副标题" value={data.testimonials.subheading} onChange={(v) => set("testimonials", { ...data.testimonials, subheading: v })} />
        <ArrayEditor<Testimonial>
          items={data.testimonials.items}
          onChange={(next) => set("testimonials", { ...data.testimonials, items: next })}
          makeNew={() => ({ stars: 5, quote: "", avatar: "新", name: "", role: "" })}
          addLabel="新增案例"
          itemLabel={(i) => `案例 ${i + 1}`}
          renderItem={(it, _i, patch) => (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <TextArea label="引述 (quote)" value={it.quote} onChange={(v) => patch({ quote: v })} rows={2} />
              <FieldGrid cols={3}>
                <StarsSelect value={it.stars} onChange={(v) => patch({ stars: v })} />
                <Field label="头像首字" value={it.avatar} onChange={(v) => patch({ avatar: v.slice(0, 2) })} placeholder="女" />
                <Field label="名称" value={it.name} onChange={(v) => patch({ name: v })} />
              </FieldGrid>
              <Field label="角色 / 来源" value={it.role} onChange={(v) => patch({ role: v })} placeholder="SZYQ AI 用户" />
            </div>
          )}
        />
      </Section>

      {/* ── CTA ────────────────────────────────────────────────────────────── */}
      <Section title="行动号召 CTA" desc="底部转化区：标题、副标题、两个产品按钮。">
        <Field label="标题" value={data.cta.heading} onChange={(v) => set("cta", { ...data.cta, heading: v })} />
        <Field label="副标题" value={data.cta.sub} onChange={(v) => set("cta", { ...data.cta, sub: v })} />
        <FieldGrid>
          <Field label="GEO 按钮文案" value={data.cta.geoLabel} onChange={(v) => set("cta", { ...data.cta, geoLabel: v })} />
          <Field label="GEO 跳转地址" value={data.cta.geoHref} onChange={(v) => set("cta", { ...data.cta, geoHref: v })} placeholder="https://…" />
        </FieldGrid>
        <FieldGrid>
          <Field label="SZYQ 按钮文案" value={data.cta.szyqLabel} onChange={(v) => set("cta", { ...data.cta, szyqLabel: v })} />
          <Field label="SZYQ 跳转地址" value={data.cta.szyqHref} onChange={(v) => set("cta", { ...data.cta, szyqHref: v })} placeholder="https://…" />
        </FieldGrid>
      </Section>

      {/* ── Footer ─────────────────────────────────────────────────────────── */}
      <Section title="页脚 Footer" desc="页脚品牌语、链接分栏、版权与备案号。">
        <TextArea label="品牌简介（支持换行）" value={data.footer.brandTagline} onChange={(v) => set("footer", { ...data.footer, brandTagline: v })} rows={2} />
        <div>
          <p style={{ fontSize: 12, color: MUTED, fontWeight: 600, margin: "0 0 8px" }}>链接分栏</p>
          <ArrayEditor<FooterColumn>
            items={data.footer.columns}
            onChange={(next) => set("footer", { ...data.footer, columns: next })}
            makeNew={() => ({ title: "新栏目", links: [] })}
            addLabel="新增分栏"
            itemLabel={(i) => `分栏 ${i + 1}`}
            renderItem={(col, idx, patchCol) => (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <Field label="栏目标题" value={col.title} onChange={(v) => patchCol({ title: v })} />
                <div style={{ paddingLeft: 8, borderLeft: BORDER }}>
                  <ArrayEditor
                    items={col.links}
                    onChange={(links) => {
                      const next = data.footer.columns.slice();
                      next[idx] = { ...next[idx], links };
                      set("footer", { ...data.footer, columns: next });
                    }}
                    makeNew={() => ({ label: "", target: "about" })}
                    addLabel="新增链接"
                    itemLabel={(j) => `链接 ${j + 1}`}
                    renderItem={(lk, _j, patchLk) => (
                      <FieldGrid>
                        <Field label="文字" value={lk.label} onChange={(v) => patchLk({ label: v })} />
                        <Field label="target" value={lk.target} onChange={(v) => patchLk({ target: v })} placeholder="about / https://…" />
                      </FieldGrid>
                    )}
                  />
                </div>
              </div>
            )}
          />
        </div>
        <FieldGrid>
          <Field label="版权信息" value={data.footer.copyright} onChange={(v) => set("footer", { ...data.footer, copyright: v })} />
          <Field label="ICP 备案号" value={data.footer.icp} onChange={(v) => set("footer", { ...data.footer, icp: v })} />
        </FieldGrid>
      </Section>

      {/* ── Footer Templates ───────────────────────────────────────────────── */}
      <Section
        title="页脚模板 Footer Templates"
        desc="可配置的页脚文本/链接条目。每条选「跳转方式」与「内容来源」：链接填地址，富文本则用下方编辑器撰写。page/新窗口的富文本会生成路由 /official/page/<slug>。"
      >
        <Field
          label="栏目标题"
          value={data.footerTemplates.title}
          onChange={(v) => set("footerTemplates", { ...data.footerTemplates, title: v })}
          placeholder="更多信息"
        />
        <ArrayEditor<FooterTemplateItem>
          items={data.footerTemplates.items}
          onChange={(next) => set("footerTemplates", { ...data.footerTemplates, items: next })}
          makeNew={() => ({ label: "", openMode: "newtab", source: "link", url: "", html: "", slug: "" })}
          addLabel="新增页脚项"
          itemLabel={(i) => `页脚项 ${i + 1}`}
          renderItem={(it, _i, patch) => (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <FieldGrid cols={3}>
                <Field
                  label="显示文字"
                  value={it.label}
                  onChange={(v) => {
                    // 文字变化时，若 slug 为空则自动从 label 派生（用户仍可覆盖）。
                    const p: Partial<FooterTemplateItem> = { label: v };
                    if (!it.slug) p.slug = slugify(v);
                    patch(p);
                  }}
                  placeholder="关于公司"
                />
                <OpenModeSelect value={it.openMode} onChange={(v) => patch({ openMode: v })} />
                <SourceSelect value={it.source} onChange={(v) => patch({ source: v })} />
              </FieldGrid>

              {it.source === "link" ? (
                <Field
                  label="链接地址 (URL / 站内路径)"
                  value={it.url}
                  onChange={(v) => patch({ url: v })}
                  placeholder="https://… 或 /chenyu-geo.html"
                />
              ) : (
                <>
                  <RichTextEditor value={it.html} onChange={(html) => patch({ html })} />
                  <Field
                    label="路由 slug (小写字母/数字/连字符)"
                    value={it.slug}
                    onChange={(v) => patch({ slug: slugify(v) })}
                    placeholder="about-company"
                    hint="用于 page/新窗口富文本的路由 /official/page/<slug>，可由文字自动生成，也可手动覆盖。"
                  />
                </>
              )}
            </div>
          )}
        />
      </Section>

      {/* 底部保存栏（长表单 sticky） */}
      <div
        style={{
          position: "sticky", bottom: 0, marginTop: 8,
          padding: "14px 0", background: `linear-gradient(transparent, ${BG} 40%)`,
          display: "flex", justifyContent: "flex-end", gap: 12,
        }}
      >
        <Button variant="ghost" onClick={load} disabled={saving}>放弃修改</Button>
        <Button onClick={save} disabled={saving || !dirty}>
          {saving ? "保存中…" : dirty ? "保存修改" : "已保存"}
        </Button>
      </div>

      <Toast msg={toast.msg} kind={toast.kind} />
    </>
  );
}

// ── 小型选择器 ────────────────────────────────────────────────────────────────

function selectStyle(): React.CSSProperties {
  return {
    padding: "9px 12px", borderRadius: 9, background: BG, border: BORDER,
    color: "#fff", fontSize: 13, fontFamily: FONT, outline: "none",
  };
}

function ToneSelect({ value, onChange }: { value: AboutFeature["tone"]; onChange: (v: AboutFeature["tone"]) => void }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={{ fontSize: 12, color: MUTED, fontWeight: 600 }}>配色</span>
      <select value={value} onChange={(e) => onChange(e.target.value as AboutFeature["tone"])} style={selectStyle()}>
        <option value="blue">蓝</option>
        <option value="purple">紫</option>
        <option value="teal">青</option>
        <option value="dark">灰</option>
      </select>
    </label>
  );
}

function ThemeSelect({ value, onChange }: { value: Product["theme"]; onChange: (v: Product["theme"]) => void }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={{ fontSize: 12, color: MUTED, fontWeight: 600 }}>主题配色</span>
      <select value={value} onChange={(e) => onChange(e.target.value as Product["theme"])} style={selectStyle()}>
        <option value="szyq">SZYQ 紫</option>
        <option value="geo">GEO 蓝</option>
      </select>
    </label>
  );
}

// slug 规整：小写、非 [a-z0-9] 转连字符、合并/去掉首尾连字符。
function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function OpenModeSelect({ value, onChange }: { value: FooterTemplateItem["openMode"]; onChange: (v: FooterTemplateItem["openMode"]) => void }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={{ fontSize: 12, color: MUTED, fontWeight: 600 }}>跳转方式</span>
      <select value={value} onChange={(e) => onChange(e.target.value as FooterTemplateItem["openMode"])} style={selectStyle()}>
        <option value="newtab">新窗口</option>
        <option value="modal">弹窗</option>
        <option value="page">当前页面（带返回）</option>
      </select>
    </label>
  );
}

function SourceSelect({ value, onChange }: { value: FooterTemplateItem["source"]; onChange: (v: FooterTemplateItem["source"]) => void }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={{ fontSize: 12, color: MUTED, fontWeight: 600 }}>内容来源</span>
      <select value={value} onChange={(e) => onChange(e.target.value as FooterTemplateItem["source"])} style={selectStyle()}>
        <option value="link">填写链接地址</option>
        <option value="richtext">富文本编辑</option>
      </select>
    </label>
  );
}

function StarsSelect({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={{ fontSize: 12, color: MUTED, fontWeight: 600 }}>评分</span>
      <select value={value} onChange={(e) => onChange(Number(e.target.value))} style={selectStyle()}>
        {[5, 4, 3, 2, 1].map((n) => (
          <option key={n} value={n}>{"★".repeat(n)} ({n})</option>
        ))}
      </select>
    </label>
  );
}

// 指标编辑器（产品卡内嵌的小数组）。
function MetricsEditor({ metrics, onChange }: { metrics: Product["metrics"]; onChange: (m: Product["metrics"]) => void }) {
  return (
    <div>
      <p style={{ fontSize: 12, color: MUTED, fontWeight: 600, margin: "0 0 8px" }}>指标</p>
      <ArrayEditor
        items={metrics}
        onChange={onChange}
        makeNew={() => ({ val: "", label: "" })}
        addLabel="新增指标"
        itemLabel={(i) => `指标 ${i + 1}`}
        renderItem={(m, _i, patch) => (
          <FieldGrid>
            <Field label="数值" value={m.val} onChange={(v) => patch({ val: v })} placeholder="30s" />
            <Field label="说明" value={m.label} onChange={(v) => patch({ label: v })} placeholder="极速生成" />
          </FieldGrid>
        )}
      />
    </div>
  );
}

// 标签编辑器：逗号 / 回车分隔的简单标签输入（紧凑，适合 tags 数组）。
function TagsEditor({ label, tags, onChange }: { label: string; tags: string[]; onChange: (t: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const v = draft.trim();
    if (!v) return;
    onChange([...tags, v]);
    setDraft("");
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <span style={{ fontSize: 12, color: MUTED, fontWeight: 600 }}>{label}</span>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {tags.map((t, i) => (
          <span
            key={i}
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              padding: "5px 10px", borderRadius: 999, fontSize: 12,
              background: "rgba(107,78,255,0.16)", color: PURPLE_LITE, fontWeight: 600,
            }}
          >
            {t}
            <button
              onClick={() => onChange(tags.filter((_, j) => j !== i))}
              style={{ background: "none", border: "none", color: PURPLE_LITE, cursor: "pointer", fontSize: 13, lineHeight: 1 }}
              aria-label="删除标签"
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          placeholder="输入标签后回车"
          style={{ ...selectStyle(), flex: 1 }}
        />
        <Button small variant="ghost" onClick={add}>添加</Button>
      </div>
    </div>
  );
}
