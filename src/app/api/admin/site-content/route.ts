import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { writeAudit } from "@/lib/admin-audit";
import { getSiteContent, saveSiteContent } from "@/lib/site-content-store";
import { DEFAULT_SITE_CONTENT, type SiteContent, type FooterTemplateItem } from "@/lib/site-content";

// 后台「官网内容」编辑器读写端点。/api/admin/* 已由 proxy.ts 在边缘拦截，
// 每个 handler 仍调 requireAdmin() 服务端复核（防御纵深）。

// GET /api/admin/site-content — 编辑器载入当前配置（缺失则种子默认）。
export async function GET(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const content = await getSiteContent();
    return NextResponse.json({ content });
  } catch (err) {
    console.error("[admin/site-content] GET failed:", String(err));
    // 仍回种子默认，让编辑器可用。
    return NextResponse.json({ content: DEFAULT_SITE_CONTENT });
  }
}

// 仅允许 http/https（上传产物为 fal CDN url）；其余一律剔除，避免存入 javascript:/data: 等。
function safeUrl(u: unknown): string {
  if (typeof u !== "string") return "";
  const s = u.trim();
  if (!s) return "";
  return /^https?:\/\//i.test(s) ? s : "";
}

// 服务端规整整份配置：用默认值兜底每个 section，保证写入的是结构完整、类型正确的对象。
// 编辑器是结构化表单，但仍在服务端校验/裁剪一遍（不信任客户端）。
function sanitize(input: unknown): SiteContent {
  const d = DEFAULT_SITE_CONTENT;
  const b = (input ?? {}) as Partial<SiteContent>;

  const str = (v: unknown, fb: string): string => (typeof v === "string" ? v : fb);
  const arr = <T,>(v: unknown, fb: T[]): T[] => (Array.isArray(v) ? (v as T[]) : fb);

  // 规整单个页脚模板项：openMode / source 钳到允许的联合，slug 清成 [a-z0-9-]。
  const ftItem = (raw: unknown): FooterTemplateItem => {
    const p = (raw ?? {}) as Partial<FooterTemplateItem>;
    const openMode =
      p.openMode === "modal" || p.openMode === "page" ? p.openMode : "newtab";
    const source = p.source === "richtext" ? "richtext" : "link";
    const slug = str(p.slug, "")
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
    return {
      label: str(p.label, ""),
      openMode,
      source,
      url: str(p.url, ""),
      html: str(p.html, ""),
      slug,
    };
  };

  const logoIn = (b.logo ?? {}) as Partial<SiteContent["logo"]>;
  return {
    logo: {
      mode: logoIn.mode === "image" ? "image" : "svg",
      imageUrl: safeUrl(logoIn.imageUrl),
      brandText: str(logoIn.brandText, d.logo.brandText),
    },
    nav: { links: arr(b.nav?.links, d.nav.links) },
    hero: {
      badge: str(b.hero?.badge, d.hero.badge),
      titleLine1: str(b.hero?.titleLine1, d.hero.titleLine1),
      titleLine2: str(b.hero?.titleLine2, d.hero.titleLine2),
      sub: str(b.hero?.sub, d.hero.sub),
      ctaPrimaryLabel: str(b.hero?.ctaPrimaryLabel, d.hero.ctaPrimaryLabel),
      ctaSecondaryLabel: str(b.hero?.ctaSecondaryLabel, d.hero.ctaSecondaryLabel),
      stats: arr(b.hero?.stats, d.hero.stats),
    },
    about: {
      label: str(b.about?.label, d.about.label),
      heading: str(b.about?.heading, d.about.heading),
      subheading: str(b.about?.subheading, d.about.subheading),
      bodyHeading: str(b.about?.bodyHeading, d.about.bodyHeading),
      paragraphs: arr(b.about?.paragraphs, d.about.paragraphs),
      features: arr(b.about?.features, d.about.features),
      visualIcon: str(b.about?.visualIcon, d.about.visualIcon),
      visualTitle: str(b.about?.visualTitle, d.about.visualTitle),
      visualDesc: str(b.about?.visualDesc, d.about.visualDesc),
      visualTags: arr(b.about?.visualTags, d.about.visualTags),
    },
    products: {
      label: str(b.products?.label, d.products.label),
      heading: str(b.products?.heading, d.products.heading),
      subheading: str(b.products?.subheading, d.products.subheading),
      // 产品卡里的 href 也强制 http(s)。
      items: arr(b.products?.items, d.products.items).map((p) => ({
        ...p,
        href: safeUrl((p as SiteContent["products"]["items"][number]).href),
      })),
    },
    solutions: {
      label: str(b.solutions?.label, d.solutions.label),
      heading: str(b.solutions?.heading, d.solutions.heading),
      subheading: str(b.solutions?.subheading, d.solutions.subheading),
      items: arr(b.solutions?.items, d.solutions.items),
    },
    testimonials: {
      label: str(b.testimonials?.label, d.testimonials.label),
      heading: str(b.testimonials?.heading, d.testimonials.heading),
      subheading: str(b.testimonials?.subheading, d.testimonials.subheading),
      items: arr(b.testimonials?.items, d.testimonials.items),
    },
    cta: {
      heading: str(b.cta?.heading, d.cta.heading),
      sub: str(b.cta?.sub, d.cta.sub),
      geoLabel: str(b.cta?.geoLabel, d.cta.geoLabel),
      geoHref: safeUrl(b.cta?.geoHref) || d.cta.geoHref,
      szyqLabel: str(b.cta?.szyqLabel, d.cta.szyqLabel),
      szyqHref: safeUrl(b.cta?.szyqHref) || d.cta.szyqHref,
    },
    footer: {
      brandTagline: str(b.footer?.brandTagline, d.footer.brandTagline),
      columns: arr(b.footer?.columns, d.footer.columns),
      copyright: str(b.footer?.copyright, d.footer.copyright),
      icp: str(b.footer?.icp, d.footer.icp),
    },
    footerTemplates: {
      title: str(b.footerTemplates?.title, d.footerTemplates.title),
      // 缺字段则用默认整组；提供时逐项校验/裁剪。
      items: (b.footerTemplates?.items === undefined
        ? d.footerTemplates.items
        : arr<unknown>(b.footerTemplates.items, []).map(ftItem)),
    },
  };
}

// PUT /api/admin/site-content — 覆盖保存整份配置。
export async function PUT(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }

  // 兼容 { content: {...} } 或直接 {...}。
  const payload =
    body && typeof body === "object" && "content" in (body as Record<string, unknown>)
      ? (body as { content: unknown }).content
      : body;

  const clean = sanitize(payload);
  const ok = await saveSiteContent(clean);
  if (!ok) {
    return NextResponse.json(
      { error: "保存失败（请确认 0009_site_content 迁移已执行 / Supabase 可用）" },
      { status: 500 },
    );
  }

  await writeAudit("site-content-update", "site_content", "official", {
    logoMode: clean.logo.mode,
    products: clean.products.items.length,
    solutions: clean.solutions.items.length,
    testimonials: clean.testimonials.items.length,
    footerTemplates: clean.footerTemplates.items.length,
  });
  return NextResponse.json({ ok: true, content: clean });
}
