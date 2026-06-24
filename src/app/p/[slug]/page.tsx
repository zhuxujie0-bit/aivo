import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DocPage, DocSection } from "@/components/DocPage";
import { getMarketingPage, MARKETING_PAGES } from "@/lib/marketing-pages";

// Public marketing pages linked from the homepage footer (关于我们 / 隐私政策 …).
// Lives outside /agent so a logged-out visitor can reach it — the proxy
// login-gates /agent, the footer is public. Content comes from the shared
// dictionary; rendering reuses the in-app DocPage / DocSection shell.

export function generateStaticParams() {
  return Object.keys(MARKETING_PAGES).map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const page = getMarketingPage(slug);
  if (!page) return { title: "未找到页面 · AIVO" };
  return {
    title: `${page.titleZh} · AIVO`,
    description: page.sections[0]?.body?.slice(0, 120),
  };
}

export default async function MarketingPageRoute({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const page = getMarketingPage(slug);
  if (!page) notFound();

  // Public marketing page → always LIGHT, even for a logged-in visitor whose
  // global theme is dark (the /agent app defaults dark). DocPage itself is themed
  // via CSS vars, so this data-theme="light" wrapper pins it light.
  return (
    <div data-theme="light">
      <DocPage title={page.titleZh} subtitle={page.titleEn} backHref="/">
        {page.sections.map((section, i) => (
          <DocSection key={i} heading={section.heading} body={section.body} />
        ))}
      </DocPage>
    </div>
  );
}
