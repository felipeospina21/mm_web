"use client";

import type Konva from "konva";
import { memo, useMemo } from "react";
import { Shape } from "react-konva";
import { alignedLineX } from "../_lib/text-align";
import { layoutRuns, type MeasureText } from "../_lib/text-layout";
import {
  getRuns,
  resolveBase,
  type ResolvedTextStyle,
} from "../_lib/text-runs";
import type { TemplateElement } from "./types";

function fontString(
  style: ResolvedTextStyle,
  fontSize: number,
  family: string,
): string {
  return `${style.italic ? "italic " : ""}${style.bold ? "bold " : ""}${fontSize}px ${family}`;
}

let measureContext: CanvasRenderingContext2D | null | undefined;

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (measureContext === undefined) {
    measureContext =
      typeof document === "undefined"
        ? null
        : document.createElement("canvas").getContext("2d");
  }
  return measureContext;
}

function makeMeasure(fontSize: number, family: string): MeasureText {
  return (text, style) => {
    const context = getMeasureContext();
    if (!context) return text.length * fontSize * 0.5;
    context.font = fontString(style, fontSize, family);
    return context.measureText(text).width;
  };
}

/** Vertical offset of the alphabetic baseline inside a line box (mirrors Konva.Text). */
function baselineOffset(
  fontSize: number,
  family: string,
  lineHeightPx: number,
): number {
  const context = getMeasureContext();
  let ascent = fontSize * 0.8;
  let descent = fontSize * 0.2;
  if (context) {
    context.font = fontString(
      { bold: false, italic: false, underline: false, color: "" },
      fontSize,
      family,
    );
    const metrics = context.measureText("M");
    ascent = metrics.fontBoundingBoxAscent ?? metrics.actualBoundingBoxAscent;
    descent =
      metrics.fontBoundingBoxDescent ?? metrics.actualBoundingBoxDescent;
  }
  return (ascent - descent) / 2 + lineHeightPx / 2;
}

type RichTextNodeProps = Konva.ShapeConfig & { element: TemplateElement };

/**
 * Text element with per-fragment styling. Konva.Text can't mix styles, so this
 * draws the wrapped lines itself. It keeps the element's id/size, so drag,
 * selection and the Transformer behave exactly as for a plain Text node.
 */
export const RichTextNode = memo(function RichTextNode({
  element,
  ...shapeProps
}: RichTextNodeProps) {
  const { text, runs, fontSize, fill, fontWeight, italic, underline } = element;
  const family = element.fontFamily ?? "Arial";
  const lineHeightPx = fontSize * (element.lineHeight ?? 1);
  const lines = useMemo(
    () =>
      layoutRuns(
        getRuns({ text, runs }),
        resolveBase({ fill, fontWeight, italic, underline }),
        element.width,
        makeMeasure(fontSize, family),
      ),
    [
      text,
      runs,
      fill,
      fontWeight,
      italic,
      underline,
      element.width,
      fontSize,
      family,
    ],
  );
  const maxLines = Math.max(1, Math.floor(element.height / lineHeightPx));

  return (
    <Shape
      {...shapeProps}
      width={element.width}
      height={element.height}
      sceneFunc={(context) => {
        const offsetY = baselineOffset(fontSize, family, lineHeightPx);
        context.setAttr("textBaseline", "alphabetic");
        lines.slice(0, maxLines).forEach((line, index) => {
          const lineX = alignedLineX(
            0,
            element.width,
            line.width,
            element.align,
          );
          const baseline = index * lineHeightPx + offsetY;
          for (const segment of line.segments) {
            const x = lineX + segment.x;
            context.setAttr("font", fontString(segment.style, fontSize, family));
            context.setAttr("fillStyle", segment.style.color);
            context.fillText(segment.text, x, baseline);
            if (segment.style.underline) {
              context.fillRect(
                x,
                baseline + Math.max(1, fontSize / 10),
                segment.width,
                Math.max(1, fontSize / 15),
              );
            }
          }
        });
      }}
      hitFunc={(context, shape) => {
        context.beginPath();
        context.rect(0, 0, element.width, element.height);
        context.closePath();
        context.fillStrokeShape(shape);
      }}
    />
  );
});
