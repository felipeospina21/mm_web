import { describe, expect, it } from "vitest";

import { classifyDbError, findErrorCode } from "./db-error";

const withCode = (code: string, cause?: unknown) =>
  Object.assign(new Error("x"), { code, cause });

describe("findErrorCode", () => {
  it("finds the code through a Drizzle-style cause chain", () => {
    const err = new Error("Failed query", { cause: withCode("57014") });
    expect(findErrorCode(err)).toBe("57014");
  });
  it("returns null with no code", () => {
    expect(findErrorCode(new Error("x"))).toBeNull();
    expect(findErrorCode(undefined)).toBeNull();
  });
});

describe("classifyDbError", () => {
  it.each([
    ["57014", "QUOT-DB-TIMEOUT", "TIMEOUT"],
    ["53300", "QUOT-DB-CONNECTION", "SERVICE_UNAVAILABLE"],
    ["08006", "QUOT-DB-CONNECTION", "SERVICE_UNAVAILABLE"],
    ["57P01", "QUOT-DB-CONNECTION", "SERVICE_UNAVAILABLE"],
    ["CONNECT_TIMEOUT", "QUOT-DB-CONNECTION", "SERVICE_UNAVAILABLE"],
    ["ECONNRESET", "QUOT-DB-CONNECTION", "SERVICE_UNAVAILABLE"],
    ["22P05", "QUOT-DB-DATA", "BAD_REQUEST"],
    ["23505", "QUOT-DB-DATA", "BAD_REQUEST"],
    ["42P01", "QUOT-DB-ERROR", "INTERNAL_SERVER_ERROR"],
  ])("%s -> %s", (dbCode, appCode, trpcCode) => {
    expect(classifyDbError(withCode(dbCode))).toEqual({
      appCode,
      trpcCode,
      dbCode,
    });
  });

  it("returns null for non-DB errors and unknown codes", () => {
    expect(classifyDbError(new Error("boom"))).toBeNull();
    expect(classifyDbError(withCode("weird"))).toBeNull();
  });
});
