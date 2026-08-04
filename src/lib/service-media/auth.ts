import crypto from "crypto";
import { ServiceMediaError } from "@/lib/service-media/contracts";

export type ServiceMediaPrincipal = {
  serviceAccountId: string;
  workspaceId: string;
};

const WORKSPACE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;

function invalidAuth(): never {
  throw new ServiceMediaError("AIVO_SERVICE_AUTH_INVALID", 401, "Service authentication is invalid");
}

function bearer(headers: Headers): string {
  const raw = headers.get("Authorization")?.trim() ?? "";
  const match = /^Bearer ([^\s]+)$/i.exec(raw);
  if (!match) invalidAuth();
  return match[1]!;
}

/**
 * Validates the internal AIVOYA service credential without consulting, or being
 * coupled to, browser-user authentication.
 */
export function requireServiceAuth(headers: Headers): ServiceMediaPrincipal {
  const expected = process.env.AIVO_INTERNAL_SERVICE_TOKEN?.trim();
  const actual = bearer(headers);
  if (!expected) invalidAuth();

  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(actual);
  if (expectedBuffer.length !== actualBuffer.length || !crypto.timingSafeEqual(expectedBuffer, actualBuffer)) {
    invalidAuth();
  }

  const workspaceId = headers.get("X-AIVO-Workspace")?.trim() ?? "";
  if (!WORKSPACE_ID.test(workspaceId)) {
    throw new ServiceMediaError("VALIDATION_ERROR", 400, "X-AIVO-Workspace is required and invalid");
  }

  return {
    serviceAccountId: process.env.AIVO_INTERNAL_SERVICE_ACCOUNT_ID?.trim() || "aivoya-service",
    workspaceId,
  };
}
