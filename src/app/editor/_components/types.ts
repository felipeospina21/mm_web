/**
 * Core data structures for the Quotation Editor.
 *
 * State is structured BY PAGE (not a flat element array) so that
 * each product gets its own page and PDF export can clip per page.
 */

export type ElementType = "text" | "rect" | "image" | "table";

/** Horizontal alignment of a text element's content. */
export type TextAlign = "left" | "center" | "right";

/**
 * A fragment of a text element's content with optional style overrides. An
 * absent override inherits the element-level value (`fontWeight`, `italic`,
 * `underline`, `fill`).
 */
export interface TextRun {
  text: string;
  fontWeight?: "normal" | "bold";
  italic?: boolean;
  underline?: boolean;
  fill?: string;
}

/**
 * Semantic role of a template element, independent of its `id`. Lets the editor
 * and server reason about an element's purpose without matching id strings.
 * Optional on `TemplateElement`: legacy documents (and free-form elements) omit
 * it and resolve via the id back-compat mapping in `_lib/element-role.ts`.
 */
export type ElementRole =
  | "product-name"
  | "product-reference"
  | "product-description"
  | "product-image"
  | "line-items"
  | "quotation-number"
  | "representative-info"
  | "footer"
  | "policies-body"
  | "customer-name"
  | "company-name";

/** A simple table: grid of cells with per-column widths */
export interface TableData {
  /** Width of each column in px; sum should equal element width */
  colWidths: number[];
  /** Uniform row height in px */
  rowHeight: number;
  /** cells[row][col] — text content of each cell */
  cells: string[][];
  /** Header row styling */
  headerFill: string;
  headerColor: string;
  borderColor: string;
  fontSize: number;
}

export interface TemplateElement {
  id: string;
  type: ElementType;
  /** Semantic purpose of the element, independent of `id`. Optional: legacy
   * documents omit it and are resolved via the id mapping in element-role.ts. */
  role?: ElementRole;
  /** Position relative to the top-left corner of the parent page */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Text content (only meaningful for type === 'text') */
  text: string;
  /**
   * Per-fragment styling for text elements. Only honoured while the runs'
   * concatenated text equals `text`; any code that rewrites `text` without
   * touching `runs` therefore safely falls back to element-level styling.
   */
  runs?: TextRun[];
  fontSize: number;
  /** Line spacing multiplier for multiline text elements. */
  lineHeight?: number;
  fill: string;
  /** Font weight for text elements ('normal' | 'bold') */
  fontWeight?: "normal" | "bold";
  /** Italic for text elements */
  italic?: boolean;
  /** Underline for text elements */
  underline?: boolean;
  /** Horizontal alignment for text elements; absent means left. */
  align?: TextAlign;
  /** Font family for text elements */
  fontFamily?: string;
  isDraggable: boolean;
  /** Whether text or table cells can be edited inline. */
  isEditable?: boolean;
  /** Whether the element can be deleted; defaults to isEditable. */
  isDeletable?: boolean;
  /** Whether a table row can be selected and deleted without editing cells. */
  isRowDeletable?: boolean;
  /** Table content (only meaningful for type === 'table') */
  table?: TableData;
  /** Image source as data URL (only meaningful for type === 'image') */
  src?: string;
}

export interface PageData {
  id: string;
  pageNumber: number;
  elements: TemplateElement[];
}

/** A color variant of a product, used to build the inventory table. */
export interface ProductVariant {
  colorName: string;
  colorHex: string;
  localInventory: number;
  zoneInventory: number;
  stock: number;
  packaging: string | null;
}

export interface Product {
  name: string;
  /** Product reference / catalog code, e.g. "tx-10". */
  reference: string;
  price: string;
  description: string;
  categories?: string[];
  /** First product image URL (main image), rendered on the product page. */
  imageUrl?: string | null;
  /** Color variants (local/zone inventory + packaging) for the inventory table. */
  variants?: ProductVariant[];
}

export interface QuotationData {
  companyName: string;
  customerName: string;
  representativeName: string;
  representativePhone: string;
  representativePhoneExtension: string;
  representativeCellphone: string;
  representativeEmail: string;
  products: Product[];
}

/** The JSONB quotation payload contains only editable canvas pages. */
export type QuotationDocument = PageData[];

/** A4 at 96 DPI */
export const PAGE_WIDTH = 794;
export const PAGE_HEIGHT = 1123;
/** Vertical gap between stacked pages */
export const PAGE_GAP = 50;
/** Dark stage background */
export const STAGE_BG = "#3a3a3a";
