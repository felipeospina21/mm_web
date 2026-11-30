"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type Konva from "konva";
import type { PageData, TemplateElement } from "../_components/types";
import type { EditingBox } from "../_components/inline-text-editor";
import { getPageOffset } from "../_lib/quotation-canvas-geometry";
import { computeContentTop, computeEditingBox } from "../_lib/editing-geometry";
import { nextEditableCell } from "../_lib/table-navigation";
import { isLineItems, isLineItemsId } from "../_lib/element-role";
import {
  buildCellCommitPatch,
  buildTextCommitPatch,
} from "../_lib/inline-commit";
import { LINE_ITEM_COLS } from "../_lib/line-items";
import {
  applyFormat,
  applyTextEdit,
  getRuns,
  resolveBase,
  runsText,
  selectionFormat,
  type FormatChange,
  type SelectionFormat,
} from "../_lib/text-runs";
import type { TextRun } from "../_components/types";

interface InlineEditingOptions {
  pages: PageData[];
  stageRef: { current: Konva.Stage | null };
  /** The scrollable canvas container. Used both to compute overlay positions
   * and to keep the overlay aligned with its cell while scrolling. */
  containerRef: { current: HTMLDivElement | null };
  /** Live scroll offset of the canvas container, used to keep the overlay
   * textarea aligned with its cell while the canvas scrolls. */
  scrollTopRef: { current: number };
  onElementChange: (
    pageId: string,
    elementId: string,
    patch: Partial<TemplateElement>,
  ) => void;
}

function getCellInputValue(
  value: string,
  element: TemplateElement,
  row: number,
  col: number,
): string {
  if (!isLineItems(element) || row === 0) return value;
  if (col === LINE_ITEM_COLS.quantity) return value.replace(/\D/g, "");
  if (col === LINE_ITEM_COLS.price) return value.replace(/[^\d-]/g, "");
  return value;
}

export function useInlineEditing({
  pages,
  stageRef,
  containerRef,
  scrollTopRef,
  onElementChange,
}: InlineEditingOptions) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingBox, setEditingBox] = useState<EditingBox | null>(null);
  const [editingCell, setEditingCell] = useState<{
    row: number;
    col: number;
  } | null>(null);
  const [editingTextValue, setEditingTextValue] = useState("");
  const [editingCellValue, setEditingCellValue] = useState("");
  const editingCellValueRef = useRef("");
  /** Working styled runs of the text element being edited (always in sync
   * with `editingTextValue`), plus the textarea selection they apply to. */
  const editingRunsRef = useRef<TextRun[]>([]);
  const selectionRef = useRef({ start: 0, end: 0 });
  /** Style shared by the current selection, for the toolbar's active states. */
  const [editingFormat, setEditingFormat] = useState<SelectionFormat | null>(
    null,
  );
  /**
   * Top of the active overlay in *content space* — i.e. the viewport `top`
   * the textarea would have if the canvas were scrolled to the top. The
   * canvas renders its Konva layer with `y={-scrollTop}` while the Stage
   * container itself is `position: sticky; top: 0`, so the on-screen cell
   * moves by `-scrollTop`. We store the un-scrolled top here and subtract the
   * live scroll offset so the textarea tracks the cell as the user scrolls.
   */
  const contentTopRef = useRef(0);

  const resetEditing = useCallback(() => {
    setEditingId(null);
    setEditingCell(null);
    setEditingTextValue("");
    setEditingCellValue("");
    editingCellValueRef.current = "";
    editingRunsRef.current = [];
    selectionRef.current = { start: 0, end: 0 };
    setEditingFormat(null);
    setEditingBox(null);
  }, []);

  /** Recompute the toolbar's selection format; no-op when nothing changed. */
  const syncFormat = useCallback(
    (element: TemplateElement | undefined) => {
      if (!element) return;
      const { start, end } = selectionRef.current;
      const next = selectionFormat(
        editingRunsRef.current,
        resolveBase(element),
        start,
        end,
      );
      setEditingFormat((current) =>
        current?.bold === next.bold &&
        current.italic === next.italic &&
        current.underline === next.underline &&
        current.color === next.color
          ? current
          : next,
      );
    },
    [],
  );

  const findElement = useCallback(
    (id: string | null) =>
      id
        ? pages
            .flatMap((page) => page.elements)
            .find((element) => element.id === id)
        : undefined,
    [pages],
  );

  /**
   * While an overlay is open, keep its `top` aligned with the underlying cell
   * as the canvas container scrolls. Without this the fixed-position textarea
   * would stay put and drift out of bounds of its cell.
   */
  useEffect(() => {
    if (!editingId) return;
    const container = containerRef.current;
    if (!container) return;
    const sync = () => {
      setEditingBox((current) =>
        current
          ? { ...current, top: contentTopRef.current - container.scrollTop }
          : current,
      );
    };
    container.addEventListener("scroll", sync, { passive: true });
    return () => container.removeEventListener("scroll", sync);
  }, [editingId, containerRef]);

  const openTextEditor = useCallback(
    (page: PageData, element: TemplateElement) => {
      const stage = stageRef.current;
      if (!stage) return;
      const stageBox = stage.container().getBoundingClientRect();
      const offset = getPageOffset(page.pageNumber);
      const scrollTop = scrollTopRef.current;
      contentTopRef.current = computeContentTop({
        stageTop: stageBox.top,
        offsetY: offset.y,
        elementY: element.y,
      });
      setEditingId(element.id);
      setEditingCell(null);
      setEditingTextValue(element.text);
      editingRunsRef.current = getRuns(element);
      selectionRef.current = {
        start: element.text.length,
        end: element.text.length,
      };
      syncFormat(element);
      setEditingBox(
        computeEditingBox({
          stageLeft: stageBox.left,
          offsetX: offset.x,
          elementX: element.x,
          contentTop: contentTopRef.current,
          scrollTop,
          width: element.width,
          height: element.height,
          fontSize: element.fontSize,
          color: element.fill,
          align: element.align,
        }),
      );
    },
    [stageRef, scrollTopRef, syncFormat],
  );

  const openCellEditor = useCallback(
    (page: PageData, element: TemplateElement, row: number, col: number) => {
      const stage = stageRef.current;
      if (!stage || !element.table || !element.isEditable) return;
      if (isLineItems(element) && col === LINE_ITEM_COLS.subtotal)
        return;
      const stageBox = stage.container().getBoundingClientRect();
      const offset = getPageOffset(page.pageNumber);
      const scrollTop = scrollTopRef.current;
      const { colWidths, rowHeight } = element.table;
      const value = getCellInputValue(
        element.table.cells[row]?.[col] ?? "",
        element,
        row,
        col,
      );
      contentTopRef.current = computeContentTop({
        stageTop: stageBox.top,
        offsetY: offset.y,
        elementY: element.y,
        row,
        rowHeight,
      });
      setEditingId(element.id);
      setEditingCell({ row, col });
      setEditingTextValue("");
      setEditingCellValue(value);
      editingCellValueRef.current = value;
      setEditingBox(
        computeEditingBox({
          stageLeft: stageBox.left,
          offsetX: offset.x,
          elementX: element.x,
          contentTop: contentTopRef.current,
          scrollTop,
          width: colWidths[col] ?? 0,
          height: rowHeight,
          fontSize: element.table.fontSize,
          color: row === 0 ? element.table.headerColor : "#333333",
          colWidths,
          col,
        }),
      );
    },
    [stageRef, scrollTopRef],
  );

  const commitTextEdit = useCallback(
    (newText: string) => {
      if (editingId) {
        const page = pages.find((item) =>
          item.elements.some((element) => element.id === editingId),
        );
        const element = page?.elements.find((item) => item.id === editingId);
        if (page && element) {
          // Null patch = no real change (e.g. Esc, or blur without typing):
          // skip the write so the draft isn't dirtied and no empty undo step
          // is pushed.
          const runs =
            runsText(editingRunsRef.current) === newText
              ? editingRunsRef.current
              : [{ text: newText }];
          const patch = editingCell
            ? buildCellCommitPatch(element, editingCell, newText)
            : buildTextCommitPatch(element, newText, runs);
          if (patch) onElementChange(page.id, editingId, patch);
        }
      }
      resetEditing();
    },
    [editingId, editingCell, onElementChange, pages, resetEditing],
  );

  const handleEditorChange = useCallback(
    (raw: string) => {
      if (!editingCell) {
        editingRunsRef.current = applyTextEdit(
          editingRunsRef.current,
          runsText(editingRunsRef.current),
          raw,
        );
        setEditingTextValue(raw);
        syncFormat(findElement(editingId));
        return;
      }
      const lineItems =
        isLineItemsId(editingId) && editingCell.row > 0;
      const value =
        lineItems &&
        (editingCell.col === LINE_ITEM_COLS.quantity ||
          editingCell.col === LINE_ITEM_COLS.price)
          ? raw.replace(/\D/g, "")
          : raw;
      editingCellValueRef.current = value;
      setEditingCellValue(value);
    },
    [editingCell, editingId, findElement, syncFormat],
  );

  /** Track the textarea selection (a ref, so caret moves don't re-render). */
  const handleEditorSelect = useCallback(
    (start: number, end: number) => {
      if (editingCell) return;
      selectionRef.current = { start, end };
      syncFormat(findElement(editingId));
    },
    [editingCell, editingId, findElement, syncFormat],
  );

  /** Apply a toolbar style to the selection (whole text when collapsed). */
  const applyEditingFormat = useCallback(
    (change: FormatChange) => {
      const element = findElement(editingId);
      if (!element || editingCell) return;
      const { start, end } = selectionRef.current;
      editingRunsRef.current = applyFormat(
        editingRunsRef.current,
        resolveBase(element),
        start,
        end,
        change,
      );
      syncFormat(element);
    },
    [editingCell, editingId, findElement, syncFormat],
  );

  const handleEditorKeyDown = useCallback(
    (event: KeyboardEvent<HTMLTextAreaElement>, currentValue: string) => {
      if (event.key === "Tab" && editingCell) {
        event.preventDefault();
        const page = pages.find((item) =>
          item.elements.some((element) => element.id === editingId),
        );
        const element = page?.elements.find((item) => item.id === editingId);
        const table = element?.table;
        if (!page || !element || !table) return;

        const next = nextEditableCell(
          table,
          editingCell,
          isLineItems(element),
        );
        if (!next) return;
        const nextRow = next.row;
        const nextCol = next.col;

        const { colWidths, rowHeight } = table;
        const patch = buildCellCommitPatch(element, editingCell, currentValue);
        if (patch) onElementChange(page.id, element.id, patch);

        const stage = stageRef.current;
        if (!stage) return;
        const stageBox = stage.container().getBoundingClientRect();
        const offset = getPageOffset(page.pageNumber);
        const scrollTop = scrollTopRef.current;
        const nextValue = getCellInputValue(
          table.cells[nextRow]?.[nextCol] ?? "",
          element,
          nextRow,
          nextCol,
        );
        contentTopRef.current = computeContentTop({
          stageTop: stageBox.top,
          offsetY: offset.y,
          elementY: element.y,
          row: nextRow,
          rowHeight,
        });
        setEditingCell({ row: nextRow, col: nextCol });
        setEditingCellValue(nextValue);
        editingCellValueRef.current = nextValue;
        setEditingBox(
          computeEditingBox({
            stageLeft: stageBox.left,
            offsetX: offset.x,
            elementX: element.x,
            contentTop: contentTopRef.current,
            scrollTop,
            width: colWidths[nextCol] ?? 0,
            height: rowHeight,
            fontSize: table.fontSize,
            color: nextRow === 0 ? table.headerColor : "#333333",
            colWidths,
            col: nextCol,
          }),
        );
        return;
      }

      if (event.key === "Escape") {
        event.preventDefault();
        // Text: discard the edit (text and styled runs) without committing.
        if (!editingCell) {
          resetEditing();
          return;
        }
        const element = pages
          .flatMap((page) => page.elements)
          .find((item) => item.id === editingId);
        commitTextEdit(
          element?.table?.cells[editingCell.row]?.[editingCell.col] ?? "",
        );
      }
    },
    [
      commitTextEdit,
      editingCell,
      editingId,
      onElementChange,
      pages,
      resetEditing,
      stageRef,
      scrollTopRef,
    ],
  );

  const editingElement = !editingCell ? findElement(editingId) : undefined;

  return {
    editingId,
    editingBox:
      editingBox && editingElement
        ? { ...editingBox, align: editingElement.align }
        : editingBox,
    editingCell,
    editingFormat: editingCell ? null : editingFormat,
    handleEditorSelect,
    applyEditingFormat,
    editingTextValue,
    editingCellValue,
    inputMode:
      editingCell &&
      isLineItemsId(editingId) &&
      editingCell.row > 0 &&
      (editingCell.col === LINE_ITEM_COLS.quantity ||
        editingCell.col === LINE_ITEM_COLS.price)
        ? ("numeric" as const)
        : undefined,
    editorValue: editingCell ? editingCellValue : editingTextValue,
    openTextEditor,
    openCellEditor,
    commitTextEdit,
    handleEditorChange,
    handleEditorKeyDown,
  };
}
