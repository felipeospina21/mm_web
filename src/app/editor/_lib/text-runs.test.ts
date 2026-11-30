import { describe, expect, it } from "vitest";
import type { TemplateElement, TextRun } from "../_components/types";
import {
  applyFormat,
  applyStyleToRange,
  applyTextEdit,
  getRuns,
  hasRichRuns,
  normalizeRuns,
  resolveBase,
  selectionFormat,
  wholeElementStylePatch,
} from "./text-runs";

const base = resolveBase({ fill: "#000000" });

function element(overrides: Partial<TemplateElement>): TemplateElement {
  return {
    id: "t",
    type: "text",
    x: 0,
    y: 0,
    width: 100,
    height: 20,
    text: "",
    fontSize: 12,
    fill: "#000000",
    isDraggable: true,
    ...overrides,
  };
}

describe("applyStyleToRange", () => {
  it("splits a run and styles only the selected fragment", () => {
    const runs = applyStyleToRange([{ text: "hello world" }], 6, 11, {
      fontWeight: "bold",
    });
    expect(runs).toEqual([
      { text: "hello " },
      { text: "world", fontWeight: "bold" },
    ]);
  });

  it("styles across run boundaries and ignores empty ranges", () => {
    const input: TextRun[] = [{ text: "ab" }, { text: "cd", italic: true }];
    expect(applyStyleToRange(input, 1, 3, { fill: "#ff0000" })).toEqual([
      { text: "a" },
      { text: "b", fill: "#ff0000" },
      { text: "c", italic: true, fill: "#ff0000" },
      { text: "d", italic: true },
    ]);
    expect(applyStyleToRange(input, 2, 2, { italic: true })).toBe(input);
  });
});

describe("normalizeRuns", () => {
  it("merges neighbours, drops empty runs and base-equal overrides", () => {
    expect(
      normalizeRuns(
        [
          { text: "a", fontWeight: "bold" },
          { text: "b", fontWeight: "bold" },
          { text: "", italic: true },
          { text: "c", fontWeight: "normal", fill: "#000000" },
        ],
        base,
      ),
    ).toEqual([{ text: "ab", fontWeight: "bold" }, { text: "c" }]);
  });

  it("returns undefined when nothing is overridden", () => {
    expect(normalizeRuns([{ text: "a" }, { text: "b" }], base)).toBeUndefined();
  });
});

describe("getRuns / hasRichRuns", () => {
  it("ignores runs that no longer match the text", () => {
    const stale = element({
      text: "new text",
      runs: [{ text: "old", fontWeight: "bold" }],
    });
    expect(getRuns(stale)).toEqual([{ text: "new text" }]);
    expect(hasRichRuns(stale)).toBe(false);
  });

  it("detects valid runs with overrides", () => {
    const rich = element({
      text: "ab",
      runs: [{ text: "a" }, { text: "b", italic: true }],
    });
    expect(hasRichRuns(rich)).toBe(true);
    expect(hasRichRuns(element({ text: "ab" }))).toBe(false);
  });
});

describe("applyTextEdit", () => {
  const runs: TextRun[] = [
    { text: "ab", fontWeight: "bold" },
    { text: "cd" },
  ];

  it("inserted text inherits the preceding character's style", () => {
    expect(applyTextEdit(runs, "abcd", "abXcd")).toEqual([
      { text: "abX", fontWeight: "bold" },
      { text: "cd" },
    ]);
    expect(applyTextEdit(runs, "abcd", "abcdX")).toEqual([
      { text: "ab", fontWeight: "bold" },
      { text: "cdX" },
    ]);
  });

  it("typing at the start takes the first character's style", () => {
    expect(applyTextEdit(runs, "abcd", "Xabcd")).toEqual([
      { text: "Xab", fontWeight: "bold" },
      { text: "cd" },
    ]);
  });

  it("deletes a range spanning runs and replaces it", () => {
    expect(applyTextEdit(runs, "abcd", "aXd")).toEqual([
      { text: "aX", fontWeight: "bold" },
      { text: "d" },
    ]);
    expect(applyTextEdit(runs, "abcd", "ad")).toEqual([
      { text: "a", fontWeight: "bold" },
      { text: "d" },
    ]);
  });

  it("starts fresh when runs are out of sync, and handles clearing", () => {
    expect(applyTextEdit([{ text: "zz" }], "abcd", "abc")).toEqual([
      { text: "abc" },
    ]);
    expect(applyTextEdit(runs, "abcd", "")).toEqual([]);
  });
});

describe("selectionFormat / applyFormat", () => {
  const runs: TextRun[] = [{ text: "ab", fontWeight: "bold" }, { text: "cd" }];

  it("reports only what the whole selection shares", () => {
    expect(selectionFormat(runs, base, 0, 2)).toMatchObject({ bold: true });
    expect(selectionFormat(runs, base, 0, 4)).toMatchObject({ bold: false });
    expect(selectionFormat(runs, base, 0, 4).color).toBe("#000000");
  });

  it("toggles bold on, then off", () => {
    const on = applyFormat([{ text: "abcd" }], base, 1, 3, { kind: "bold" });
    expect(on).toEqual([
      { text: "a" },
      { text: "bc", fontWeight: "bold" },
      { text: "d" },
    ]);
    const off = applyFormat(on, base, 1, 3, { kind: "bold" });
    expect(normalizeRuns(off, base)).toBeUndefined();
  });

  it("turns bold on for mixed selections instead of off", () => {
    const next = applyFormat(runs, base, 0, 4, { kind: "bold" });
    expect(normalizeRuns(next, base)).toEqual([
      { text: "abcd", fontWeight: "bold" },
    ]);
  });

  it("styles the whole text when the selection is collapsed", () => {
    expect(
      applyFormat([{ text: "abcd" }], base, 2, 2, {
        kind: "color",
        value: "#ff0000",
      }),
    ).toEqual([{ text: "abcd", fill: "#ff0000" }]);
  });
});

describe("wholeElementStylePatch", () => {
  it("passes the patch through when there are no runs", () => {
    expect(wholeElementStylePatch(element({ text: "a" }), { italic: true })).toEqual({
      italic: true,
    });
  });

  it("clears fragment overrides of the changed property", () => {
    const el = element({
      text: "ab",
      runs: [
        { text: "a", fontWeight: "bold" },
        { text: "b", italic: true },
      ],
    });
    expect(wholeElementStylePatch(el, { fontWeight: "bold" })).toEqual({
      fontWeight: "bold",
      runs: [{ text: "a" }, { text: "b", italic: true }],
    });
  });

  it("drops stale runs", () => {
    const el = element({ text: "new", runs: [{ text: "old", italic: true }] });
    expect(wholeElementStylePatch(el, { italic: false })).toEqual({
      italic: false,
      runs: undefined,
    });
  });
});
