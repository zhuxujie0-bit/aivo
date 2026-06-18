// ── 富文本 HTML 清洗（server-safe，无依赖）─────────────────────────────────────
//
// 页脚模板的富文本由后台管理员撰写，但渲染给公开访客看（dangerouslySetInnerHTML）。
// 即便作者可信，仍在渲染前做一遍白名单清洗，防御 XSS（存储型/被篡改的 DB 内容）。
//
// 设计取向：保守的「允许列表」。只放行一小撮排版标签与 a[href]，其余标签整体剥离
// （保留其文本内容），并删除所有事件处理属性、style、以及 javascript:/data: 等危险 URL。
// 故意保持简单、零依赖、可在 Node/Edge 服务端运行（不依赖 DOM / window）。

// 允许保留的标签（小写）。其余标签的尖括号会被移除，内部文本保留。
const ALLOWED_TAGS = new Set([
  "p", "br", "strong", "b", "em", "i", "u",
  "h2", "h3", "h4",
  "ul", "ol", "li",
  "a", "span", "blockquote",
]);

// 每个标签允许保留的属性。未列出的标签 → 不允许任何属性。
const ALLOWED_ATTRS: Record<string, Set<string>> = {
  a: new Set(["href"]),
};

// 危险 URL 协议（href 值）。只允许 http/https/mailto/tel 及站内相对路径（/、#）。
function safeHref(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  // 站内绝对路径 / 锚点 → 放行。
  if (v.startsWith("/") || v.startsWith("#")) return v;
  // 显式安全协议 → 放行。
  if (/^(https?:|mailto:|tel:)/i.test(v)) return v;
  // 含协议分隔符但不在白名单（javascript:, data:, vbscript: …）→ 拒绝。
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return null;
  // 其余（裸相对路径）→ 放行。
  return v;
}

// 解析单个开始/自闭合标签的属性，按白名单重建。
function sanitizeAttrs(tag: string, attrText: string): string {
  const allowed = ALLOWED_ATTRS[tag];
  if (!allowed) return ""; // 该标签不允许任何属性
  let out = "";
  // 匹配 name="value" / name='value' / name=value / name
  const attrRe = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(attrText)) !== null) {
    const name = m[1].toLowerCase();
    if (!allowed.has(name)) continue;
    const rawVal = m[3] ?? m[4] ?? m[5] ?? "";
    if (name === "href") {
      const safe = safeHref(rawVal);
      if (safe === null) continue;
      out += ` href="${escapeAttr(safe)}"`;
    } else {
      out += ` ${name}="${escapeAttr(rawVal)}"`;
    }
  }
  return out;
}

// 转义属性值里的引号/尖括号，避免属性逃逸。
function escapeAttr(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * 清洗管理员撰写的富文本 HTML，返回仅含白名单标签/属性的安全 HTML 字符串。
 * - <script> / <style> 及其内容整体删除。
 * - 非白名单标签：剥离标签本身，保留其文本子节点。
 * - 白名单标签：仅保留白名单属性；href 仅放行安全协议/相对路径。
 * - 所有事件处理属性（onclick 等）与 style 一律被剔除（不在任何白名单内）。
 */
export function sanitizeHtml(input: unknown): string {
  if (typeof input !== "string" || !input) return "";
  let html = input;

  // 1) 先整体删除 <script>/<style>（含内容）及 HTML 注释。
  html = html.replace(/<!--[\s\S]*?-->/g, "");
  html = html.replace(/<\s*(script|style)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, "");
  // 残留未闭合的 <script>/<style> 起始标签也删掉。
  html = html.replace(/<\s*(script|style)\b[^>]*>/gi, "");

  // 2) 逐标签重写。匹配任意 <...> 标签；非标签文本原样保留。
  const tagRe = /<\/?\s*([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*)\/?\s*>/g;
  return html.replace(tagRe, (full, rawName: string, attrText: string) => {
    const name = rawName.toLowerCase();
    if (!ALLOWED_TAGS.has(name)) return ""; // 非白名单：剥离标签，保留内部文本
    const isClosing = /^<\s*\//.test(full);
    if (isClosing) return `</${name}>`;
    const isSelfClose = /\/\s*>$/.test(full) || name === "br";
    const attrs = sanitizeAttrs(name, attrText);
    return isSelfClose && name === "br" ? "<br/>" : `<${name}${attrs}>`;
  });
}
