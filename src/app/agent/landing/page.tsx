import { redirect } from "next/navigation";

// /agent/landing → redirect to main platform (logged-in users don't need the marketing page)
export default function AgentLandingPage() {
  redirect("/agent/inspiration");
}
