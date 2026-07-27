# AIVOYA 官网导航入口设计

## 目标

在 `https://www.szyqai.com` 官网顶部导航中，把 AIVOYA 作为独立产品入口，插入在「关于我们」和「宸域GEO · AI搜索优化」之间。

## 最终文案与链接

| 项目 | 确定内容 |
| --- | --- |
| 导航文案 | `AIVOYA · 内容出海获客` |
| 目标链接 | `https://aivoya.szyqai.com/` |
| 打开方式 | 新标签页；复用官网现有外链行为。 |
| 桌面顺序 | 关于我们 → AIVOYA · 内容出海获客 → 宸域GEO · AI搜索优化 → AIGC & 数字人 · 电商内容生成 → AI赋能方案 → 客户评价 |
| 移动端顺序 | 与桌面端完全一致。 |

## 实现边界

- 只修改 `src/lib/site-content.ts` 中 `DEFAULT_SITE_CONTENT.nav.links` 的数据顺序与内容。
- 官网首页和 `/official/about` 都从这份配置读取导航，因此会同步生效。
- `OfficialNav` 已将 `https` 目标以新标签页打开；不改动导航组件、样式、产品卡片、页脚或其它官网内容。
- 官网内容已改为代码内置驱动，不读取 `site_content` 数据库；本改动发布后即为唯一内容来源。

## 验收

1. 桌面导航中，新入口显示在「关于我们」与「宸域GEO」之间。
2. 移动菜单中顺序相同。
3. 点击入口打开 `https://aivoya.szyqai.com/`，原官网标签页保留。
4. 现有导航、锚点滚动和其它外链不变。

## 验证方式

- 运行 TypeScript 检查与生产构建。
- 在本地 `/official` 及 `/official/about` 检查桌面导航；缩窄视口检查移动菜单。
- 检查配置数组中 AIVOYA 的相邻顺序和目标 URL。
