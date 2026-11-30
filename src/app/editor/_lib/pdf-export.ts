import { jsPDF } from "jspdf";
import type {
  PageData,
  TableData,
  TemplateElement,
} from "../_components/types";
import { PAGE_HEIGHT, PAGE_WIDTH } from "../_components/types";
import { isAllowedImageSrc } from "../_components/quotation-schema";
import { alignedLineX } from "./text-align";
import { layoutRuns } from "./text-layout";
import {
  getRuns,
  hasRichRuns,
  resolveBase,
  type ResolvedTextStyle,
} from "./text-runs";

const PX_TO_PT = 0.75;
const PDF_TEXT_SCALE = 1.5;

function parseColor(color: string): [number, number, number] {
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(color.trim())?.[1];
  if (hex) {
    const normalized =
      hex.length === 3
        ? hex
            .split("")
            .map((digit) => `${digit}${digit}`)
            .join("")
        : hex;
    return [
      Number.parseInt(normalized.slice(0, 2), 16),
      Number.parseInt(normalized.slice(2, 4), 16),
      Number.parseInt(normalized.slice(4, 6), 16),
    ];
  }

  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/i.exec(color);
  if (rgb) {
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  }
  return [0, 0, 0];
}

function getFontFamily(
  fontFamily: string | undefined,
): "helvetica" | "times" | "courier" {
  const family = fontFamily?.toLowerCase() ?? "arial";
  if (family.includes("times") || family.includes("georgia")) return "times";
  if (family.includes("courier")) return "courier";
  return "helvetica";
}

function getFontStyle(
  element: TemplateElement,
): "normal" | "bold" | "italic" | "bolditalic" {
  if (element.fontWeight === "bold" && element.italic) return "bolditalic";
  if (element.fontWeight === "bold") return "bold";
  if (element.italic) return "italic";
  return "normal";
}

function wrapText(pdf: jsPDF, text: string, width: number): string[] {
  // Tolerate malformed cell data: saved quotations can contain `null`/`undefined`
  // slots (e.g. a copied line-items table shrunk below its subtotal column, then
  // serialized), which would otherwise throw on `.split`.
  const safeText = typeof text === "string" ? text : "";
  return safeText.split("\n").flatMap((line): string[] => {
    if (line.length === 0) return [""];
    // jsPDF's splitTextToSize is typed as `any`; it returns string | string[].
    const split = pdf.splitTextToSize(line, Math.max(width, 1)) as
      | string
      | string[];
    return Array.isArray(split) ? split : [split];
  });
}

function styleToPdfFont(
  style: ResolvedTextStyle,
): "normal" | "bold" | "italic" | "bolditalic" {
  if (style.bold && style.italic) return "bolditalic";
  if (style.bold) return "bold";
  if (style.italic) return "italic";
  return "normal";
}

/** Text element with per-fragment styles: shared layout, drawn segment by segment. */
function drawRichTextElement(pdf: jsPDF, element: TemplateElement): void {
  const fontSizePx = element.fontSize;
  const lineHeightPx = fontSizePx * (element.lineHeight ?? 1.2);
  const family = getFontFamily(element.fontFamily);
  const fontSizePt = fontSizePx * PDF_TEXT_SCALE * PX_TO_PT;
  const applyFont = (style: ResolvedTextStyle) => {
    pdf.setFont(family, styleToPdfFont(style));
    pdf.setFontSize(fontSizePt);
  };

  const lines = layoutRuns(
    getRuns(element),
    resolveBase(element),
    element.width,
    (text, style) => {
      applyFont(style);
      return pdf.getTextWidth(text);
    },
  );
  const maxLines = Math.max(1, Math.floor(element.height / lineHeightPx));

  lines.slice(0, maxLines).forEach((line, index) => {
    const lineX = alignedLineX(
      element.x,
      element.width,
      Math.min(line.width, element.width),
      element.align,
    );
    const baseline = element.y + fontSizePx * 0.85 + index * lineHeightPx;
    for (const segment of line.segments) {
      const x = lineX + segment.x;
      const [red, green, blue] = parseColor(segment.style.color);
      applyFont(segment.style);
      pdf.setTextColor(red, green, blue);
      pdf.text(segment.text, x, baseline);
      if (segment.style.underline) {
        const underlineY = baseline + fontSizePx * 0.08;
        pdf.setDrawColor(red, green, blue);
        pdf.setLineWidth(0.5);
        pdf.line(x, underlineY, x + segment.width, underlineY);
      }
    }
  });
}

function drawTextElement(pdf: jsPDF, element: TemplateElement): void {
  if (!element.text) return;
  if (hasRichRuns(element)) {
    drawRichTextElement(pdf, element);
    return;
  }

  const fontSizePx = element.fontSize;
  const renderedFontSizePx = fontSizePx * PDF_TEXT_SCALE;
  const lineHeightPx = fontSizePx * (element.lineHeight ?? 1.2);
  const [red, green, blue] = parseColor(element.fill);

  pdf.setFont(getFontFamily(element.fontFamily), getFontStyle(element));
  pdf.setFontSize(renderedFontSizePx * PX_TO_PT);
  pdf.setTextColor(red, green, blue);
  const maxLines = Math.max(1, Math.floor(element.height / lineHeightPx));
  const lines = wrapText(pdf, element.text, element.width).slice(0, maxLines);

  lines.forEach((line, index) => {
    const lineWidth = Math.min(pdf.getTextWidth(line), element.width);
    const x = alignedLineX(element.x, element.width, lineWidth, element.align);
    const baseline = element.y + fontSizePx * 0.85 + index * lineHeightPx;
    pdf.text(line, x, baseline);
    if (element.underline && line) {
      const width = lineWidth;
      const underlineY = baseline + fontSizePx * 0.08;
      pdf.setDrawColor(red, green, blue);
      pdf.setLineWidth(0.5);
      pdf.line(x, underlineY, x + width, underlineY);
    }
  });
}

function drawRectElement(pdf: jsPDF, element: TemplateElement): void {
  const [red, green, blue] = parseColor(element.fill);
  pdf.setFillColor(red, green, blue);
  pdf.rect(element.x, element.y, element.width, element.height, "F");
}

function drawTable(
  pdf: jsPDF,
  element: TemplateElement,
  table: TableData,
): void {
  const [borderRed, borderGreen, borderBlue] = parseColor(table.borderColor);
  const [headerRed, headerGreen, headerBlue] = parseColor(table.headerFill);
  const [headerTextRed, headerTextGreen, headerTextBlue] = parseColor(
    table.headerColor,
  );
  const rowText = parseColor("#333333");
  const tableWidth = table.colWidths.reduce((sum, width) => sum + width, 0);

  pdf.setLineWidth(0.6);
  const columnCount = table.colWidths.length;
  table.cells.forEach((row, rowIndex) => {
    let x = element.x;
    const y = element.y + rowIndex * table.rowHeight;
    // Iterate by the table's column count (not the row's length) so ragged rows
    // — a cell holding `null`/`undefined`, or more/fewer cells than columns —
    // render the real columns and never feed a non-string into wrapText.
    for (let colIndex = 0; colIndex < columnCount; colIndex += 1) {
      const cell = row[colIndex] ?? "";
      const width = table.colWidths[colIndex] ?? 0;
      if (rowIndex === 0) {
        pdf.setFillColor(headerRed, headerGreen, headerBlue);
      } else {
        pdf.setFillColor(255, 255, 255);
      }
      pdf.setDrawColor(borderRed, borderGreen, borderBlue);
      pdf.rect(x, y, width, table.rowHeight, "FD");

      const fontSizePx = table.fontSize;
      const renderedFontSizePx = fontSizePx * PDF_TEXT_SCALE;
      pdf.setFont("helvetica", rowIndex === 0 ? "bold" : "normal");
      pdf.setFontSize(renderedFontSizePx * PX_TO_PT);
      if (rowIndex === 0) {
        pdf.setTextColor(headerTextRed, headerTextGreen, headerTextBlue);
      } else {
        pdf.setTextColor(rowText[0], rowText[1], rowText[2]);
      }
      const lines = wrapText(pdf, cell, Math.max(width - 16, 1));
      const lineHeightPx = fontSizePx * 1.2;
      const visibleLines = lines.slice(
        0,
        Math.max(1, Math.floor(table.rowHeight / lineHeightPx)),
      );
      visibleLines.forEach((line, lineIndex) => {
        const blockHeight = visibleLines.length * lineHeightPx;
        const firstBaseline =
          y + (table.rowHeight - blockHeight) / 2 + fontSizePx * 0.85;
        pdf.text(line, x + 8, firstBaseline + lineIndex * lineHeightPx);
      });
      x += width;
    }
  });

  // Preserve the table's outer boundary even when rows contain fewer cells.
  pdf.setDrawColor(borderRed, borderGreen, borderBlue);
  pdf.rect(
    element.x,
    element.y,
    tableWidth,
    table.rowHeight * table.cells.length,
    "S",
  );
}

async function loadImageData(src: string): Promise<string> {
  if (src.startsWith("data:")) return src;

  // Defense-in-depth: never fetch a src that isn't an allowed same-origin path
  // (the schema blocks persisting bad values; this also protects any already
  // stored data and non-schema code paths from SSRF-adjacent fetches).
  if (!isAllowedImageSrc(src)) {
    throw new Error("Refusing to load a disallowed image src");
  }

  const response = await fetch(new URL(src, window.location.href));
  if (!response.ok) {
    throw new Error(`Image request failed with status ${response.status}`);
  }

  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("Image could not be read"));
    reader.onerror = () =>
      reject(reader.error ?? new Error("Image could not be read"));
    reader.readAsDataURL(blob);
  });
}

function getImageFormat(dataUrl: string): "PNG" | "JPEG" | "WEBP" {
  if (dataUrl.startsWith("data:image/png")) return "PNG";
  if (dataUrl.startsWith("data:image/webp")) return "WEBP";
  return "JPEG";
}

async function resizeImageData(
  dataUrl: string,
  displayWidth: number,
  displayHeight: number,
): Promise<string> {
  const image = new window.Image();
  const imageLoaded = new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("Image could not be decoded"));
  });
  image.src = dataUrl;
  await imageLoaded;

  // Keep at most 2x the PDF's rendered dimensions and avoid enlarging small sources.
  const width = Math.max(
    1,
    Math.min(image.naturalWidth, Math.ceil(displayWidth * 2)),
  );
  const height = Math.max(
    1,
    Math.min(image.naturalHeight, Math.ceil(displayHeight * 2)),
  );
  if (width === image.naturalWidth && height === image.naturalHeight)
    return dataUrl;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Image resize canvas is unavailable");

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, width, height);

  const format = getImageFormat(dataUrl);
  const mimeType =
    format === "PNG"
      ? "image/png"
      : format === "WEBP"
        ? "image/webp"
        : "image/jpeg";
  return canvas.toDataURL(mimeType, 0.92);
}

/** An image's resolved raster data + intrinsic size, ready to draw into jsPDF. */
interface ResolvedImage {
  dataUrl: string;
  format: "PNG" | "JPEG" | "WEBP";
  naturalWidth: number;
  naturalHeight: number;
}

/** Decode a data URL to its intrinsic size and package it for drawing. */
async function decodeResolvedImage(dataUrl: string): Promise<ResolvedImage> {
  const image = new window.Image();
  const imageLoaded = new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("Image could not be decoded"));
  });
  image.src = dataUrl;
  await imageLoaded;
  return {
    dataUrl,
    format: getImageFormat(dataUrl),
    naturalWidth: image.naturalWidth,
    naturalHeight: image.naturalHeight,
  };
}

/** Every image element (with a non-empty src) across all pages, in document
 * order. Pure — the unit of work the parallel loader fans out over. */
function collectImageElements(pages: PageData[]): TemplateElement[] {
  const images: TemplateElement[] = [];
  for (const page of pages) {
    for (const element of page.elements) {
      if (element.type === "image" && element.src) images.push(element);
    }
  }
  return images;
}

/**
 * Load every image in parallel, returning a map from element to its resolved
 * raster (or `null` when that image failed to load — the draw step renders a
 * placeholder for those, exactly as the old sequential path did).
 *
 * Isolation matters: one bad image must not abort the whole export, so each
 * load is caught individually (not a bare `Promise.all` that rejects on the
 * first failure). `load` is injected so this orchestration is unit-testable
 * without a real network or `window.Image`.
 */
async function resolveImages(
  elements: TemplateElement[],
  load: (element: TemplateElement) => Promise<ResolvedImage>,
): Promise<Map<TemplateElement, ResolvedImage | null>> {
  const resolved = new Map<TemplateElement, ResolvedImage | null>();
  await Promise.all(
    elements.map(async (element) => {
      try {
        resolved.set(element, await load(element));
      } catch (error) {
        console.warn(
          "PDF image could not be loaded; drawing a placeholder.",
          error,
        );
        resolved.set(element, null);
      }
    }),
  );
  return resolved;
}

/** The production image loader: proxy-fetch, downscale to the element's box,
 * then decode. Separated from {@link resolveImages} so tests can inject a fake. */
async function loadImageForElement(
  element: TemplateElement,
): Promise<ResolvedImage> {
  const sourceData = await loadImageData(element.src!);
  const dataUrl = await resizeImageData(
    sourceData,
    element.width,
    element.height,
  );
  return decodeResolvedImage(dataUrl);
}

/**
 * Draw a pre-resolved image synchronously (no awaits — the load already
 * happened in {@link resolveImages}). A missing src or a failed load both draw
 * the same grey placeholder the sequential path used.
 */
function drawImage(
  pdf: jsPDF,
  element: TemplateElement,
  resolved: ResolvedImage | null | undefined,
): void {
  if (!element.src) {
    pdf.setFillColor(238, 238, 238);
    pdf.setDrawColor(187, 187, 187);
    pdf.rect(element.x, element.y, element.width, element.height, "FD");
    return;
  }

  if (!resolved) {
    pdf.setFillColor(243, 244, 246);
    pdf.setDrawColor(209, 213, 219);
    pdf.rect(element.x, element.y, element.width, element.height, "FD");
    return;
  }

  const scale = Math.min(
    element.width / resolved.naturalWidth,
    element.height / resolved.naturalHeight,
  );
  const width = resolved.naturalWidth * scale;
  const height = resolved.naturalHeight * scale;
  pdf.addImage(
    resolved.dataUrl,
    resolved.format,
    element.x + (element.width - width) / 2,
    element.y + (element.height - height) / 2,
    width,
    height,
    undefined,
    "FAST",
  );
}

function drawElement(
  pdf: jsPDF,
  element: TemplateElement,
  images: Map<TemplateElement, ResolvedImage | null>,
): void {
  if (element.type === "text") {
    drawTextElement(pdf, element);
  } else if (element.type === "rect") {
    drawRectElement(pdf, element);
  } else if (element.type === "table" && element.table) {
    drawTable(pdf, element, element.table);
  } else if (element.type === "image") {
    drawImage(pdf, element, images.get(element));
  }
}

/** Exports text and shapes as vectors, embedding raster data only for images. */
export async function exportPagesToPdf(
  pages: PageData[],
  filename = "quotation.pdf",
): Promise<void> {
  if (pages.length === 0) {
    throw new Error("No pages to export");
  }

  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "px",
    format: [PAGE_WIDTH, PAGE_HEIGHT],
    compress: true,
  });

  // Load every image up front and in parallel; the draw loop below stays in
  // strict document order so the output is identical to the old sequential
  // path — only the (slow, I/O-bound) loads now overlap.
  const images = await resolveImages(
    collectImageElements(pages),
    loadImageForElement,
  );

  for (const [index, page] of pages.entries()) {
    if (index > 0) {
      pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT], "portrait");
    }
    for (const element of page.elements) {
      drawElement(pdf, element, images);
    }
  }

  pdf.save(filename);
}

/**
 * Pure helpers exposed for unit testing only. Not part of the public API —
 * production code uses `exportPagesToPdf`. Mirrors the `__test` convention used
 * by `line-items.ts` / `schema.ts`.
 */
export const __test = {
  parseColor,
  getFontFamily,
  getFontStyle,
  getImageFormat,
  wrapText,
  drawTextElement,
  collectImageElements,
  resolveImages,
};
