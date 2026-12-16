import { randomUUID } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, ScanCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import {
  clampTimestamp, projectClosure, projectReport, rateLockExpiry, rateLockId,
  serverSource, signalWindow, validateArgs,
  type GuardArgs, type GuardResult,
} from './guard-core';

/**
 * Report guard. every anonymous write passes through here.
 *
 * Enforced server-side, never trusted from the client:
 *   - band is one of the four enums; device hash is SHA-256 hex;
 *   - the clinic exists;
 *   - reportedAt is clamped to server now +/- 10 minutes;
 *   - `source` is set here (LIVE / OFFLINE_SYNC). clients cannot mint SEED;
 *   - one queue report per device/clinic/30 min, one closure flag per
 *     device/clinic/3 h (so "two flags" really means two distinct devices);
 *   - 7-day TTL stamp on every signal. Reports are signals, not records.
 * Rejections return a stable code, never an internal error or stack.
 * Device hashes are stored but never returned by any operation here.
 *
 * Known residual (docs/SECURITY.md): reads below are filtered scans
 * of TTL'd, hackathon-scale tables. switch to the byClinicAndTime/byDevice
 * GSI queries once a sandbox deploy confirms the generated index names.
 */


const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const table = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`missing ${name}`); // deploy wiring bug, not client input
  return value;
};

async function scanAll(tableName: string, filter: string, values: Record<string, unknown>) {
  const items: Record<string, unknown>[] = [];
  let key: Record<string, unknown> | undefined;
  do {
    const page = await db.send(
      new ScanCommand({
        TableName: tableName,
        FilterExpression: filter,
        ExpressionAttributeValues: values,
        ExclusiveStartKey: key,
      }),
    );
    items.push(...((page.Items ?? []) as Record<string, unknown>[]));
    key = page.LastEvaluatedKey as Record<string, unknown> | undefined;
  } while (key);
  return items;
}

async function submit(args: GuardArgs, kind: 'queue' | 'closure'): Promise<GuardResult> {
  const invalid = validateArgs(args, kind);
  if (invalid) return { ok: false, code: invalid };
  const clinicId = args.clinicId as string;
  const deviceTokenHash = args.deviceTokenHash as string;
  const now = new Date();

  const clinic = await db.send(new GetCommand({ TableName: table('CLINIC_TABLE'), Key: { id: clinicId } }));
  if (!clinic.Item) return { ok: false, code: 'unknown_clinic' };

  const signalsTable = table(kind === 'queue' ? 'QUEUE_REPORT_TABLE' : 'CLOSURE_FLAG_TABLE');
  const reportedAt = clampTimestamp(args.reportedAt, now);
  const epoch = Math.floor(now.getTime() / 1000);
  try {
    // Lock claim and signal in one transaction. A parallel request from
    // the same device loses the condition and writes nothing at all.
    await db.send(new TransactWriteCommand({ TransactItems: [
      { Put: {
          TableName: signalsTable,
          ConditionExpression: 'attribute_not_exists(id) OR lockExpiresAt <= :now',
          ExpressionAttributeValues: { ':now': epoch },
          Item: { id: rateLockId(kind, clinicId, deviceTokenHash),
            lockExpiresAt: rateLockExpiry(kind, now), ttl: epoch + 7 * 24 * 60 * 60 },
      } },
      { Put: {
          TableName: signalsTable,
          ConditionExpression: 'attribute_not_exists(id)',
          Item: {
            id: randomUUID(),
            __typename: kind === 'queue' ? 'QueueReport' : 'ClosureFlag',
            clinicId, deviceTokenHash,
            reportedAt: reportedAt.toISOString(), receivedAt: now.toISOString(),
            createdAt: now.toISOString(), updatedAt: now.toISOString(),
            ttl: epoch + 7 * 24 * 60 * 60,
            ...(kind === 'queue' ? { band: args.band, source: serverSource(args.offline) } : {}),
          },
      } },
    ] }));
  } catch (error) {
    if (error instanceof Error && error.name === 'TransactionCanceledException') {
      return { ok: false, code: 'rate_limited' };
    }
    throw error;
  }
  return { ok: true, code: 'accepted', reportedAt: reportedAt.toISOString() };
}

/** Safe projection only. this is why QueueReport/ClosureFlag have no client
 *  read authorization in the schema: hashes cannot leak through a selection
 *  set that does not exist. Returned as JSON text by the custom query. */
async function recentSignals(): Promise<string> {
  const now = new Date();
  const q = signalWindow('queue', now);
  const c = signalWindow('closure', now);
  const [reports, closures] = await Promise.all([
    scanAll(table('QUEUE_REPORT_TABLE'), 'reportedAt >= :since AND reportedAt <= :until',
      { ':since': q.since, ':until': q.until }),
    scanAll(table('CLOSURE_FLAG_TABLE'), 'reportedAt >= :since AND reportedAt <= :until',
      { ':since': c.since, ':until': c.until }),
  ]);
  return JSON.stringify({
    reports: reports.map(projectReport).filter(Boolean),
    closures: closures.map(projectClosure),
  });
}

interface AppSyncEvent {
  arguments?: GuardArgs;
  info?: { fieldName?: string };
}

export const handler = async (event: AppSyncEvent): Promise<GuardResult | string> => {
  try {
    switch (event.info?.fieldName) {
      case 'submitQueueReport':
        return await submit(event.arguments ?? {}, 'queue');
      case 'submitClosureFlag':
        return await submit(event.arguments ?? {}, 'closure');
      case 'recentSignals':
        return await recentSignals();
      default:
        return { ok: false, code: 'unknown_operation' };
    }
  } catch (error) {
    // Log server-side, tell the client nothing internal.
    console.error('report-guard failed', error instanceof Error ? error.name : 'unknown');
    // A failed signal read must look failed, so the app falls back to its
    // labelled demo data instead of showing an empty, confident map.
    if (event.info?.fieldName === 'recentSignals') throw new Error('signals unavailable');
    return { ok: false, code: 'unavailable' };
  }
};
