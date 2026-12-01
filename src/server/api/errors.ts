import { TRPCError } from "@trpc/server";

/**
 * A TRPCError that also carries a stable, app-level support code
 * (e.g. `QUOT-CLIENT-NOT-FOUND`). The tRPC `errorFormatter` exposes it as
 * `data.appCode`, and the editor maps it to a specific message + shareable code.
 */
export class AppTRPCError extends TRPCError {
  readonly appCode: string;

  constructor(opts: {
    code: ConstructorParameters<typeof TRPCError>[0]["code"];
    appCode: string;
    message?: string;
    cause?: unknown;
  }) {
    super({ code: opts.code, message: opts.message, cause: opts.cause });
    this.appCode = opts.appCode;
  }
}
