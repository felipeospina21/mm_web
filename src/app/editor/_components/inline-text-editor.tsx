"use client";

import type { KeyboardEvent, MouseEvent, WheelEvent } from "react";
import type { TextAlign } from "./types";

export interface EditingBox {
  left: number;
  top: number;
  width: number;
  height: number;
  fontSize: number;
  color: string;
  align?: TextAlign;
}

interface InlineTextEditorProps {
  id: string;
  isCell: boolean;
  box: EditingBox;
  value: string;
  inputMode?: "numeric";
  onChange: (value: string) => void;
  onBlur: (value: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  /** Called when the textarea selection/caret changes (text editing only). */
  onSelectionChange?: (start: number, end: number) => void;
}

/** Marks the formatting toolbar; focus moving into it must not end the edit. */
const TOOLBAR_SELECTOR = "[data-format-toolbar]";

export function InlineTextEditor({
  id,
  isCell,
  box,
  value,
  inputMode,
  onChange,
  onBlur,
  onKeyDown,
  onSelectionChange,
}: InlineTextEditorProps) {
  return (
    <textarea
      key={id || "text-editor"}
      data-cell-editor={isCell ? id : undefined}
      data-inline-editor=""
      autoFocus
      className="border-primary fixed z-[100] m-0 resize-none border-2 border-dashed bg-white/95 p-0 outline-none"
      style={{
        left: box.left,
        top: box.top,
        width: box.width,
        height: box.height,
        fontSize: box.fontSize,
        color: box.color,
        textAlign: box.align,
      }}
      value={value}
      inputMode={inputMode}
      onChange={(event) => onChange(event.currentTarget.value)}
      onSelect={(event) =>
        onSelectionChange?.(
          event.currentTarget.selectionStart,
          event.currentTarget.selectionEnd,
        )
      }
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (!isCell && next instanceof Element && next.closest(TOOLBAR_SELECTOR))
          return;
        onBlur(event.currentTarget.value);
      }}
      onKeyDown={onKeyDown}
      onMouseDown={(event: MouseEvent<HTMLTextAreaElement>) =>
        event.stopPropagation()
      }
      onWheel={(event: WheelEvent<HTMLTextAreaElement>) =>
        event.stopPropagation()
      }
    />
  );
}
