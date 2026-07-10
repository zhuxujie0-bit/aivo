import type { useRouter } from "next/navigation";

type AppRouter = ReturnType<typeof useRouter>;

// Canonical logout flow — used by every logout entry point (Sidebar, AccountModal,
// LogoutPill) so behaviour can't drift. POST the logout (guarded so a network
// error keeps the current authenticated UI in place), then send the user home
// and refresh only after the server confirms revocation.
export async function logout(router: AppRouter): Promise<boolean> {
  try {
    const response = await fetch("/api/auth/logout", { method: "POST" });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      window.alert(body.error || "退出登录失败，请稍后重试");
      return false;
    }
  } catch {
    window.alert("退出登录失败，请稍后重试");
    return false;
  }
  router.push("/");
  router.refresh();
  return true;
}
