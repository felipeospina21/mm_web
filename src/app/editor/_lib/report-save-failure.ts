import type { PageData } from "../_components/types";
import {
  formatSaveError,
  httpStatusOf,
  type SaveErrorLike,
} from "./format-save-error";

/** Small, PII-free description of a save failure the server never saw. */
export interface SaveFailureReport {
  requestId?: string;
  code: string;
  httpStatus?: number;
  online?: boolean;
  approxBytes?: number;
  pages?: number;
  elements?: number;
  errorName?: string;
  errorMessage?: string;
}

/** Size/shape of a save payload: counts and approximate serialized bytes. */
export function describePayload(pages: PageData[] | undefined): {
  approxBytes?: number;
  pages?: number;
  elements?: number;
} {
  if (!Array.isArray(pages)) return {};
  let elements = 0;
  for (const page of pages) elements += page.elements?.length ?? 0;
  let approxBytes: number | undefined;
  try {
    approxBytes = JSON.stringify(pages).length;
  } catch {
    approxBytes = undefined;
  }
  return { approxBytes, pages: pages.length, elements };
}

const truncate = (value: string | undefined, max: number) =>
  value === undefined ? undefined : value.slice(0, max);

export function buildSaveFailureReport(opts: {
  error: SaveErrorLike & { name?: string };
  requestId?: string;
  pages?: PageData[];
  online?: boolean;
}): SaveFailureReport {
  const { error, requestId, pages, online } = opts;
  return {
    requestId,
    code: formatSaveError(error, requestId).code,
    httpStatus: httpStatusOf(error),
    online,
    ...describePayload(pages),
    errorName: truncate(error.cause?.name ?? error.name, 60),
    errorMessage: truncate(error.cause?.message ?? error.message, 300),
  };
}

/**
 * Fire-and-forget report to the server. Used only for failures that never got
 * a tRPC answer (network drop, platform timeout, unparseable response), which
 * the server cannot log itself. Never throws.
 */
export function sendSaveFailureReport(report: SaveFailureReport): void {
  try {
    const body = JSON.stringify(report);
    const url = "/api/client-error";
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.sendBeacon === "function"
    ) {
      const ok = navigator.sendBeacon(
        url,
        new Blob([body], { type: "application/json" }),
      );
      if (ok) return;
    }
    void fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Reporting must never affect the user flow.
  }
}
