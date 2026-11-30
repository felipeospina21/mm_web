import { describe, expect, it } from "vitest";
import { alignedLineX } from "./text-align";

describe("alignedLineX", () => {
  it("defaults to the left edge", () => {
    expect(alignedLineX(10, 100, 40)).toBe(10);
    expect(alignedLineX(10, 100, 40, "left")).toBe(10);
  });

  it("centers content in the box", () => {
    expect(alignedLineX(10, 100, 40, "center")).toBe(40);
  });

  it("right-aligns content to the box edge", () => {
    expect(alignedLineX(10, 100, 40, "right")).toBe(70);
  });

  it("pins content wider than the box to the left edge", () => {
    expect(alignedLineX(10, 100, 150, "center")).toBe(10);
    expect(alignedLineX(10, 100, 150, "right")).toBe(10);
  });
});
