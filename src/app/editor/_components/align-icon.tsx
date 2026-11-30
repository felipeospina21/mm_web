import type { TextAlign } from "./types";

/** Line extents (x1, x2) in a 16x16 box, longest line first, per alignment. */
const LINES: Record<TextAlign, Array<[number, number]>> = {
  left: [
    [2, 14],
    [2, 10],
    [2, 14],
    [2, 8],
  ],
  center: [
    [2, 14],
    [4, 12],
    [2, 14],
    [5, 11],
  ],
  right: [
    [2, 14],
    [6, 14],
    [2, 14],
    [8, 14],
  ],
};

/** Office-style "lines" icon for a text alignment. */
export function AlignIcon({ align }: { align: TextAlign }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="mx-auto"
    >
      {LINES[align].map(([x1, x2], index) => (
        <line
          key={index}
          x1={x1}
          x2={x2}
          y1={3 + index * 3.3}
          y2={3 + index * 3.3}
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}
