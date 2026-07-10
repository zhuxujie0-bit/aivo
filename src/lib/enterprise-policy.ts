export type EnterprisePlanCode = "flagship_12800" | "custom_29800";

export function enterprisePlanPolicy(planCode: EnterprisePlanCode): {
  memberLimit: 20 | 40;
  contactOnly: boolean;
} {
  return planCode === "flagship_12800"
    ? { memberLimit: 20, contactOnly: false }
    : { memberLimit: 40, contactOnly: true };
}
