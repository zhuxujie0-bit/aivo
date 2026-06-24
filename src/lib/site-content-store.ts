// ── 官网内容（代码内置驱动，不再读写 DB）─────────────────────────────────────────
//
// 官网 /official 的内容已改为由代码内置维护：单一事实来源是
// src/lib/site-content.ts 的 DEFAULT_SITE_CONTENT。团队直接改代码 / 提 PR 即改官网。
//
// 配套：后台「官网内容」编辑器与 /api/admin/site-content、/api/site-content 均已停用，
// site_content 表不再被读写。原 pg 读写实现（getSiteContent 查表 + saveSiteContent upsert
// + mergeWithDefaults）见 git 历史；如需恢复 DB 化，revert 停用本功能的提交即可。
import { DEFAULT_SITE_CONTENT, type SiteContent } from "@/lib/site-content";

/** 官网内容 = 代码内置（不读 DB）。/official 服务端组件走这里。 */
export async function getSiteContent(): Promise<SiteContent> {
  return DEFAULT_SITE_CONTENT;
}
