import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import LandingPage from "@/components/LandingPage";

export default async function Home() {
  const cookieStore = await cookies();
  const auth = cookieStore.get("szyqai_auth");
  if (auth?.value === "valid") redirect("/agent/inspiration");
  return <LandingPage />;
}
