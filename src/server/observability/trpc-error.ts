import { ZodError } from "zod";

import { formatSaveError } from "@/app/editor/_lib/format-save-error";

import { errorFields, type LogFields } from "./logger";

/** Minimal shape of the tRPC `onError` options we read (keeps this testable). */
interface TrpcErrorLogInput {
  path: string | undefined;
  error: Error & { code?: string; cause?: unknown };
  ctx?: { session?: { user?: { id?: string } | null } | null };
}

/**
 * Build the structured fields logged for a failed tRPC call.
 *
 * Safe by construction: logs the procedure path, tRPC code, opaque user id,
 * and the Zod issue PATHS/codes only. Never the input or issue values, which
 * can be large and contain client data.
 *
 * For `quotation.save` it also logs the same `QUOT-…` code the user sees in
 * the toast, so a code from a support report is searchable in the logs.
 */
export function trpcErrorFields({
  path,
  error,
  ctx,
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

  const fields: LogFields = {
    path: path ?? null,
    trpcCode: error.code ?? null,
    userId: ctx?.session?.user?.id ?? null,
    ...errorFields(error.cause ?? error),
  };

  if (zodIssues) fields.zodIssues = zodIssues;

  if (path === "quotation.save") {
    fields.supportCode = formatSaveError({
      message: error.message,
      data: { code: error.code, zodIssues },
    }).code;
  }

  return fields;
}
