import { describe, expect, it } from "vitest";

import type { PageData } from "../_components/types";
import { buildSaveFailureReport, describePayload } from "./report-save-failure";

const pages = [
  { elements: [{}, {}] },
  { elements: [{}] },
] as unknown as PageData[];

describe("describePayload", () => {
  it("counts pages/elements and approximates bytes", () => {
    const d = describePayload(pages);
    expect(d.pages).toBe(2);
    expect(d.elements).toBe(3);
    expect(d.approxBytes).toBeGreaterThan(0);
  });
  it("handles missing pages", () => {
    expect(describePayload(undefined)).toEqual({});
  });
});

describe("buildSaveFailureReport", () => {
  it("builds a bounded report with code, status and payload info", () => {
    const r = buildSaveFailureReport({
      error: {
        message: "Failed to fetch",
        cause: { name: "TypeError", message: "Failed to fetch" },
      },
      requestId: "a1b2c3d4",
      pages,
      online: true,
    });
    expect(r).toMatchObject({
      requestId: "a1b2c3d4",
      code: "QUOT-SAVE-FAILED/NETWORK",
      online: true,
      pages: 2,
      elements: 3,
      errorName: "TypeError",
    });
  });

  it("truncates long messages", () => {
    const r = buildSaveFailureReport({ error: { message: "x".repeat(1000) } });
    expect(r.errorMessage?.length).toBe(300);
  });
});
