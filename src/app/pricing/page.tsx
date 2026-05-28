import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import LandingPage from "@/components/LandingPage";

export default async function PricingPage() {
  const cookieStore = await cookies();
  const auth = cookieStore.get("szyqai_auth");
  // Logged-in users get the sidebar version at /agent/pricing
  if (auth?.value === "valid") redirect("/agent/pricing");
  return <LandingPage />;
}
