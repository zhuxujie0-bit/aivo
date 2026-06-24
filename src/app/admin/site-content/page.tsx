import { Card, PageTitle } from "@/components/Admin/ui";

// 「官网内容」编辑器已停用。
// 官网 /official 的内容现由代码内置维护（src/lib/site-content.ts 的 DEFAULT_SITE_CONTENT），
// 后台编辑及对应的读写接口（/api/admin/site-content、/api/site-content）已一并关闭。
// 完整编辑器代码见 git 历史；如需恢复，revert 停用本功能的提交即可。
export default function SiteContentDisabledPage() {
  return (
    <>
      <PageTitle title="官网内容" subtitle="该功能已停用。" />
      <Card>
        <div style={{ padding: "28px 8px", fontSize: 14, lineHeight: 1.8 }}>
          <p style={{ margin: 0, fontWeight: 800, fontSize: 16, color: "var(--et-text)" }}>官网内容编辑已停用</p>
          <p style={{ margin: "12px 0 0", color: "var(--et-text-subtle)" }}>
            官网（/official）内容现由代码内置维护，后台编辑与对应的数据库读写接口已关闭。
          </p>
          <p style={{ margin: "6px 0 0", color: "var(--et-text-subtle)" }}>
            如需重新开启，请 revert 停用该功能的提交。
          </p>
        </div>
      </Card>
    </>
  );
}
