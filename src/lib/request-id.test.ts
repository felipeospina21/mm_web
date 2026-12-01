import { describe, expect, it } from "vitest";

import { isValidRequestId, newRequestId } from "./request-id";

describe("request id", () => {
  it("generates ids the server accepts", () => {
    for (let i = 0; i < 20; i++) {
      expect(isValidRequestId(newRequestId())).toBe(true);
    }
  });
  it("rejects malformed values", () => {
    expect(isValidRequestId("")).toBe(false);
    expect(isValidRequestId("ABC123!!")).toBe(false);
    expect(isValidRequestId("a".repeat(40))).toBe(false);
    expect(isValidRequestId(null)).toBe(false);
  });
});
