import type { useRouter } from "next/navigation";

type AppRouter = ReturnType<typeof useRouter>;

// Canonical logout flow — used by every logout entry point (Sidebar, AccountModal,
// LogoutPill) so behaviour can't drift. POST the logout (guarded so a network
// error still redirects), send the user home, then refresh to drop any stale
// authed client cache.
export async function logout(router: AppRouter): Promise<void> {
  try {
    await fetch("/api/auth/logout", { method: "POST" });
  } catch {
    // even if the request fails, fall through to the redirect
  }
  router.push("/");
  router.refresh();
}
