import { ZodError } from "zod";

import { formatSaveError } from "@/app/editor/_lib/format-save-error";
import { findErrorCode } from "@/server/api/db-error";
import { AppTRPCError } from "@/server/api/errors";

import { errorFields, type LogFields } from "./logger";

/** Minimal shape of the tRPC `onError` options we read (keeps this testable). */
interface TrpcErrorLogInput {
  path: string | undefined;
  error: Error & { code?: string; cause?: unknown };
  ctx?: { session?: { user?: { id?: string } | null } | null };
  /** Validated `x-request-id` header, shown to the user as "Ref". */
  requestId?: string | null;
  /** Request body size from the `content-length` header, when present. */
  contentLength?: number | null;
  /** Raw procedure input; only counted (pages/elements), never logged. */
  input?: unknown;
}

/** Count pages/elements in a `quotation.save` input without logging values. */
export function summarizeSaveInput(
  input: unknown,
): { pages: number; elements: number } | null {
  const data = (input as { data?: unknown } | null | undefined)?.data;
  if (!Array.isArray(data)) return null;
  let elements = 0;
  for (const page of data) {
    const els = (page as { elements?: unknown } | null)?.elements;
    if (Array.isArray(els)) elements += els.length;
  }
  return { pages: data.length, elements };
}

/**
 * Build the structured fields logged for a failed tRPC call.
 *
 * Safe by construction: logs the procedure path, tRPC code, opaque user id,
 * request ref, sizes/counts, and the Zod issue PATHS/codes only. Never the
 * input or issue values, which can be large and contain client data.
 *
 * For `quotation.save` it also logs the same `QUOT-…` code the user sees in
 * the toast, so a code from a support report is searchable in the logs.
 */
export function trpcErrorFields({
  path,
  error,
  ctx,
  requestId,
  contentLength,
  input,
}: TrpcErrorLogInput): LogFields {
  const zodIssues =
    error.cause instanceof ZodError
      ? error.cause.issues.map((issue) => ({
          path: issue.path,
          code: issue.code,
          maximum:
            "maximum" in issue && typeof issue.maximum === "number"
              ? issue.maximum
              : undefined,
        }))
      : null;

  const appCode = error instanceof AppTRPCError ? error.appCode : null;

  const fields: LogFields = {
    path: path ?? null,
    trpcCode: error.code ?? null,
    appCode,
    userId: ctx?.session?.user?.id ?? null,
    requestId: requestId ?? null,
    ...errorFields(error.cause ?? error),
  };

  const dbCode = findErrorCode(error.cause);
  if (dbCode) fields.dbCode = dbCode;
  if (zodIssues) fields.zodIssues = zodIssues;

  if (path === "quotation.save") {
    fields.contentLength = contentLength ?? null;
    const summary = summarizeSaveInput(input);
    if (summary) Object.assign(fields, summary);
    fields.supportCode = formatSaveError({
      message: error.message,
      data: { code: error.code, appCode, zodIssues },
    }).code;
  }

  return fields;
}
