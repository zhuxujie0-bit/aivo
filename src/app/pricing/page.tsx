import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import LandingPage from "@/components/LandingPage";

export default async function PricingPage() {
  const cookieStore = await cookies();
  const auth = cookieStore.get("szyqai_auth");
  // Logged-in users get the sidebar version at /agent/pricing
  if (auth?.value === "valid") redirect("/agent/pricing");
  // data-theme="light" keeps the public pricing/landing page light even if the
  // visitor's global theme is dark (logged-in app defaults dark).
  return (
    <div data-theme="light">
      <LandingPage />
    </div>
  );
}
