import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_SYNC_BATCH_SIZE } from "@/lib/offline/sync/sync.types";
import { requireAuth } from "@/server/lib/auth";
import { handleRouteError, readJsonBody } from "@/server/lib/http";
import { processSyncPushBatch } from "@/server/modules/sync";

const pushOperationSchema = z.object({
  id: z.string().min(1).max(128),
  entity: z.string().min(1).max(64),
  entityId: z.string().min(1).max(160),
  operation: z.enum(["create", "update", "delete", "upsert"]),
  payload: z.record(z.string(), z.unknown()).default({}),
  idempotencyKey: z.string().min(1).max(220),
  conflictStrategy: z.enum(["server_revision_lww", "idempotent_upsert"]),
  baseServerRevision: z.number().int().min(0).nullable().optional().default(null),
  clientUpdatedAt: z.number().int().min(0),
});

const pushBatchSchema = z.object({
  operations: z.array(pushOperationSchema).min(0).max(MAX_SYNC_BATCH_SIZE),
});

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const raw = await readJsonBody(request);
    const parsed = pushBatchSchema.parse(raw);

    const response = await processSyncPushBatch(user, parsed.operations);
    return NextResponse.json(response);
  } catch (err) {
    return handleRouteError(err);
  }
}
