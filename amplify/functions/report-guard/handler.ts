import { randomUUID } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';
import {
  clampTimestamp, isRateLimited, projectClosure, projectReport,
  rateWindowMinutes, serverSource, signalWindow, validateArgs,
  type GuardArgs, type GuardResult,
} from './guard-core';

/**
 * Report guard — every anonymous write passes through here.
 *
 * Enforced server-side, never trusted from the client:
 *   - band is one of the four enums; device hash is SHA-256 hex;
 *   - the clinic exists;
 *   - reportedAt is clamped to server now +/- 10 minutes;
 *   - `source` is set here (LIVE / OFFLINE_SYNC) — clients cannot mint SEED;
 *   - one queue report per device/clinic/30 min, one closure flag per
 *     device/clinic/3 h (so "two flags" really means two distinct devices);
 *   - 7-day TTL stamp on every signal. Reports are signals, not records.
 * Rejections return a stable code, never an internal error or stack.
 * Device hashes are stored but never returned by any operation here.
 *
 * Known residuals (docs/SECURITY.md): DynamoDB has no advisory lock, so two
 * truly parallel requests from one device can both pass the rate check (the
 * Supabase RPC version locks and cannot); and reads below are filtered scans
 * of TTL'd, hackathon-scale tables — switch to the byClinicAndTime/byDevice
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
  const mine = await scanAll(signalsTable, 'clinicId = :c AND deviceTokenHash = :d', {
    ':c': clinicId,
    ':d': deviceTokenHash,
  });
  if (isRateLimited(mine.map((i) => String(i.receivedAt ?? '')), now, rateWindowMinutes(kind))) {
    return { ok: false, code: 'rate_limited' };
  }

  const reportedAt = clampTimestamp(args.reportedAt, now);
  await db.send(
    new PutCommand({
      TableName: signalsTable,
      ConditionExpression: 'attribute_not_exists(id)',
      Item: {
        id: randomUUID(),
        __typename: kind === 'queue' ? 'QueueReport' : 'ClosureFlag',
        clinicId,
        deviceTokenHash,
        reportedAt: reportedAt.toISOString(),
        receivedAt: now.toISOString(),
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        ttl: Math.floor(now.getTime() / 1000) + 7 * 24 * 60 * 60,
        ...(kind === 'queue'
          ? { band: args.band, source: serverSource(args.offline) }
          : {}),
      },
    }),
  );
  return { ok: true, code: 'accepted', reportedAt: reportedAt.toISOString() };
}

/** Safe projection only — this is why QueueReport/ClosureFlag have no client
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
    return event.info?.fieldName === 'recentSignals'
      ? JSON.stringify({ reports: [], closures: [] })
      : { ok: false, code: 'unavailable' };
  }
};
