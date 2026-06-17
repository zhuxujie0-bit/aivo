import type { SiteLogo } from "@/lib/site-content";

// 官网标志：mode==='image' 用上传图片，否则用内置渐变 SVG。后接品牌文字。
// 复用于导航与页脚（size 控制 SVG/图片高度）。
export function LogoMark({ logo, size = 28 }: { logo: SiteLogo; size?: number }) {
  return (
    <>
      {logo.mode === "image" && logo.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- fal CDN 任意尺寸，无需 next/image 优化
        <img src={logo.imageUrl} alt={logo.brandText || "logo"} style={{ height: size }} />
      ) : (
        <BrandSvg size={size} />
      )}
      {logo.brandText}
    </>
  );
}

function BrandSvg({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden>
      <rect width="28" height="28" rx="7" fill="url(#official-lg)" />
      <path
        d="M8 14.5L12 10.5L16 14.5L20 10.5"
        stroke="#fff"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M8 18.5L12 14.5L16 18.5L20 14.5"
        stroke="rgba(255,255,255,.5)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <defs>
        <linearGradient id="official-lg" x1="0" y1="0" x2="28" y2="28">
          <stop stopColor="#4f8bff" />
          <stop offset="1" stopColor="#6c63ff" />
        </linearGradient>
      </defs>
    </svg>
  );
}
