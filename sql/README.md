# sql/ — 官网数据库脚本

应用用的是自建 PostgreSQL（连接串在应用环境变量 `DATABASE_URL`）。下面的脚本在 **VPS 上、
应用 `DATABASE_URL` 指向的同一个库**里执行一次即可。

---

## official_leads — 官网「了解产品」线索表

首页 `/official` 的「了解产品」表单（姓名 / 手机 / 公司 / 职位 / 公司行业 / 企业邮箱 / 企业主管业务）
提交后，由公开接口 `POST /api/official/lead` 写入这张表。

### 一键建表

```bash
# 在拉了代码的目录里（DATABASE_URL 已在环境里）
psql "$DATABASE_URL" -f sql/official_leads.sql
```

或手动指定连接参数：

```bash
psql -h <host> -p <port> -U <user> -d <db> -f sql/official_leads.sql
```

> 脚本用了 `CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`，**可重复执行**，不会报错或覆盖已有数据。

### 表结构

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | BIGSERIAL PK | 自增主键 |
| `name` | TEXT NOT NULL | 姓名 |
| `phone` | TEXT NOT NULL | 手机 |
| `company` | TEXT NOT NULL | 公司 |
| `title` | TEXT NOT NULL | 职位 |
| `industry` | TEXT NOT NULL | 公司行业 |
| `email` | TEXT | 企业邮箱（选填） |
| `need` | TEXT NOT NULL | 企业主管业务 / 需求 |
| `user_agent` | TEXT | 提交时 UA（服务端记录） |
| `referer` | TEXT | 来源页（服务端记录） |
| `created_at` | TIMESTAMPTZ | 提交时间，默认 `now()` |

### 验证

```sql
-- 表建好没
\d official_leads

-- 看最新线索
SELECT id, name, phone, company, title, industry, created_at
FROM official_leads
ORDER BY created_at DESC
LIMIT 20;
```

### 注意

- 这张表**必须建在应用 `DATABASE_URL` 指向的那个库**里，接口才能写进去。
- 建表前，「了解产品」提交会返回 **503**（前端提示"扫码联系"）；**建完表 + `DATABASE_URL` 配好即自动落库**，无需改代码。保险起见建完重启一次应用。
- 接口 `POST /api/official/lead` 是**公开**的（无需登录），已做必填 / 手机号 / 邮箱 / 长度校验，全部参数化查询。
