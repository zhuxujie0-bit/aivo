export const SESSION_REPLACED_MESSAGE = "账号已在其他设备登录，请重新登录";
export const SESSION_UNAVAILABLE_MESSAGE = "登录状态暂时无法校验，请稍后重试";

export interface SessionState {
  ok: boolean;
  status: number;
  error: string | null;
  replaced: boolean;
}

export function evaluateSessionState(
  presentedSessionId: string | null,
  activeSessionId: string | null,
): SessionState {
  if (presentedSessionId === null && activeSessionId === null) {
    return { ok: false, status: 401, error: "未登录", replaced: false };
  }
  if (presentedSessionId && presentedSessionId === activeSessionId) {
    return { ok: true, status: 200, error: null, replaced: false };
  }
  return {
    ok: false,
    status: 401,
    error: SESSION_REPLACED_MESSAGE,
    replaced: true,
  };
}
