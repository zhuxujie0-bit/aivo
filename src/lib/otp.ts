import { createHash, timingSafeEqual } from "crypto";

/**
 * OTP generation + hashing for phone login.
 *
 * Codes are stored HASHED, never plaintext, so a DB read alone can't be
 * replayed. A 6-digit code is only 10^6 possibilities, so a leaked hash is
 * brute-forceable offline — we mix in the phone (salt) and an optional
 * server-side pepper (SMS_CODE_PEPPER, never leaves the server) to harden it.
 * If SMS_CODE_PEPPER is unset the hash still works but is weaker against an
 * attacker who can read the table; see the contract's security notes.
 */

export function generateCode(): string {
  // 6-digit, zero-padded, 000000–999999.
  return Math.floor(Math.random() * 1_000_000)
    .toString()
    .padStart(6, "0");
}

export function hashCode(phone: string, code: string): string {
  const pepper = process.env.SMS_CODE_PEPPER || "";
  return createHash("sha256").update(`${phone}:${code}:${pepper}`).digest("hex");
}

/** Constant-time comparison of two hex hashes. */
export function compareHashes(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return timingSafeEqual(bufA, bufB);
}
