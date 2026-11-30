import { describe, expect, it } from "vitest";
import { layoutRuns, type MeasureText } from "./text-layout";
import { resolveBase } from "./text-runs";

const base = resolveBase({ fill: "#000000" });
// 10px per character, 20px for bold characters.
const measure: MeasureText = (text, style) =>
  text.length * (style.bold ? 20 : 10);

const texts = (lines: ReturnType<typeof layoutRuns>) =>
  lines.map((line) => line.segments.map((s) => s.text).join(""));

describe("layoutRuns", () => {
  it("wraps words at the max width, dropping the wrap-point space", () => {
    const lines = layoutRuns([{ text: "aaa bbb ccc" }], base, 70, measure);
    expect(texts(lines)).toEqual(["aaa bbb", "ccc"]);
    expect(lines[0]!.width).toBe(70);
  });

  it("honours hard newlines, including blank lines", () => {
    expect(texts(layoutRuns([{ text: "a\n\nb" }], base, 100, measure))).toEqual([
      "a",
      "",
      "b",
    ]);
  });

  it("measures each run with its own style and positions segments", () => {
    const [line] = layoutRuns(
      [{ text: "ab " }, { text: "cd", fontWeight: "bold" }],
      base,
      200,
      measure,
    );
    expect(line!.segments.map((s) => [s.text, s.x, s.width])).toEqual([
      ["ab ", 0, 30],
      ["cd", 30, 40],
    ]);
    expect(line!.segments[1]!.style.bold).toBe(true);
    expect(line!.width).toBe(70);
  });

  it("keeps a word split across styled runs together when wrapping", () => {
    // "hel"(30) + italic "lo"(20) is one 50px word; after "xx " (30) it
    // doesn't fit in 60, so the whole word moves down.
    const lines = layoutRuns(
      [{ text: "xx hel" }, { text: "lo", italic: true }],
      base,
      60,
      measure,
    );
    expect(texts(lines)).toEqual(["xx", "hello"]);
  });

  it("never wraps empty content and trims trailing spaces", () => {
    expect(layoutRuns([], base, 100, measure)).toEqual([]);
    const [line] = layoutRuns([{ text: "ab   " }], base, 100, measure);
    expect(line!.segments[0]!.text).toBe("ab");
    expect(line!.width).toBe(20);
  });
});
