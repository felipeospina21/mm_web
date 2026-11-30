import type { TemplateElement, TextRun } from "../_components/types";

/**
 * Pure helpers for per-fragment ("run") text styling.
 *
 * A text element keeps `text` (the plain string, used by the server, clipboard
 * and templates) and an optional `runs` array whose concatenated text equals
 * `text`. Runs only store *overrides* of the element-level style.
 */

export type RunStyle = Pick<
  TextRun,
  "fontWeight" | "italic" | "underline" | "fill"
>;

/** Fully resolved style of a fragment (overrides applied over the element). */
export interface ResolvedTextStyle {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: string;
}

export type FormatChange =
  | { kind: "bold" | "italic" | "underline" }
  | { kind: "color"; value: string };

/** What is uniformly true of a text range; `color` is null when mixed. */
export interface SelectionFormat {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: string | null;
}

export function resolveBase(
  element: Pick<TemplateElement, "fontWeight" | "italic" | "underline" | "fill">,
): ResolvedTextStyle {
  return {
    bold: element.fontWeight === "bold",
    italic: Boolean(element.italic),
    underline: Boolean(element.underline),
    color: element.fill,
  };
}

export function resolveRunStyle(
  run: TextRun,
  base: ResolvedTextStyle,
): ResolvedTextStyle {
  return {
    bold: run.fontWeight ? run.fontWeight === "bold" : base.bold,
    italic: run.italic ?? base.italic,
    underline: run.underline ?? base.underline,
    color: run.fill ?? base.color,
  };
}

export function sameResolvedStyle(
  a: ResolvedTextStyle,
  b: ResolvedTextStyle,
): boolean {
  return (
    a.bold === b.bold &&
    a.italic === b.italic &&
    a.underline === b.underline &&
    a.color.toLowerCase() === b.color.toLowerCase()
  );
}

export function runsText(runs: TextRun[]): string {
  return runs.map((run) => run.text).join("");
}

function hasOverride(run: TextRun): boolean {
  return (
    run.fontWeight !== undefined ||
    run.italic !== undefined ||
    run.underline !== undefined ||
    run.fill !== undefined
  );
}

/** The element's runs if they are in sync with `text`, else one plain run. */
export function getRuns(
  element: Pick<TemplateElement, "text" | "runs">,
): TextRun[] {
  const { runs, text } = element;
  if (runs && runsText(runs) === text) return runs;
  return text ? [{ text }] : [];
}

/** True when the element has valid runs that actually override something. */
export function hasRichRuns(
  element: Pick<TemplateElement, "text" | "runs">,
): boolean {
  const { runs, text } = element;
  return Boolean(runs && runsText(runs) === text && runs.some(hasOverride));
}

function makeRun(text: string, overrides: RunStyle): TextRun {
  const run: TextRun = { text };
  if (overrides.fontWeight !== undefined) run.fontWeight = overrides.fontWeight;
  if (overrides.italic !== undefined) run.italic = overrides.italic;
  if (overrides.underline !== undefined) run.underline = overrides.underline;
  if (overrides.fill !== undefined) run.fill = overrides.fill;
  return run;
}

function sameOverrides(a: TextRun, b: TextRun): boolean {
  return (
    a.fontWeight === b.fontWeight &&
    a.italic === b.italic &&
    a.underline === b.underline &&
    a.fill?.toLowerCase() === b.fill?.toLowerCase()
  );
}

function mergeAdjacent(runs: TextRun[]): TextRun[] {
  const merged: TextRun[] = [];
  for (const run of runs) {
    if (run.text.length === 0) continue;
    const last = merged.at(-1);
    if (last && sameOverrides(last, run)) last.text += run.text;
    else merged.push({ ...run });
  }
  return merged;
}

/**
 * Canonical form for storage: drops empty runs, strips overrides equal to the
 * element-level style, merges neighbours with equal overrides. Returns
 * `undefined` when nothing is overridden (the element is plain text).
 */
export function normalizeRuns(
  runs: TextRun[],
  base: ResolvedTextStyle,
): TextRun[] | undefined {
  const stripped = runs.map((run) => {
    const overrides: RunStyle = {};
    if (run.fontWeight !== undefined && (run.fontWeight === "bold") !== base.bold)
      overrides.fontWeight = run.fontWeight;
    if (run.italic !== undefined && run.italic !== base.italic)
      overrides.italic = run.italic;
    if (run.underline !== undefined && run.underline !== base.underline)
      overrides.underline = run.underline;
    if (
      run.fill !== undefined &&
      run.fill.toLowerCase() !== base.color.toLowerCase()
    )
      overrides.fill = run.fill;
    return makeRun(run.text, overrides);
  });
  const merged = mergeAdjacent(stripped);
  return merged.some(hasOverride) ? merged : undefined;
}

/** Split runs so that a run boundary exists at `offset`. */
function splitAt(runs: TextRun[], offset: number): TextRun[] {
  const out: TextRun[] = [];
  let pos = 0;
  for (const run of runs) {
    const end = pos + run.text.length;
    if (offset > pos && offset < end) {
      const cut = offset - pos;
      out.push(
        { ...run, text: run.text.slice(0, cut) },
        { ...run, text: run.text.slice(cut) },
      );
    } else {
      out.push(run);
    }
    pos = end;
  }
  return out;
}

/** Apply `style` overrides to characters in `[start, end)`. */
export function applyStyleToRange(
  runs: TextRun[],
  start: number,
  end: number,
  style: RunStyle,
): TextRun[] {
  const total = runsText(runs).length;
  const from = Math.max(0, Math.min(start, end));
  const to = Math.min(total, Math.max(start, end));
  if (from >= to) return runs;
  const split = splitAt(splitAt(runs, from), to);
  let pos = 0;
  return mergeAdjacent(
    split.map((run) => {
      const runStart = pos;
      pos += run.text.length;
      return runStart >= from && pos <= to ? { ...run, ...style } : run;
    }),
  );
}

function styleAt(runs: TextRun[], index: number): RunStyle {
  let pos = 0;
  for (const run of runs) {
    pos += run.text.length;
    if (index < pos) return makeRun("", run);
  }
  return {};
}

/**
 * Keep runs in sync with a textarea edit. The edit is located by common
 * prefix/suffix; inserted text inherits the style of the character before it
 * (or the first character when inserting at the start).
 */
export function applyTextEdit(
  runs: TextRun[],
  oldText: string,
  newText: string,
): TextRun[] {
  if (oldText === newText) return runs;
  if (runsText(runs) !== oldText) return newText ? [{ text: newText }] : [];

  const max = Math.min(oldText.length, newText.length);
  let prefix = 0;
  while (prefix < max && oldText[prefix] === newText[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < max - prefix &&
    oldText[oldText.length - 1 - suffix] === newText[newText.length - 1 - suffix]
  )
    suffix++;

  const deleteStart = prefix;
  const deleteEnd = oldText.length - suffix;
  const inserted = newText.slice(prefix, newText.length - suffix);
  const insertStyle = styleAt(runs, prefix > 0 ? prefix - 1 : 0);

  const split = splitAt(splitAt(runs, deleteStart), deleteEnd);
  const out: TextRun[] = [];
  let pos = 0;
  let didInsert = false;
  const insert = () => {
    if (didInsert) return;
    didInsert = true;
    if (inserted) out.push(makeRun(inserted, insertStyle));
  };
  for (const run of split) {
    const runStart = pos;
    pos += run.text.length;
    if (runStart >= deleteStart && pos <= deleteEnd && run.text.length > 0) {
      // Deleted fragment: the replacement goes where it started.
      insert();
      continue;
    }
    if (runStart >= deleteEnd) insert();
    out.push(run);
  }
  insert();
  return mergeAdjacent(out);
}

/** Style shared by every character in `[start, end)`. */
export function selectionFormat(
  runs: TextRun[],
  base: ResolvedTextStyle,
  start: number,
  end: number,
): SelectionFormat {
  const from = Math.min(start, end);
  const to = Math.max(start, end);
  const styles: ResolvedTextStyle[] = [];
  let pos = 0;
  for (const run of runs) {
    const runStart = pos;
    pos += run.text.length;
    if (run.text.length > 0 && runStart < to && pos > from)
      styles.push(resolveRunStyle(run, base));
  }
  if (styles.length === 0) styles.push(base);
  const firstColor = styles[0]!.color;
  return {
    bold: styles.every((s) => s.bold),
    italic: styles.every((s) => s.italic),
    underline: styles.every((s) => s.underline),
    color: styles.every(
      (s) => s.color.toLowerCase() === firstColor.toLowerCase(),
    )
      ? firstColor
      : null,
  };
}

/**
 * Apply a toolbar action to `[start, end)`. A collapsed range styles the whole
 * text. Bold/italic/underline toggle: they turn off only if the whole range
 * already has them.
 */
export function applyFormat(
  runs: TextRun[],
  base: ResolvedTextStyle,
  start: number,
  end: number,
  change: FormatChange,
): TextRun[] {
  const total = runsText(runs).length;
  const [from, to] = start === end ? [0, total] : [start, end];
  if (change.kind === "color")
    return applyStyleToRange(runs, from, to, { fill: change.value });
  const current = selectionFormat(runs, base, from, to);
  if (change.kind === "bold")
    return applyStyleToRange(runs, from, to, {
      fontWeight: current.bold ? "normal" : "bold",
    });
  if (change.kind === "italic")
    return applyStyleToRange(runs, from, to, { italic: !current.italic });
  return applyStyleToRange(runs, from, to, { underline: !current.underline });
}

const STYLE_KEYS = ["fontWeight", "italic", "underline", "fill"] as const;

/**
 * Patch for changing an element-level style (selected, not editing). The
 * change must win over any fragment overrides of the same property, so those
 * are cleared. Stale runs are dropped.
 */
export function wholeElementStylePatch(
  element: TemplateElement,
  patch: Partial<TemplateElement>,
): Partial<TemplateElement> {
  if (!element.runs) return patch;
  const touched = STYLE_KEYS.filter((key) => key in patch);
  if (touched.length === 0) return patch;
  if (runsText(element.runs) !== element.text) return { ...patch, runs: undefined };
  const cleared = element.runs.map((run) => {
    const copy: TextRun = { ...run };
    for (const key of touched) delete copy[key];
    return copy;
  });
  const base = resolveBase({ ...element, ...patch });
  return { ...patch, runs: normalizeRuns(cleared, base) };
}
