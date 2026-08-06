import { PublicApiError } from "@/lib/public-api/contracts";
import {
  PUBLIC_MEDIA_JOBS_WRITE_SCOPE,
  PUBLIC_MEDIA_POSTER_WRITE_SCOPE,
  requirePublicApiPrincipal,
} from "@/lib/public-api/service-auth";
import { ServiceMediaError } from "@/lib/service-media/contracts";

export type AccountMediaPrincipal = {
  clientId: string;
  userId: string;
  workspaceId: string;
  scopes: readonly string[];
};

export type ServiceMediaPrincipal = AccountMediaPrincipal;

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
  if (principal.principalType !== "user" || !principal.principalId) {
    throw new PublicApiError("AIVO_API_SCOPE_DENIED", 403, "AIVO API key must belong to a user account");
  }

  return {
    clientId: principal.clientId,
    userId: principal.principalId,
    workspaceId: requireWorkspaceId(headers),
    scopes: principal.scopes,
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

export async function requireServiceAuth(headers: Headers): Promise<ServiceMediaPrincipal> {
  return requireAccountMediaPrincipal(headers);
}
