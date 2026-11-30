import type { TextAlign } from "../_components/types";

/**
 * Left edge at which a line of `contentWidth` should start inside a box that
 * begins at `boxX` and is `boxWidth` wide. Content wider than the box is
 * pinned to the left edge (never negative-offset), matching how it wraps.
 */
export function alignedLineX(
  boxX: number,
  boxWidth: number,
  contentWidth: number,
  align: TextAlign = "left",
): number {
  const free = Math.max(0, boxWidth - contentWidth);
  if (align === "center") return boxX + free / 2;
  if (align === "right") return boxX + free;
  return boxX;
}
