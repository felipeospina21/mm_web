import { describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

vi.mock("server-only", () => ({}));

import { AppTRPCError } from "@/server/api/errors";

import { trpcErrorFields } from "./trpc-error";

function zodCause() {
  return new ZodError([
    {
      code: "too_big",
      maximum: 100,
      type: "string",
      inclusive: true,
      path: ["data", 0, "elements", 1, "id"],
      message: "too long",
    },
  ]);
}

describe("trpcErrorFields", () => {
  it("logs path, trpc code and user id", () => {
    const f = trpcErrorFields({
      path: "quotation.save",
      error: Object.assign(new Error("boom"), {
        code: "INTERNAL_SERVER_ERROR",
      }),
      ctx: { session: { user: { id: "u1" } } },
    });
    expect(f).toMatchObject({
      path: "quotation.save",
      trpcCode: "INTERNAL_SERVER_ERROR",
      userId: "u1",
      supportCode: "QUOT-SAVE-FAILED/INTERNAL_SERVER_ERROR",
    });
  });

  it("userId is null when signed out or ctx is missing", () => {
    const err = Object.assign(new Error("x"), { code: "UNAUTHORIZED" });
    expect(trpcErrorFields({ path: "a.b", error: err }).userId).toBeNull();
    expect(
      trpcErrorFields({ path: "a.b", error: err, ctx: { session: null } })
        .userId,
    ).toBeNull();
  });

  it("logs Zod issue paths (no values) and the matching support code", () => {
    const f = trpcErrorFields({
      path: "quotation.save",
      error: Object.assign(new Error("validation"), {
        code: "BAD_REQUEST",
        cause: zodCause(),
      }),
    });
    expect(f.supportCode).toBe("QUOT-ID-TOO-LONG");
    expect(f.zodIssues).toEqual([
      { path: ["data", 0, "elements", 1, "id"], code: "too_big", maximum: 100 },
    ]);
  });

  it("omits supportCode for other procedures", () => {
    const f = trpcErrorFields({
      path: "product.list",
      error: Object.assign(new Error("x"), { code: "INTERNAL_SERVER_ERROR" }),
    });
    expect(f).not.toHaveProperty("supportCode");
  });
});

describe("trpcErrorFields — diagnostics", () => {
  it("logs requestId, content length and page/element counts for save", () => {
    const f = trpcErrorFields({
      path: "quotation.save",
      error: Object.assign(new Error("x"), { code: "INTERNAL_SERVER_ERROR" }),
      requestId: "a1b2c3d4",
      contentLength: 5000,
      input: { data: [{ elements: [1, 2] }, { elements: [3] }] },
    });
    expect(f).toMatchObject({
      requestId: "a1b2c3d4",
      contentLength: 5000,
      pages: 2,
      elements: 3,
    });
  });

  it("logs appCode, dbCode and the app support code for AppTRPCError", () => {
    const err = new AppTRPCError({
      code: "TIMEOUT",
      appCode: "QUOT-DB-TIMEOUT",
      cause: Object.assign(new Error("canceling statement"), { code: "57014" }),
    });
    const f = trpcErrorFields({ path: "quotation.save", error: err });
    expect(f).toMatchObject({
      appCode: "QUOT-DB-TIMEOUT",
      dbCode: "57014",
      supportCode: "QUOT-DB-TIMEOUT",
    });
  });
});
