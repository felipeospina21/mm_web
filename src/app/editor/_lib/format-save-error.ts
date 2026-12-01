/**
 * Turn a `quotation.save` failure into a human-readable, shareable Spanish
 * message for the toast. The raw tRPC/Zod error is JSON that users can neither
 * read nor describe in a support capture; this maps the first meaningful issue
 * to a sentence plus a short, quotable code (e.g. `QUOT-ID-TOO-LONG`).
 *
 * Pure and framework-free (no tRPC types) so it unit-tests easily. It reads the
 * loosely-typed error defensively:
 *   - tRPC validation failures carry `error.data.zodIssues` (our trimmed
 *     projection from the server `errorFormatter`: `{ path, code, maximum }[]`),
 *     whose `path` preserves the NESTED location `.flatten()` would have lost.
 *   - The 4.5 MB Vercel body limit (a 413) is rejected by the platform BEFORE
 *     tRPC runs, so it surfaces as a non-JSON response the client fails to parse
 *     (classic `Unexpected token 'R'`). We detect it by signature.
 *
 * See docs/quotation-size-limits.md for the limits these messages describe.
 */

/** A single trimmed Zod issue as projected by the server errorFormatter. */
export interface SaveErrorIssue {
  path: Array<string | number>;
  code: string;
  maximum?: number;
}

/** The minimal, defensively-read shape of the error passed to `onError`. */
export interface SaveErrorLike {
  message?: string;
  /** Underlying error; a failed `fetch` is a `TypeError` ("Failed to fetch"). */
  cause?: { name?: string; message?: string } | null;
  /** tRPC client meta; `meta.response.status` is the HTTP status when known. */
  meta?: Record<string, unknown> | null;
  data?: {
    /** tRPC error code, e.g. "UNAUTHORIZED" / "INTERNAL_SERVER_ERROR". */
    code?: string | null;
    /** App-level support code from the server (e.g. "QUOT-DB-TIMEOUT"). */
    appCode?: string | null;
    httpStatus?: number | null;
    zodIssues?: SaveErrorIssue[] | null;
  } | null;
}

export interface FormattedSaveError {
  /** User-facing Spanish sentence for the toast. */
  message: string;
  /** Short, stable, quotable code shown in the message and loggable. */
  code: string;
  /** Per-attempt reference shown in the message when provided. */
  requestId?: string;
}

/** Generic fallback when we can't classify the failure. */
const GENERIC: FormattedSaveError = {
  message:
    "No se pudo guardar la cotización. Inténtalo de nuevo; si el problema " +
    "persiste, comparte el código con soporte. Código: QUOT-SAVE-FAILED",
  code: "QUOT-SAVE-FAILED",
};

/**
 * The 4.5 MB request-body limit. Clean, customer-facing wording; the infra
 * detail (Vercel) rides in the CODE for support/debugging, not the sentence.
 */
const TOO_LARGE: FormattedSaveError = {
  message:
    "La cotización es demasiado grande para guardarla. Reduce el número o " +
    "tamaño de las imágenes e inténtalo de nuevo. Código: QUOT-TOO-LARGE-VERCEL",
  code: "QUOT-TOO-LARGE-VERCEL",
};

/** Per-leaf-field bespoke copy for the caps a user can realistically hit. */
interface FieldRule {
  /** Spanish sentence; `{max}` is filled from the issue's `maximum`. */
  template: string;
  code: string;
}

const FIELD_RULES: Record<string, FieldRule> = {
  id: {
    template:
      "Un elemento tiene un identificador demasiado largo (máx. {max} " +
      "caracteres). Suele ocurrir al copiar y pegar un elemento muchas veces.",
    code: "QUOT-ID-TOO-LONG",
  },
  text: {
    template:
      "Un elemento tiene demasiado texto (máx. {max} caracteres). Acorta el " +
      "contenido e inténtalo de nuevo.",
    code: "QUOT-TEXT-TOO-LONG",
  },
  // Table cell text: the issue path ends at a numeric cell index inside `cells`,
  // handled specially below; this entry covers the message/code.
  cells: {
    template:
      "Una celda de tabla tiene demasiado texto (máx. {max} caracteres). " +
      "Acorta el contenido de la celda e inténtalo de nuevo.",
    code: "QUOT-CELL-TOO-LONG",
  },
  elements: {
    template:
      "Una página tiene demasiados elementos (máx. {max}). Reparte el " +
      "contenido en más páginas e inténtalo de nuevo.",
    code: "QUOT-TOO-MANY-ELEMENTS",
  },
};

const PREFIX = "No se pudo guardar: ";

/** Detect the platform 413 (body too large) from the error message signature. */
function isBodyTooLarge(message: string | undefined): boolean {
  if (!message) return false;
  const m = message.toLowerCase();
  return (
    m.includes("request entity too large") ||
    m.includes("413") ||
    m.includes("payload too large") ||
    m.includes("content too large") ||
    // The tRPC client fails to JSON.parse the plain-text 413 body ("Request…"),
    // throwing "Unexpected token 'R'" (and browser variants).
    /unexpected token .?r/i.test(message)
  );
}

/**
 * The last STRING segment of the issue path is the leaf field name (numeric
 * segments are array indices). For `["data",13,"elements",7,"id"]` -> "id";
 * for a table cell `[...,"table","cells",2,0]` the last string is "cells".
 */
function leafField(path: Array<string | number>): string | undefined {
  for (let i = path.length - 1; i >= 0; i--) {
    const seg = path[i];
    if (typeof seg === "string") return seg;
  }
  return undefined;
}

/**
 * Resolve the bespoke field rule from the issue's path SHAPE, not just its leaf
 * name — because some leaves are ambiguous:
 *   - `[...,"elements",7,"id"]`      -> element id too long
 *   - `[...,"elements",7,"text"]`    -> element text too long
 *   - `[...,"elements"]` (too_big)   -> too many elements on a page
 *   - `[...,"table","cells",2,0]`    -> cell TEXT too long (ends in two indices)
 *   - `[...,"table","cells"]`        -> too many ROWS (not handled bespoke;
 *                                       falls through to generic)
 */
function resolveRule(path: Array<string | number>): { rule: FieldRule } | null {
  const leaf = path[path.length - 1];

  // Cell text: path ends "...cells", <rowIndex>, <colIndex> (two numbers).
  const cellTextShape =
    path.length >= 3 &&
    path[path.length - 3] === "cells" &&
    typeof path[path.length - 2] === "number" &&
    typeof leaf === "number";
  if (cellTextShape) return { rule: FIELD_RULES.cells! };

  // Named leaf fields: id, text, elements (count), … but NOT "cells": a string
  // "cells" leaf is a ROW-COUNT cap, not cell text (that is the shape above).
  if (typeof leaf === "string" && leaf !== "cells") {
    const rule = FIELD_RULES[leaf];
    if (rule) return { rule };
  }
  return null;
}

const GENERIC_SENTENCE =
  "No se pudo guardar la cotización. Inténtalo de nuevo; si el problema " +
  "persiste, comparte el código con soporte.";

/** Generic sentence with a specific code suffix (e.g. `/NETWORK`). */
function generic(
  suffix: string,
  sentence = GENERIC_SENTENCE,
): FormattedSaveError {
  const code = `${GENERIC.code}/${suffix}`;
  return { message: `${sentence} Código: ${code}`, code };
}

/** Server-provided `appCode` -> bespoke copy. Unknown codes still surface. */
const APP_CODE_MESSAGES: Record<string, string> = {
  "QUOT-CLIENT-NOT-FOUND":
    "El cliente seleccionado no existe o no te pertenece. Vuelve a " +
    "seleccionar el cliente e inténtalo de nuevo.",
  "QUOT-NOT-FOUND":
    "Esta cotización no existe o no te pertenece. Es posible que se haya " +
    "eliminado o que hayas cambiado de cuenta.",
  "QUOT-DB-TIMEOUT":
    "La base de datos tardó demasiado en responder. Inténtalo de nuevo en " +
    "unos minutos.",
  "QUOT-DB-CONNECTION":
    "No se pudo conectar con la base de datos. Inténtalo de nuevo en unos " +
    "minutos.",
  "QUOT-DB-DATA":
    "La cotización contiene datos que la base de datos no acepta (por " +
    "ejemplo, caracteres no válidos). Revisa los textos e inténtalo de nuevo.",
};

const NETWORK_PATTERN =
  /failed to fetch|load failed|networkerror|network request failed|fetch failed|network connection was lost/i;

const PARSE_PATTERN =
  /unexpected token|unexpected end of json|is not valid json|unexpected non-whitespace/i;

/** HTTP status from tRPC client meta (non-tRPC responses) or error data. */
export function httpStatusOf(error: SaveErrorLike): number | undefined {
  const response = error.meta?.response as { status?: unknown } | undefined;
  const status = response?.status ?? error.data?.httpStatus;
  return typeof status === "number" ? status : undefined;
}

/**
 * True when the failure carries a tRPC error code, i.e. the request reached
 * our server and was answered by tRPC (so the server has already logged it).
 */
export function reachedTrpc(error: SaveErrorLike): boolean {
  return typeof error.data?.code === "string" && error.data.code.length > 0;
}

function classify(error: SaveErrorLike): FormattedSaveError {
  const status = httpStatusOf(error);
  const viaTrpc = reachedTrpc(error);

  // 1. Platform 413 (body too large) — never reaches tRPC. A known non-413
  // status wins over the message signature (a 408 "Request Timeout" body also
  // starts with "R").
  if (
    !viaTrpc &&
    (status === 413 || (status === undefined && isBodyTooLarge(error.message)))
  ) {
    return TOO_LARGE;
  }

  // 2. Server-provided app code (specific ownership / DB failures).
  const appCode = error.data?.appCode;
  if (typeof appCode === "string" && /^QUOT-[A-Z-]+$/.test(appCode)) {
    const sentence = APP_CODE_MESSAGES[appCode] ?? GENERIC_SENTENCE;
    return {
      message: `${PREFIX}${sentence} Código: ${appCode}`,
      code: appCode,
    };
  }

  // 3. Zod validation issue with a precise path.
  const issues = error.data?.zodIssues;
  const first = Array.isArray(issues) && issues.length > 0 ? issues[0] : null;
  if (first) {
    const resolved = resolveRule(first.path);
    if (resolved) {
      const { rule } = resolved;
      const max = first.maximum;
      const body = rule.template.replace(
        "{max}",
        max === undefined ? "el límite permitido" : String(max),
      );
      return {
        message: `${PREFIX}${body} Código: ${rule.code}`,
        code: rule.code,
      };
    }
    // Known validation shape but an unmapped field: still better than JSON.
    const field = leafField(first.path);
    return {
      message:
        `${PREFIX}un campo supera el límite permitido` +
        (field ? ` (campo: ${field})` : "") +
        `. Código: ${GENERIC.code}`,
      code: GENERIC.code,
    };
  }

  // 4. tRPC-classified failure: append the tRPC code (UNAUTHORIZED,
  // INTERNAL_SERVER_ERROR, …) so support can tell causes apart.
  const trpcCode = error.data?.code;
  if (typeof trpcCode === "string" && /^[A-Z_]+$/.test(trpcCode)) {
    return generic(trpcCode);
  }

  // From here on the request never got a tRPC answer.

  // 5. Network failure: `fetch` rejects with a TypeError ("Failed to fetch").
  const causeText = `${error.cause?.message ?? ""} ${error.message ?? ""}`;
  if (error.cause?.name === "TypeError" || NETWORK_PATTERN.test(causeText)) {
    return generic(
      "NETWORK",
      "No se pudo conectar con el servidor. Revisa tu conexión a internet e " +
        "inténtalo de nuevo; si el problema persiste, comparte el código con " +
        "soporte.",
    );
  }

  // 6. Non-tRPC HTTP response (platform / proxy / timeout).
  if (status !== undefined && status >= 400) {
    if (status === 408 || status === 504) {
      return generic(
        `HTTP-${status}`,
        "El servidor tardó demasiado en responder. Inténtalo de nuevo; si el " +
          "problema persiste, comparte el código con soporte.",
      );
    }
    if (status === 502 || status === 503) {
      return generic(
        `HTTP-${status}`,
        "El servicio no está disponible temporalmente. Inténtalo de nuevo en " +
          "unos minutos; si el problema persiste, comparte el código con soporte.",
      );
    }
    return generic(`HTTP-${status}`);
  }

  // 7. Unparseable response with no status (HTML error page, truncated body).
  if (PARSE_PATTERN.test(error.message ?? "")) return generic("BAD-RESPONSE");

  return GENERIC;
}

/**
 * Map a save failure to `{ message, code }`. Never throws; always returns a
 * displayable result. When `requestId` is given it is appended as `Ref:` so a
 * support report can be matched to the server log line.
 */
export function formatSaveError(
  error: SaveErrorLike,
  requestId?: string,
): FormattedSaveError {
  const result = classify(error);
  if (!requestId) return result;
  return {
    ...result,
    message: `${result.message} Ref: ${requestId}`,
    requestId,
  };
}
