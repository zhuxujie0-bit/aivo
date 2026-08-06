import { PublicApiError } from "@/lib/public-api/contracts";
import {
  PUBLIC_MEDIA_JOBS_WRITE_SCOPE,
  PUBLIC_MEDIA_POSTER_WRITE_SCOPE,
  type PublicApiPrincipal,
  requirePublicApiPrincipal,
} from "@/lib/public-api/service-auth";
import { ServiceMediaError } from "@/lib/service-media/contracts";

export type AccountMediaPrincipal = PublicApiPrincipal & {
  principalType: "user";
  principalId: string;
  userId: string;
  workspaceId: string;
};

export type ServiceMediaPrincipal = {
  serviceAccountId: string;
  workspaceId: string;
};

const WORKSPACE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;

function requireWorkspaceId(headers: Headers): string {
  const workspaceId = headers.get("X-AIVO-Workspace")?.trim() ?? "";
  if (!WORKSPACE_ID.test(workspaceId)) {
    throw new ServiceMediaError("VALIDATION_ERROR", 400, "X-AIVO-Workspace is required and invalid");
  }
  return workspaceId;
}

export async function requireAccountMediaPrincipal(headers: Headers): Promise<AccountMediaPrincipal> {
  const principal = await requirePublicApiPrincipal(headers);
  return accountMediaPrincipalFromPublicPrincipal(headers, principal);
}

export function accountMediaPrincipalFromPublicPrincipal(
  headers: Headers,
  principal: PublicApiPrincipal,
): AccountMediaPrincipal {
  if (principal.principalType !== "user" || !principal.principalId) {
    throw new PublicApiError("AIVO_API_SCOPE_DENIED", 403, "AIVO API key must belong to a user account");
  }

  return {
    ...principal,
    principalType: "user",
    principalId: principal.principalId,
    userId: principal.principalId,
    workspaceId: requireWorkspaceId(headers),
  };
}

export function requireAccountMediaWriteScope(
  principal: Pick<AccountMediaPrincipal, "scopes">,
  operation: string,
): void {
  if (principal.scopes.includes(PUBLIC_MEDIA_JOBS_WRITE_SCOPE)) {
    return;
  }

  if (operation === "poster" && principal.scopes.includes(PUBLIC_MEDIA_POSTER_WRITE_SCOPE)) {
    return;
  }

  throw new PublicApiError(
    "AIVO_API_SCOPE_DENIED",
    403,
    "AIVO API key does not have the required scope",
  );
}
