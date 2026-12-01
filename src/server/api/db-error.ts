import type { TRPCError } from "@trpc/server";

type TrpcCode = ConstructorParameters<typeof TRPCError>[0]["code"];

export interface DbErrorClass {
  appCode: string;
  trpcCode: TrpcCode;
  /** Raw driver/SQLSTATE code that triggered the classification. */
  dbCode: string;
}

const MAX_DEPTH = 5;

/**
 * Walk the `.cause` chain (Drizzle wraps the driver error) and return the first
 * string `code` found: a Postgres SQLSTATE (`57014`) or a Node/driver code
 * (`ECONNRESET`, `CONNECT_TIMEOUT`).
 */
export function findErrorCode(error: unknown): string | null {
  let current: unknown = error;
  for (let i = 0; i < MAX_DEPTH && current; i++) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string" && code.length > 0) return code;
    current = (current as { cause?: unknown }).cause;
  }
  return null;
}

const CONNECTION_CODES = new Set([
  "CONNECT_TIMEOUT",
  "CONNECTION_CLOSED",
  "CONNECTION_ENDED",
  "CONNECTION_DESTROYED",
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EPIPE",
]);

const SQLSTATE = /^[0-9A-Z]{5}$/;

/**
 * Classify a database failure into a stable support code, or `null` when the
 * error isn't recognisably a DB problem (caller should rethrow unchanged).
 *
 *  - 57014                       statement timeout / cancelled -> QUOT-DB-TIMEOUT
 *  - 08*, 53300/53400, 57P0x,
 *    driver connection codes     connection / pool problems    -> QUOT-DB-CONNECTION
 *  - 22*, 23*                    bad data / constraint (e.g.
 *                                22P05 unsupported \u0000)     -> QUOT-DB-DATA
 *  - any other SQLSTATE          -> QUOT-DB-ERROR
 */
export function classifyDbError(error: unknown): DbErrorClass | null {
  const dbCode = findErrorCode(error);
  if (!dbCode) return null;

  if (dbCode === "57014") {
    return { appCode: "QUOT-DB-TIMEOUT", trpcCode: "TIMEOUT", dbCode };
  }
  if (
    CONNECTION_CODES.has(dbCode) ||
    dbCode.startsWith("08") ||
    dbCode === "53300" ||
    dbCode === "53400" ||
    /^57P0[1-3]$/.test(dbCode)
  ) {
    return {
      appCode: "QUOT-DB-CONNECTION",
      trpcCode: "SERVICE_UNAVAILABLE",
      dbCode,
    };
  }
  if (SQLSTATE.test(dbCode)) {
    if (dbCode.startsWith("22") || dbCode.startsWith("23")) {
      return { appCode: "QUOT-DB-DATA", trpcCode: "BAD_REQUEST", dbCode };
    }
    return {
      appCode: "QUOT-DB-ERROR",
      trpcCode: "INTERNAL_SERVER_ERROR",
      dbCode,
    };
  }
  return null;
}
