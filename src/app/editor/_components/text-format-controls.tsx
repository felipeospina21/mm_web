"use client";

import type { MouseEvent } from "react";
import { AlignIcon } from "./align-icon";
import type { TemplateElement, TextAlign } from "./types";
import {
  wholeElementStylePatch,
  type FormatChange,
  type SelectionFormat,
} from "../_lib/text-runs";

const ALIGNMENTS: Array<{ value: TextAlign; label: string }> = [
  { value: "left", label: "Alinear a la izquierda" },
  { value: "center", label: "Centrar" },
  { value: "right", label: "Alinear a la derecha" },
];

const FONT_SIZES = [10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48];
const FONT_FAMILIES = [
  "Arial",
  "Helvetica",
  "Times New Roman",
  "Georgia",
  "Courier New",
  "Verdana",
  "system-ui",
];

interface TextFormatControlsProps {
  element: TemplateElement;
  patch: (patch: Partial<TemplateElement>) => void;
  /** Set while the element's text is being edited inline: bold / italic /
   * underline / color then act on the textarea selection. */
  textEditing?: TextEditingFormat;
}

/** Bridge between the toolbar and the inline text editor's selection. */
export interface TextEditingFormat {
  format: SelectionFormat;
  onApply: (change: FormatChange) => void;
}

/** Keeps the textarea focused (and its selection) when a toolbar button is pressed. */
function keepEditorFocus(event: MouseEvent) {
  event.preventDefault();
}

/** Font family / size / bold / italic / underline / color controls. */
export function TextFormatControls({
  element,
  patch,
  textEditing,
}: TextFormatControlsProps) {
  const bold = textEditing
    ? textEditing.format.bold
    : element.fontWeight === "bold";
  const italic = textEditing ? textEditing.format.italic : element.italic;
  const underline = textEditing
    ? textEditing.format.underline
    : element.underline;
  const color = textEditing
    ? (textEditing.format.color ?? element.fill)
    : element.fill;
  /** Element-level change: fragment overrides of the same property are cleared. */
  const patchStyle = (stylePatch: Partial<TemplateElement>) =>
    patch(wholeElementStylePatch(element, stylePatch));
  return (
    <>
      <label className="flex items-center gap-1 text-xs text-neutral-700">
        Fuente
        <select
          value={element.fontFamily ?? "Arial"}
          onChange={(e) => patch({ fontFamily: e.target.value })}
          className="ml-1 rounded border border-neutral-300 px-1 py-0.5"
        >
          {FONT_FAMILIES.map((family) => (
            <option key={family} value={family}>
              {family}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-1 text-xs text-neutral-700">
        Tamaño
        <select
          value={element.fontSize}
          onChange={(e) => patch({ fontSize: Number(e.target.value) })}
          className="ml-1 rounded border border-neutral-300 px-1 py-0.5"
        >
          {FONT_SIZES.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
      </label>
      <button
        className={`h-7 w-7 rounded border border-neutral-300 bg-neutral-100 text-[13px] ${
          bold ? "font-extrabold" : "font-normal"
        }`}
        title="Negrita"
        aria-pressed={bold}
        onMouseDown={keepEditorFocus}
        onClick={() =>
          textEditing
            ? textEditing.onApply({ kind: "bold" })
            : patchStyle({ fontWeight: bold ? "normal" : "bold" })
        }
      >
        B
      </button>
      <button
        className={`h-7 w-7 rounded border border-neutral-300 bg-neutral-100 text-[13px] ${
          italic ? "italic" : ""
        }`}
        title="Cursiva"
        aria-pressed={italic}
        onMouseDown={keepEditorFocus}
        onClick={() =>
          textEditing
            ? textEditing.onApply({ kind: "italic" })
            : patchStyle({ italic: !italic })
        }
      >
        I
      </button>
      <button
        className={`h-7 w-7 rounded border border-neutral-300 bg-neutral-100 text-[13px] ${
          underline ? "underline" : ""
        }`}
        title="Subrayado"
        aria-pressed={underline}
        onMouseDown={keepEditorFocus}
        onClick={() =>
          textEditing
            ? textEditing.onApply({ kind: "underline" })
            : patchStyle({ underline: !underline })
        }
      >
        U
      </button>
      <div className="flex gap-0.5" role="group" aria-label="Alineación">
        {ALIGNMENTS.map(({ value, label }) => (
          <button
            key={value}
            className={`h-7 w-7 rounded border ${
              (element.align ?? "left") === value
                ? "border-neutral-500 bg-neutral-300"
                : "border-neutral-300 bg-neutral-100"
            }`}
            title={label}
            aria-label={label}
            aria-pressed={(element.align ?? "left") === value}
            onMouseDown={keepEditorFocus}
            onClick={() => patch({ align: value })}
          >
            <AlignIcon align={value} />
          </button>
        ))}
      </div>
      <label className="flex items-center gap-1 text-xs text-neutral-700">
        Color
        <input
          type="color"
          value={color}
          onChange={(e) =>
            textEditing
              ? textEditing.onApply({ kind: "color", value: e.target.value })
              : patchStyle({ fill: e.target.value })
          }
          className="h-6 w-8 cursor-pointer border-none bg-transparent"
        />
      </label>
    </>
  );
}
