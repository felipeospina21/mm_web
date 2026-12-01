/**
 * Short per-attempt reference shown in the save-failure toast and sent to the
 * server as a header, so a support report ("Ref: a1b2c3d4") can be matched to
 * the exact server log line. Not a secret and not security-relevant.
 */
export const REQUEST_ID_HEADER = "x-request-id";

const ID_PATTERN = /^[a-z0-9]{6,16}$/;

export function newRequestId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  }
  return Math.random().toString(36).slice(2, 10).padEnd(8, "0");
}

/** Server-side guard: only accept ids shaped like ours (keeps logs clean). */
export function isValidRequestId(value: unknown): value is string {
  return typeof value === "string" && ID_PATTERN.test(value);
}
