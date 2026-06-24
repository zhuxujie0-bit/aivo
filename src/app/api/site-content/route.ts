import { NextResponse } from "next/server";

// 公开读取官网内容配置端点 —— 已停用。
// 无内部调用方;官网 /official 仍由服务端直接渲染内置内容（getSiteContent），不受影响。
// 原实现见 git 历史;如需恢复，revert 停用本功能的提交即可。
export async function GET() {
  return NextResponse.json({ error: "接口已停用" }, { status: 403 });
}
