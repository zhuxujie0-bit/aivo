import { cookies } from "next/headers";
import InviteClientPage, { type InviteInitialData } from "./InviteClientPage";
import { referralCodeFor, getReferralStats } from "@/lib/referrals";
import { verifyUid } from "@/lib/session-cookie";

export const runtime = "nodejs";

export default async function InvitePage() {
  const cookieStore = await cookies();
  const userId = verifyUid(
    cookieStore.get("engintel_uid")?.value || cookieStore.get("szyqai_user_id")?.value,
  );

  let initialData: InviteInitialData | null = null;
  if (userId) {
    const stats = await getReferralStats(userId);
    initialData = {
      code: referralCodeFor(userId),
      invitedCount: stats.invitedCount,
      cashPendingFen: stats.cashPendingFen,
      cashAvailableFen: stats.cashAvailableFen,
    };
  }

  return <InviteClientPage initialData={initialData} />;
}
