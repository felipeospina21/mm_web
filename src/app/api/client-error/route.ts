import { NextResponse } from "next/server";

import { auth } from "@/server/auth";
import {
  CLIENT_ERROR_MAX_BYTES,
  clientSaveFailureSchema,
} from "@/server/observability/client-error";
import { log } from "@/server/observability/logger";

/**
 * Receives save failures the browser saw but the server never did (network
 * drops, platform timeouts). Signed-in users only, to keep log spam out; the
 * body is size-capped and schema-validated.
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return new NextResponse(null, { status: 401 });

  const raw = await req.text();
  if (raw.length > CLIENT_ERROR_MAX_BYTES) {
    return new NextResponse(null, { status: 413 });
  }

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const parsed = clientSaveFailureSchema.safeParse(json);
  if (!parsed.success) return new NextResponse(null, { status: 400 });

  log.warn("client.save_failed", {
    userId: session.user.id ?? null,
    ...parsed.data,
  });
  return new NextResponse(null, { status: 204 });
}
