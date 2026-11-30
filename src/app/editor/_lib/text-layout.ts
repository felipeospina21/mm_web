import type { TextRun } from "../_components/types";
import {
  resolveRunStyle,
  sameResolvedStyle,
  type ResolvedTextStyle,
} from "./text-runs";

/**
 * Word-wrapping layout for styled runs. Pure: text measurement is injected so
 * the canvas (2D context) and the PDF (jsPDF) share one line-breaking
 * algorithm and can't drift apart.
 */

export interface LaidOutSegment {
  text: string;
  style: ResolvedTextStyle;
  /** Offset from the line's left edge (before alignment). */
  x: number;
  width: number;
}

export interface LaidOutLine {
  segments: LaidOutSegment[];
  width: number;
}

export type MeasureText = (text: string, style: ResolvedTextStyle) => number;

interface Piece {
  text: string;
  style: ResolvedTextStyle;
}

/** A word may span several styled pieces (e.g. half of it bold); it wraps as one unit. */
interface Token {
  pieces: Piece[];
  kind: "word" | "space" | "newline";
}

function tokenize(runs: TextRun[], base: ResolvedTextStyle): Token[] {
  const tokens: Token[] = [];
  for (const run of runs) {
    const style = resolveRunStyle(run, base);
    for (const match of run.text.matchAll(/\n|[^\S\n]+|\S+/g)) {
      const text = match[0];
      const kind =
        text === "\n" ? "newline" : /^\s/.test(text) ? "space" : "word";
      const previous = tokens.at(-1);
      if (kind === "word" && previous?.kind === "word" && match.index === 0) {
        previous.pieces.push({ text, style });
      } else {
        tokens.push({ pieces: [{ text, style }], kind });
      }
    }
  }
  return tokens;
}

export function layoutRuns(
  runs: TextRun[],
  base: ResolvedTextStyle,
  maxWidth: number,
  measure: MeasureText,
): LaidOutLine[] {
  const lines: LaidOutLine[] = [];
  let segments: LaidOutSegment[] = [];
  let x = 0;
  let softWrapped = false;

  const push = (text: string, style: ResolvedTextStyle, width: number) => {
    const last = segments.at(-1);
    if (last && sameResolvedStyle(last.style, style)) {
      last.text += text;
      last.width += width;
    } else {
      segments.push({ text, style, x, width });
    }
    x += width;
  };

  const endLine = () => {
    // Trailing whitespace is not drawn and doesn't count towards alignment.
    for (let last = segments.at(-1); last; last = segments.at(-1)) {
      const trimmed = last.text.trimEnd();
      if (trimmed.length === 0) {
        segments.pop();
      } else {
        if (trimmed !== last.text) {
          last.text = trimmed;
          last.width = measure(trimmed, last.style);
        }
        break;
      }
    }
    const tail = segments.at(-1);
    lines.push({ segments, width: tail ? tail.x + tail.width : 0 });
    segments = [];
    x = 0;
  };

  for (const token of tokenize(runs, base)) {
    if (token.kind === "newline") {
      endLine();
      softWrapped = false;
      continue;
    }
    if (token.kind === "space") {
      if (x === 0 && softWrapped) continue;
      for (const piece of token.pieces)
        push(piece.text, piece.style, measure(piece.text, piece.style));
      continue;
    }
    const widths = token.pieces.map((p) => measure(p.text, p.style));
    const width = widths.reduce((sum, w) => sum + w, 0);
    const lineHasContent = segments.some((s) => s.text.trim().length > 0);
    if (lineHasContent && x + width > maxWidth) {
      endLine();
      softWrapped = true;
    }
    token.pieces.forEach((piece, index) =>
      push(piece.text, piece.style, widths[index]!),
    );
  }
  if (segments.length > 0) endLine();
  return lines;
}
