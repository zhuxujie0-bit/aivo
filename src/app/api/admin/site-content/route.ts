import { NextResponse } from "next/server";

// 后台「官网内容」编辑器读写端点 —— 已停用。
// 官网内容改由代码内置维护（src/lib/site-content.ts），不再经后台读写 DB。
// 原读写实现（getSiteContent / saveSiteContent + sanitize + 审计）见 git 历史；
// 如需恢复，revert 停用本功能的提交即可。/official 的服务端渲染不受影响（仍直接读内置/DB）。

function disabled() {
  return NextResponse.json({ error: "官网内容编辑功能已停用" }, { status: 403 });
}

export async function GET() {
  return disabled();
}

export async function PUT() {
  return disabled();
}
