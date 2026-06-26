"use client";

/**
 * LogoMark — official Engintel orange atom mark.
 * Renders the vector asset `public/brand/engintel-mark.svg` (fill #FD7413).
 * The mark is theme-independent (orange on both dark and light), so no
 * variant switch is needed. `size`-only signature is preserved so every
 * existing call site keeps working unchanged.
 */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="https://engintel-assets.oss-cn-beijing.aliyuncs.com/brand/engintel-mark.svg"
      width={size}
      height={size}
      alt="Engintel"
      draggable={false}
      style={{ display: "block", width: size, height: size }}
    />
  );
}

export function LogoWordmark({
  fontSize = 15,
  color = "#fff",
  letterSpacing = 1.5,
}: {
  fontSize?: number;
  color?: string;
  letterSpacing?: number;
}) {
  return (
    <span
      style={{
        fontSize,
        fontWeight: 800,
        color,
        letterSpacing,
        fontFamily: "'Inter', 'Noto Sans SC', system-ui, sans-serif",
      }}
    >
      Engintel
    </span>
  );
}

export function Logo({
  size = 32,
  fontSize = 15,
  color = "#fff",
  gap = 10,
}: {
  size?: number;
  fontSize?: number;
  color?: string;
  gap?: number;
}) {
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap }}>
      <LogoMark size={size} />
      <LogoWordmark fontSize={fontSize} color={color} />
    </div>
  );
}
