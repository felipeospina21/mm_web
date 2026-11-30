import { describe, expect, it } from "vitest";

import {
  makeEmptyQuotationPages,
  makeMasterTemplate,
} from "../_lib/template-data";
import { freshCopyId } from "../_lib/clipboard";
import type { PageData } from "./types";
import {
  isAllowedImageSrc,
  quotationDocumentSchema,
} from "./quotation-schema";

describe("quotationDocumentSchema — real editor output (lossless round-trip)", () => {
  it("accepts the master template page unchanged", () => {
    const doc: PageData[] = [makeMasterTemplate()];
    const parsed = quotationDocumentSchema.parse(doc);
    // Lossless: parsing the real default template does not drop or alter it.
    expect(parsed).toEqual(doc);
  });

  it("accepts a full empty-quotation document (default template layout)", () => {
    const doc = makeEmptyQuotationPages();
    const parsed = quotationDocumentSchema.parse(doc);
    expect(parsed).toEqual(doc);
    expect(parsed.length).toBeGreaterThan(0);
  });
});

describe("quotationDocumentSchema — template-agnostic (open editor)", () => {
  it("round-trips text alignment and styled runs losslessly", () => {
    const doc: PageData[] = [
      {
        id: "p1",
        pageNumber: 1,
        elements: [
          {
            id: "rich",
            type: "text",
            x: 0,
            y: 0,
            width: 100,
            height: 20,
            text: "ab",
            runs: [
              { text: "a", fontWeight: "bold", fill: "#ff0000" },
              { text: "b", italic: true, underline: true },
            ],
            align: "center",
            fontSize: 12,
            fill: "#000000",
            isDraggable: true,
          },
        ],
      },
    ];
    expect(quotationDocumentSchema.parse(doc)).toEqual(doc);
  });

  it("rejects an invalid alignment or run style", () => {
    const bad = (patch: object): unknown[] => [
      {
        id: "p1",
        pageNumber: 1,
        elements: [
          {
            id: "t",
            type: "text",
            x: 0,
            y: 0,
            width: 1,
            height: 1,
            text: "a",
            fontSize: 12,
            fill: "#000",
            isDraggable: true,
            ...patch,
          },
        ],
      },
    ];
    expect(
      quotationDocumentSchema.safeParse(bad({ align: "justify" })).success,
    ).toBe(false);
    expect(
      quotationDocumentSchema.safeParse(
        bad({ runs: [{ text: "a", fontWeight: "heavy" }] }),
      ).success,
    ).toBe(false);
  });

  it("accepts a free-form page with none of the standard element IDs", () => {
    const freeForm: PageData[] = [
      {
        id: "custom-page-1",
        pageNumber: 1,
        elements: [
          {
            id: "my-own-element",
            type: "text",
            x: 10,
            y: 10,
            width: 100,
            height: 20,
            text: "anything",
            fontSize: 12,
            fill: "#000000",
            isDraggable: true,
          },
        ],
      },
    ];
    expect(() => quotationDocumentSchema.parse(freeForm)).not.toThrow();
  });
});

describe("quotationDocumentSchema — lossless unknown keys", () => {
  it("preserves an unmodeled key on an element through parse()", () => {
    const withExtra = [
      {
        id: "p1",
        pageNumber: 1,
        elements: [
          {
            id: "e1",
            type: "text",
            x: 0,
            y: 0,
            width: 10,
            height: 10,
            text: "",
            fontSize: 12,
            fill: "#000",
            isDraggable: false,
            // a field the schema does not model — must survive (future templates)
            futureConfig: { rotation: 45, locked: true },
          },
        ],
      },
    ];
    const parsed = quotationDocumentSchema.parse(withExtra);
    expect(
      (parsed[0]!.elements[0] as unknown as { futureConfig: unknown })
        .futureConfig,
    ).toEqual({ rotation: 45, locked: true });
  });
});

describe("quotationDocumentSchema — rejects structural garbage", () => {
  it("rejects a non-array document", () => {
    expect(() => quotationDocumentSchema.parse({ not: "an array" })).toThrow();
  });

  it("rejects an element missing its type", () => {
    const bad = [
      {
        id: "p1",
        pageNumber: 1,
        elements: [
          {
            id: "e1",
            // type missing
            x: 0,
            y: 0,
            width: 10,
            height: 10,
            text: "",
            fontSize: 12,
            fill: "#000",
            isDraggable: false,
          },
        ],
      },
    ];
    expect(() => quotationDocumentSchema.parse(bad)).toThrow();
  });

  it("rejects an unknown element type", () => {
    const bad = [
      {
        id: "p1",
        pageNumber: 1,
        elements: [
          {
            id: "e1",
            type: "video",
            x: 0,
            y: 0,
            width: 10,
            height: 10,
            text: "",
            fontSize: 12,
            fill: "#000",
            isDraggable: false,
          },
        ],
      },
    ];
    expect(() => quotationDocumentSchema.parse(bad)).toThrow();
  });

  it("rejects a table whose cells are not a string matrix", () => {
    const bad = [
      {
        id: "p1",
        pageNumber: 1,
        elements: [
          {
            id: "t1",
            type: "table",
            x: 0,
            y: 0,
            width: 100,
            height: 100,
            text: "",
            fontSize: 12,
            fill: "#000",
            isDraggable: false,
            table: {
              colWidths: [10, 10],
              rowHeight: 20,
              cells: [[1, 2]], // numbers, not strings
              headerFill: "#eee",
              headerColor: "#111",
              borderColor: "#ccc",
              fontSize: 10,
            },
          },
        ],
      },
    ];
    expect(() => quotationDocumentSchema.parse(bad)).toThrow();
  });
});

describe("isAllowedImageSrc (image src allowlist)", () => {
  it("allows empty, data:image, and same-origin paths", () => {
    expect(isAllowedImageSrc("")).toBe(true);
    expect(isAllowedImageSrc("data:image/png;base64,AAAA")).toBe(true);
    expect(isAllowedImageSrc("data:image/jpeg;base64,/9j/")).toBe(true);
    expect(isAllowedImageSrc("/mmedios_logo.jpg")).toBe(true);
  });

  it("rejects remote, protocol-relative, and dangerous schemes", () => {
    expect(isAllowedImageSrc("http://evil.example/x.png")).toBe(false);
    expect(isAllowedImageSrc("https://evil.example/x.png")).toBe(false);
    expect(isAllowedImageSrc("//evil.example/x.png")).toBe(false);
    expect(isAllowedImageSrc("javascript:alert(1)")).toBe(false);
    expect(isAllowedImageSrc("blob:https://evil.example/abc")).toBe(false);
    expect(isAllowedImageSrc("data:text/html,<script>")).toBe(false);
  });
});

describe("quotationDocumentSchema — image src enforcement", () => {
  const docWithSrc = (src: string) => [
    {
      id: "p1",
      pageNumber: 1,
      elements: [
        {
          id: "logo",
          type: "image",
          x: 0,
          y: 0,
          width: 10,
          height: 10,
          text: "",
          fontSize: 0,
          fill: "#000",
          isDraggable: false,
          src,
        },
      ],
    },
  ];

  it("accepts a data: image src", () => {
    expect(() =>
      quotationDocumentSchema.parse(docWithSrc("data:image/png;base64,AAAA")),
    ).not.toThrow();
  });

  it("rejects a remote http(s) image src", () => {
    expect(() =>
      quotationDocumentSchema.parse(docWithSrc("http://evil.example/x.png")),
    ).toThrow();
  });
});

/**
 * Regression guard for the element-id compounding bug (fixed by `freshCopyId`,
 * PR #24): copying a copy used to append `-copy-<ts>` to the source id until it
 * breached the schema's 200-char `id` cap and silently blocked save. This test
 * fails if EITHER the helper regresses to compounding OR the schema id cap is
 * lowered below what a copy lineage needs — i.e. it locks the two together.
 */
describe("element-id lineage stays under the save schema cap (copy/duplicate)", () => {
  // The longest id the app template builders actually produce, so the base
  // we stress is realistic rather than contrived.
  const LONGEST_REAL_BASE = "inventory-footnote-p999";

  function elementWithId(id: string): PageData[] {
    return [
      {
        id: "p1",
        pageNumber: 1,
        elements: [
          {
            id,
            type: "text",
            x: 0,
            y: 0,
            width: 10,
            height: 10,
            text: "",
            fontSize: 12,
            fill: "#000",
            isDraggable: true,
          },
        ],
      },
    ];
  }

  it("100 successive copies never exceed 200 chars and stay schema-valid", () => {
    let id = LONGEST_REAL_BASE;
    for (let i = 0; i < 100; i++) {
      id = freshCopyId(id);
      expect(id.length).toBeLessThanOrEqual(200);
      // The real schema must accept an element carrying this id, every step.
      expect(() =>
        quotationDocumentSchema.parse(elementWithId(id)),
      ).not.toThrow();
    }
  });

  it("the schema rejects an id that DOES exceed the cap (sanity on the guard)", () => {
    const tooLong = "x".repeat(201);
    expect(() =>
      quotationDocumentSchema.parse(elementWithId(tooLong)),
    ).toThrow();
  });
});
