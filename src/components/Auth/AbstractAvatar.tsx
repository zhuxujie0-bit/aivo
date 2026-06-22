"use client";

/**
 * AbstractAvatar — deterministic, abstract identicon for ENGINTEL users.
 *
 * Same seed → same avatar, always. Pure frontend, no randomness, no network.
 * 2–3 layered soft geometric shapes on the `#1a1a2e` card base, filled with
 * tones from a curated on-brand purple/violet/indigo palette (never leaves the
 * purple family). Renders as inline SVG sized to its container so it scales
 * cleanly from 36px (sidebar) to 80px (account page).
 *
 * This is the single source of truth for the generated fallback avatar; all
 * call sites (Sidebar, userCenter, UserAvatar) import from here.
 */

// ── Brand-locked palette (purple/violet/indigo only) ───────────────────────
// Literal (not var()) — this feeds an SVG <rect fill={BASE}>, where CSS var()
// does not resolve. Matches --et-surface.
const BASE = "#121214";
// Blue-purple (琉璃) identity palette — indigo/violet family.
const PALETTE = ["#6366f1", "#818cf8", "#8f7cff", "#a78bfa", "#5b63f0", "#7c8cff"];

/** djb2 string hash → unsigned 32-bit int. Deterministic, no deps. */
function hashSeed(input: string): number {
  let h = 5381;
  for (let i = 0; i < input.length; i++) {
    h = (((h << 5) + h) ^ input.charCodeAt(i)) >>> 0;
  }
  return h >>> 0;
}

/** Resolve the avatar seed: phone → nickname → "U". */
export function avatarSeed(phone?: string, nickname?: string): string {
  const p = phone?.trim();
  if (p) return p;
  const n = nickname?.trim();
  if (n) return n;
  return "U";
}

interface AbstractAvatarProps {
  /** Stable per-user seed (use `avatarSeed(phone, nickname)`). */
  seed: string;
  /** aria-label / title text for the rendered SVG. */
  title?: string;
}

export default function AbstractAvatar({ seed, title }: AbstractAvatarProps) {
  const s = seed && seed.length ? seed : "U";
  const h = hashSeed(s);

  // Two distinct palette tones. offset ∈ [1,5] guarantees i2 !== i1.
  const i1 = h % PALETTE.length;
  const offset = 1 + ((h >> 8) % (PALETTE.length - 1));
  const i2 = (i1 + offset) % PALETTE.length;
  const c1 = PALETTE[i1];
  const c2 = PALETTE[i2];

  // Spread hash bits into shape parameters. Map a byte to a [min,max] range.
  const byte = (shift: number) => (h >> shift) & 0xff;
  const span = (b: number, min: number, max: number) => min + (b / 255) * (max - min);

  // Shape A — large primary blob (c1)
  const ax = span(byte(0), 22, 52);
  const ay = span(byte(4), 22, 52);
  const ar = span(byte(8), 40, 50);

  // Shape B — secondary blob (c2), opposite-ish quadrant
  const bx = span(byte(12), 52, 82);
  const by = span(byte(16), 52, 82);
  const br = span(byte(20), 30, 42);

  // Shape C — small rotated rounded square accent (lighter tone)
  const cx = span(byte(24), 30, 70);
  const cy = span(byte(2), 30, 70);
  const csize = span(byte(6), 16, 26);
  const crot = span(byte(10), 0, 90);
  const accent = PALETTE[(i1 + 3) % PALETTE.length];

  return (
    <svg
      viewBox="0 0 100 100"
      width="100%"
      height="100%"
      role="img"
      aria-label={title || "用户头像"}
      style={{ display: "block", borderRadius: "50%" }}
    >
      <rect width="100" height="100" fill={BASE} />
      <circle cx={ax} cy={ay} r={ar} fill={c1} opacity={0.95} />
      <circle cx={bx} cy={by} r={br} fill={c2} opacity={0.8} />
      <rect
        x={cx - csize / 2}
        y={cy - csize / 2}
        width={csize}
        height={csize}
        rx={csize * 0.32}
        fill={accent}
        opacity={0.55}
        transform={`rotate(${crot} ${cx} ${cy})`}
      />
    </svg>
  );
}
