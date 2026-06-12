// Minimal zero-dependency ZIP writer (STORE mode — no compression).
//
// Canvas export bundles already-compressed images (JPEG/PNG/WebP), so DEFLATE
// would buy almost nothing. Store mode keeps this dependency-free (no jszip /
// archiver, no Vercel build surface) while producing a 100% standard .zip that
// every OS unzips natively.

// CRC-32 (IEEE 802.3) — table built once at module load.
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// MS-DOS time/date constants (fixed timestamp — Date.now() is intentionally
// avoided so output is deterministic; 1980-01-01 00:00:00 is the ZIP epoch).
const DOS_TIME = 0;
const DOS_DATE = 0x0021; // (1980-1980)<<9 | 1<<5 | 1
// General-purpose flag bit 11 = filenames are UTF-8. Without it, unzip mojibakes
// non-ASCII names (e.g. 图层-01.jpg) even though the bytes are already UTF-8.
const FLAG_UTF8 = 0x0800;

interface ZipEntry {
  name: string;
  data: Uint8Array;
  crc: number;
  offset: number;
}

/**
 * Build a STORE-mode ZIP archive from a list of named byte blobs.
 * @returns the complete .zip file as a single Uint8Array.
 */
export function makeZip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const entries: ZipEntry[] = [];
  let offset = 0;

  // ── Local file headers + data ──
  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const crc = crc32(f.data);
    const size = f.data.length;

    const header = new Uint8Array(30 + nameBytes.length);
    const dv = new DataView(header.buffer);
    dv.setUint32(0, 0x04034b50, true);      // local file header signature
    dv.setUint16(4, 20, true);              // version needed
    dv.setUint16(6, FLAG_UTF8, true);       // flags (UTF-8 names)
    dv.setUint16(8, 0, true);               // compression = 0 (store)
    dv.setUint16(10, DOS_TIME, true);
    dv.setUint16(12, DOS_DATE, true);
    dv.setUint32(14, crc, true);            // crc-32
    dv.setUint32(18, size, true);           // compressed size
    dv.setUint32(22, size, true);           // uncompressed size
    dv.setUint16(26, nameBytes.length, true);
    dv.setUint16(28, 0, true);              // extra field length
    header.set(nameBytes, 30);

    entries.push({ name: f.name, data: f.data, crc, offset });
    chunks.push(header, f.data);
    offset += header.length + size;
  }

  // ── Central directory ──
  const central: Uint8Array[] = [];
  let centralSize = 0;
  for (const e of entries) {
    const nameBytes = enc.encode(e.name);
    const size = e.data.length;
    const rec = new Uint8Array(46 + nameBytes.length);
    const dv = new DataView(rec.buffer);
    dv.setUint32(0, 0x02014b50, true);      // central dir signature
    dv.setUint16(4, 20, true);              // version made by
    dv.setUint16(6, 20, true);              // version needed
    dv.setUint16(8, FLAG_UTF8, true);       // flags (UTF-8 names)
    dv.setUint16(10, 0, true);              // compression
    dv.setUint16(12, DOS_TIME, true);
    dv.setUint16(14, DOS_DATE, true);
    dv.setUint32(16, e.crc, true);
    dv.setUint32(20, size, true);
    dv.setUint32(24, size, true);
    dv.setUint16(28, nameBytes.length, true);
    dv.setUint16(30, 0, true);              // extra length
    dv.setUint16(32, 0, true);              // comment length
    dv.setUint16(34, 0, true);              // disk number
    dv.setUint16(36, 0, true);              // internal attrs
    dv.setUint32(38, 0, true);              // external attrs
    dv.setUint32(42, e.offset, true);       // local header offset
    rec.set(nameBytes, 46);
    central.push(rec);
    centralSize += rec.length;
  }

  // ── End of central directory ──
  const eocd = new Uint8Array(22);
  const edv = new DataView(eocd.buffer);
  edv.setUint32(0, 0x06054b50, true);
  edv.setUint16(4, 0, true);                // disk number
  edv.setUint16(6, 0, true);                // central dir start disk
  edv.setUint16(8, entries.length, true);   // entries on this disk
  edv.setUint16(10, entries.length, true);  // total entries
  edv.setUint32(12, centralSize, true);     // central dir size
  edv.setUint32(16, offset, true);          // central dir offset
  edv.setUint16(20, 0, true);               // comment length

  // ── Concatenate ──
  const total = offset + centralSize + eocd.length;
  const out = new Uint8Array(total);
  let p = 0;
  for (const c of chunks) { out.set(c, p); p += c.length; }
  for (const c of central) { out.set(c, p); p += c.length; }
  out.set(eocd, p);
  return out;
}
