import { describe, expect, it } from "vitest";

import { clientSaveFailureSchema } from "./client-error";

describe("clientSaveFailureSchema", () => {
  it("accepts a typical report", () => {
    const r = clientSaveFailureSchema.safeParse({
      requestId: "a1b2c3d4",
      code: "QUOT-SAVE-FAILED/NETWORK",
      httpStatus: 504,
      online: true,
      approxBytes: 1234,
      pages: 3,
      elements: 20,
      errorName: "TypeError",
      errorMessage: "Failed to fetch",
    });
    expect(r.success).toBe(true);
  });

  it("rejects bad codes, ids and oversized messages", () => {
    expect(clientSaveFailureSchema.safeParse({ code: "evil" }).success).toBe(
      false,
    );
    expect(
      clientSaveFailureSchema.safeParse({ code: "QUOT-X", requestId: "BAD ID" })
        .success,
    ).toBe(false);
    expect(
      clientSaveFailureSchema.safeParse({
        code: "QUOT-X",
        errorMessage: "x".repeat(301),
      }).success,
    ).toBe(false);
  });

  it("strips unknown keys", () => {
    const r = clientSaveFailureSchema.parse({ code: "QUOT-X", extra: "y" });
    expect(r).not.toHaveProperty("extra");
  });
});
