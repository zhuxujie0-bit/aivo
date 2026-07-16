# Local Dev Session Login Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `/api/dev-login` issue the same session-aware cookies as real SMS and WeChat login so local protected APIs accept the test account.

**Architecture:** Keep the development-only route and its existing user aliases, but replace legacy `signUid()` cookie creation with `startUserSession()` plus `setUserSessionCookies()`. Fail closed when the configured test user does not exist or the database cannot persist a session.

**Tech Stack:** Next.js 16 route handlers, PostgreSQL via `pg`, Node test runner, TypeScript.

## Global Constraints

- `/api/dev-login` must remain unavailable outside `NODE_ENV=development`.
- Do not use IP as the device identity; IP and User-Agent remain audit metadata only.
- Do not auto-create users or grant credits from the login route.
- Do not modify SMS, WeChat, admin, or production login behavior.
- Only the session-aware cookie helpers may mint the development login state.

---

### Task 1: Protect the development login contract with a failing regression test

**Files:**
- Modify: `tests/single-device-login-regression.test.mjs`
- Test: `tests/single-device-login-regression.test.mjs`

**Interfaces:**
- Consumes: existing source-file `read(path)` helper.
- Produces: a regression assertion that requires `startUserSession()` and `setUserSessionCookies()` and forbids legacy `signUid()` in the dev route.

- [ ] **Step 1: Add the failing source-contract test**

Append this test:

```js
test("development login creates a real active session instead of a legacy uid cookie", async () => {
  const devLogin = await read("src/app/api/dev-login/route.ts");

  assert.match(devLogin, /startUserSession\(userId, req\)/);
  assert.match(devLogin, /setUserSessionCookies\(res, userId, sessionId\)/);
  assert.match(devLogin, /if \(!sessionId\)/);
  assert.doesNotMatch(devLogin, /\bsignUid\(/);
  assert.doesNotMatch(devLogin, /SESSION_COOKIE_OPTS/);
});
```

- [ ] **Step 2: Run the focused test and verify RED**

Run:

```bash
node --test tests/single-device-login-regression.test.mjs
```

Expected: the new test fails because `src/app/api/dev-login/route.ts` still imports and calls `signUid()`.

- [ ] **Step 3: Commit the red test**

```bash
git add tests/single-device-login-regression.test.mjs
git commit -m "test: cover session-aware development login"
```

### Task 2: Mint a database-backed development session

**Files:**
- Modify: `src/app/api/dev-login/route.ts:1-40`
- Test: `tests/single-device-login-regression.test.mjs`

**Interfaces:**
- Consumes: `startUserSession(userId: string, req: NextRequest): Promise<string | null>` and `setUserSessionCookies(res: NextResponse, userId: string, sessionId: string): void` from `src/lib/user-session.ts`.
- Produces: a redirect response containing a valid `engintel_uid=<userId>.<sessionId>.<signature>` cookie and matching `users.active_session_id` value.

- [ ] **Step 1: Replace legacy cookie signing with the shared session helpers**

Use these imports:

```ts
import { NextRequest, NextResponse } from "next/server";
import { setUserSessionCookies, startUserSession } from "@/lib/user-session";
```

After calculating `userId`, create the active session before building the redirect:

```ts
const sessionId = await startUserSession(userId, req);
if (!sessionId) {
  return NextResponse.json(
    {
      error: "dev_session_unavailable",
      message: "本地测试用户不存在，或数据库暂时无法创建登录会话。",
    },
    { status: 503 },
  );
}
```

Replace both manual `res.cookies.set(...)` calls with:

```ts
setUserSessionCookies(res, userId, sessionId);
return res;
```

Remove `SESSION_MAX_AGE`, `SESSION_COOKIE_OPTS`, and `signUid` from the route.

- [ ] **Step 2: Run the focused test and verify GREEN**

Run:

```bash
node --test tests/single-device-login-regression.test.mjs
```

Expected: all single-device login tests pass.

- [ ] **Step 3: Run TypeScript validation**

Run:

```bash
npx tsc --noEmit
```

Expected: exit code `0`. If an unrelated pre-existing error remains, record the exact file and confirm neither changed file introduces an error.

- [ ] **Step 4: Commit the implementation**

```bash
git add src/app/api/dev-login/route.ts tests/single-device-login-regression.test.mjs
git commit -m "fix: create active sessions for dev login"
```

### Task 3: Verify the local session end to end

**Files:**
- Verify only: `src/app/api/dev-login/route.ts`
- Verify only: `src/app/api/user/me/route.ts`

**Interfaces:**
- Consumes: a running local Next.js server and a test user already present in the configured development database.
- Produces: a cookie jar whose `/api/user/me` request succeeds.

- [ ] **Step 1: Start or reuse the local development server**

Run:

```bash
npm run dev
```

Expected: Next.js reports a local URL, normally `http://localhost:3000`.

- [ ] **Step 2: Log in as local test user `a` and save cookies**

Run:

```bash
curl -i -L -c /tmp/aivo-dev-cookie.txt "http://localhost:3000/api/dev-login?user=a&next=/api/user/me"
```

Expected: final response is `200`; it must not return `账号已在其他设备登录，请重新登录`.

- [ ] **Step 3: Reuse the issued cookie against the protected profile API**

Run:

```bash
curl -i -b /tmp/aivo-dev-cookie.txt "http://localhost:3000/api/user/me"
```

Expected: `HTTP 200` with the test user's profile payload.

- [ ] **Step 4: Verify a second login replaces the first session**

Run a second login into a different cookie jar:

```bash
curl -sS -L -c /tmp/aivo-dev-cookie-2.txt "http://localhost:3000/api/dev-login?user=a&next=/api/user/me"
```

Then retry the first jar:

```bash
curl -i -b /tmp/aivo-dev-cookie.txt "http://localhost:3000/api/user/me"
```

Expected: the first jar now receives `401`, proving local development follows the same single-device rule as production.

- [ ] **Step 5: Record the verification result**

No code change is needed. Capture the two observed statuses in the task close-out: latest cookie `200`, replaced cookie `401`.
