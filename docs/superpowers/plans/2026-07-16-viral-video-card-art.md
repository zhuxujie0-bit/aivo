# 爆款视频复刻卡片图 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用一张全身真人舞蹈动作图替换 AI 工具箱“爆款视频复刻”卡片现有的紫色服装局部图。

**Architecture:** 生成一张项目内静态图片并放入 `public/tool-demos`，工具箱卡片只改图片 URL。通过回归测试同时检查本地图片存在、卡片使用本地路径以及原跳转地址保持不变。

**Tech Stack:** Next.js、React、Node.js test runner、项目静态资源目录

## Global Constraints

- 主体必须是正在舞蹈的全身真人，四肢和动作幅度完整可见。
- 人物居中偏右，左下区域保持简洁，供标题与描述叠加。
- 使用深蓝紫色舞台环境和方向性轮廓光。
- 图片内不得包含文字、Logo、水印或品牌元素。
- 保留原卡片标题、描述、New 标签、悬停动画和 `/agent/aiTool/viral-video` 跳转。

---

### Task 1: 替换爆款视频复刻卡片素材

**Files:**
- Create: `public/tool-demos/viral-video-motion.jpg`
- Modify: `src/app/agent/aiTool/page.tsx`
- Modify: `tests/viral-video-remake-regression.test.mjs`

**Interfaces:**
- Consumes: Next.js `public` 静态资源映射规则。
- Produces: `/tool-demos/viral-video-motion.jpg` 卡片图片路径。

- [ ] **Step 1: 写入失败的回归断言**

在现有工具箱入口测试中增加：

```js
assert.match(toolbox, /image:\s*"\/tool-demos\/viral-video-motion\.jpg"/);
assert.equal(
  existsSync(path.join(ROOT, "public/tool-demos/viral-video-motion.jpg")),
  true,
);
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `node --test tests/viral-video-remake-regression.test.mjs`

Expected: FAIL，原因是图片文件和新路径尚不存在。

- [ ] **Step 3: 生成并保存卡片图**

使用内置图片生成工具创建一张无文字的写实舞蹈画面：全身人物居中偏右，动作清晰，深蓝紫舞台和轮廓光，左下留白。将最终图片保存为：

```text
public/tool-demos/viral-video-motion.jpg
```

- [ ] **Step 4: 替换工具箱卡片图片路径**

将“爆款视频复刻”卡片中的图片字段改为：

```ts
image: "/tool-demos/viral-video-motion.jpg"
```

不修改该卡片的其他字段。

- [ ] **Step 5: 运行聚焦测试和类型检查**

Run: `node --test tests/viral-video-remake-regression.test.mjs`

Expected: PASS。

Run: `npx tsc --noEmit`

Expected: exit code 0。

- [ ] **Step 6: 提交素材与引用变更**

```bash
git add public/tool-demos/viral-video-motion.jpg src/app/agent/aiTool/page.tsx tests/viral-video-remake-regression.test.mjs
git commit -m "feat: refresh viral video card artwork"
```
