import { z } from "zod";

/**
 * Body of `POST /api/client-error`: a save failure the browser saw but the
 * server did not (network drop, platform timeout, unparseable response).
 * Everything is bounded and PII-free; unknown keys are stripped.
 */
export const clientSaveFailureSchema = z.object({
  requestId: z
    .string()
    .regex(/^[a-z0-9]{6,16}$/)
    .optional(),
  code: z.string().regex(/^QUOT-[A-Z0-9/-]{1,60}$/),
  httpStatus: z.number().int().min(0).max(599).optional(),
  online: z.boolean().optional(),
  approxBytes: z.number().int().nonnegative().optional(),
  pages: z.number().int().nonnegative().optional(),
  elements: z.number().int().nonnegative().optional(),
  errorName: z.string().max(60).optional(),
  errorMessage: z.string().max(300).optional(),
});

export type ClientSaveFailure = z.infer<typeof clientSaveFailureSchema>;

/** Reject oversized bodies before parsing (reports are well under 1 KB). */
export const CLIENT_ERROR_MAX_BYTES = 4096;
