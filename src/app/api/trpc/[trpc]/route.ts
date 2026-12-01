import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { type NextRequest } from "next/server";

import { env } from "@/env";
import { appRouter } from "@/server/api/root";
import { createTRPCContext } from "@/server/api/trpc";
import { isValidRequestId, REQUEST_ID_HEADER } from "@/lib/request-id";
import { log } from "@/server/observability/logger";
import { trpcErrorFields } from "@/server/observability/trpc-error";

/**
 * This wraps the `createTRPCContext` helper and provides the required context for the tRPC API when
 * handling a HTTP request (e.g. when you make requests from Client Components).
 */
const createContext = async (req: NextRequest) => {
  return createTRPCContext({
    headers: req.headers,
  });
};

const handler = (req: NextRequest) =>
  fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext: () => createContext(req),
    onError: ({ path, error, ctx, input }) => {
      if (env.NODE_ENV === "development") {
        console.error(
          `❌ tRPC failed on ${path ?? "<no-path>"}: ${error.message}`,
        );
      }
      // Always log structured (Vercel Observability); 4xx are client errors.
      const rawId = req.headers.get(REQUEST_ID_HEADER);
      const rawLength = Number(req.headers.get("content-length"));
      const fields = trpcErrorFields({
        path,
        error,
        ctx,
        input,
        requestId: isValidRequestId(rawId) ? rawId : null,
        contentLength:
          Number.isFinite(rawLength) && rawLength > 0 ? rawLength : null,
      });
      if (error.code === "INTERNAL_SERVER_ERROR") {
        log.error("trpc.error", fields);
      } else {
        log.warn("trpc.error", fields);
      }
    },
  });

export { handler as GET, handler as POST };
