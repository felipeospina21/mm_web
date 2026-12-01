import { describe, expect, it } from "vitest";

import { formatSaveError, type SaveErrorLike } from "./format-save-error";

/** Build a tRPC-like error carrying a single trimmed Zod issue. */
function zodError(
  path: Array<string | number>,
  maximum?: number,
  code = "too_big",
): SaveErrorLike {
  return {
    message: "validation",
    data: { zodIssues: [{ path, code, maximum }] },
  };
}

describe("formatSaveError — body too large (413)", () => {
  it("maps the classic 'Unexpected token R' parse error", () => {
    const result = formatSaveError({
      message: "Unexpected token 'R', \"Request En\"... is not valid JSON",
    });
    expect(result.code).toBe("QUOT-TOO-LARGE-VERCEL");
    expect(result.message).toContain("demasiado grande");
    // Vercel rides in the CODE, not the user-facing sentence body.
    expect(result.message).toContain("QUOT-TOO-LARGE-VERCEL");
  });

  it("maps explicit 'Request Entity Too Large' and 413", () => {
    expect(formatSaveError({ message: "Request Entity Too Large" }).code).toBe(
      "QUOT-TOO-LARGE-VERCEL",
    );
    expect(formatSaveError({ message: "HTTP 413" }).code).toBe(
      "QUOT-TOO-LARGE-VERCEL",
    );
  });

  it("413 takes precedence even if a zodIssue is somehow present", () => {
    const err: SaveErrorLike = {
      message: "payload too large",
      data: {
        zodIssues: [
          {
            path: ["data", 0, "elements", 0, "id"],
            code: "too_big",
            maximum: 200,
          },
        ],
      },
    };
    expect(formatSaveError(err).code).toBe("QUOT-TOO-LARGE-VERCEL");
  });
});

describe("formatSaveError — per-field validation", () => {
  it("element id too long -> QUOT-ID-TOO-LONG with the cap", () => {
    const r = formatSaveError(zodError(["data", 13, "elements", 7, "id"], 200));
    expect(r.code).toBe("QUOT-ID-TOO-LONG");
    expect(r.message).toContain("identificador demasiado largo");
    expect(r.message).toContain("200");
    expect(r.message).toContain("Código: QUOT-ID-TOO-LONG");
  });

  it("element text too long -> QUOT-TEXT-TOO-LONG", () => {
    const r = formatSaveError(
      zodError(["data", 2, "elements", 1, "text"], 20000),
    );
    expect(r.code).toBe("QUOT-TEXT-TOO-LONG");
    expect(r.message).toContain("20000");
  });

  it("table cell text (ends in two indices) -> QUOT-CELL-TOO-LONG", () => {
    const r = formatSaveError(
      zodError(["data", 0, "elements", 3, "table", "cells", 4, 2], 10000),
    );
    expect(r.code).toBe("QUOT-CELL-TOO-LONG");
    expect(r.message).toContain("celda");
    expect(r.message).toContain("10000");
  });

  it("too many elements on a page -> QUOT-TOO-MANY-ELEMENTS", () => {
    const r = formatSaveError(zodError(["data", 5, "elements"], 1000));
    expect(r.code).toBe("QUOT-TOO-MANY-ELEMENTS");
    expect(r.message).toContain("demasiados elementos");
    expect(r.message).toContain("1000");
  });

  it("row-count error on cells (ends AT 'cells') is NOT mistaken for cell text", () => {
    // [...,"cells"] with no trailing indices is a row-count cap, not cell text.
    const r = formatSaveError(
      zodError(["data", 0, "elements", 3, "table", "cells"], 1000),
    );
    expect(r.code).not.toBe("QUOT-CELL-TOO-LONG");
    expect(r.code).toBe("QUOT-SAVE-FAILED");
  });

  it("missing maximum falls back to 'el límite permitido'", () => {
    const r = formatSaveError(zodError(["data", 0, "elements", 0, "id"]));
    expect(r.code).toBe("QUOT-ID-TOO-LONG");
    expect(r.message).toContain("el límite permitido");
  });

  it("known validation shape but unmapped field -> generic code + field name", () => {
    const r = formatSaveError(
      zodError(["data", 0, "elements", 0, "fontFamily"], 200),
    );
    expect(r.code).toBe("QUOT-SAVE-FAILED");
    expect(r.message).toContain("campo: fontFamily");
  });
});

describe("formatSaveError — fallback", () => {
  it("no issues and no 413 signature -> generic", () => {
    expect(formatSaveError({ message: "network boom" }).code).toBe(
      "QUOT-SAVE-FAILED",
    );
  });

  it("empty/absent data -> generic, never throws", () => {
    expect(formatSaveError({}).code).toBe("QUOT-SAVE-FAILED");
    expect(formatSaveError({ data: null }).code).toBe("QUOT-SAVE-FAILED");
    expect(formatSaveError({ data: { zodIssues: [] } }).code).toBe(
      "QUOT-SAVE-FAILED",
    );
  });

  it("generic message includes its code so users can share it with support", () => {
    const r = formatSaveError({ message: "network boom" });
    expect(r.message).toContain("Código: QUOT-SAVE-FAILED");
  });

  it("appends the tRPC error code to the generic code and message", () => {
    const r = formatSaveError({
      message: "boom",
      data: { code: "UNAUTHORIZED", zodIssues: null },
    });
    expect(r.code).toBe("QUOT-SAVE-FAILED/UNAUTHORIZED");
    expect(r.message).toContain("Código: QUOT-SAVE-FAILED/UNAUTHORIZED");
  });

  it("ignores a malformed tRPC code", () => {
    expect(formatSaveError({ data: { code: "bad code!" } }).code).toBe(
      "QUOT-SAVE-FAILED",
    );
  });

  it("always returns a non-empty message", () => {
    expect(formatSaveError({}).message.length).toBeGreaterThan(0);
  });
});

describe("formatSaveError — request ref", () => {
  it("appends Ref to any result when a request id is given", () => {
    const r = formatSaveError({ message: "boom" }, "a1b2c3d4");
    expect(r.message).toMatch(
      /Código: QUOT-SAVE-FAILED\. ?.*Ref: a1b2c3d4$|Ref: a1b2c3d4$/,
    );
    expect(r.requestId).toBe("a1b2c3d4");
  });
  it("omits Ref when no id", () => {
    expect(formatSaveError({ message: "boom" }).message).not.toContain("Ref:");
  });
});

describe("formatSaveError — non-tRPC failures", () => {
  it("fetch TypeError -> NETWORK", () => {
    const r = formatSaveError({
      message: "Failed to fetch",
      cause: { name: "TypeError", message: "Failed to fetch" },
    });
    expect(r.code).toBe("QUOT-SAVE-FAILED/NETWORK");
    expect(r.message).toContain("Código: QUOT-SAVE-FAILED/NETWORK");
  });

  it.each([
    [504, "QUOT-SAVE-FAILED/HTTP-504"],
    [408, "QUOT-SAVE-FAILED/HTTP-408"],
    [502, "QUOT-SAVE-FAILED/HTTP-502"],
    [503, "QUOT-SAVE-FAILED/HTTP-503"],
    [500, "QUOT-SAVE-FAILED/HTTP-500"],
  ])("HTTP %i without tRPC data -> %s", (status, code) => {
    const r = formatSaveError({
      message: "Unexpected token 'R', \"Request Ti\"... is not valid JSON",
      meta: { response: { status } },
    });
    expect(r.code).toBe(code);
  });

  it("status 413 -> too large", () => {
    expect(
      formatSaveError({ message: "x", meta: { response: { status: 413 } } })
        .code,
    ).toBe("QUOT-TOO-LARGE-VERCEL");
  });

  it("unparseable response with no status -> BAD-RESPONSE", () => {
    expect(formatSaveError({ message: "Unexpected token '<'" }).code).toBe(
      "QUOT-SAVE-FAILED/BAD-RESPONSE",
    );
  });
});

describe("formatSaveError — app codes", () => {
  it.each([
    "QUOT-CLIENT-NOT-FOUND",
    "QUOT-NOT-FOUND",
    "QUOT-DB-TIMEOUT",
    "QUOT-DB-CONNECTION",
    "QUOT-DB-DATA",
  ])("%s maps to its own code and message", (appCode) => {
    const r = formatSaveError({
      message: "x",
      data: { code: "INTERNAL_SERVER_ERROR", appCode },
    });
    expect(r.code).toBe(appCode);
    expect(r.message).toContain(`Código: ${appCode}`);
  });

  it("unknown but well-formed app code still surfaces", () => {
    const r = formatSaveError({
      data: { code: "INTERNAL_SERVER_ERROR", appCode: "QUOT-NEW-THING" },
    });
    expect(r.code).toBe("QUOT-NEW-THING");
  });

  it("malformed app code is ignored", () => {
    const r = formatSaveError({
      data: { code: "INTERNAL_SERVER_ERROR", appCode: "evil<script>" },
    });
    expect(r.code).toBe("QUOT-SAVE-FAILED/INTERNAL_SERVER_ERROR");
  });
});
