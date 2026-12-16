import { a, defineData, type ClientSchema } from '@aws-amplify/backend';
import { reportGuard } from '../functions/report-guard/resource';

/**
 * Clinic Compass data (AppSync + DynamoDB), per product/DATABASE.md.
 *
 * Authorization intent, deny-by-default:
 *   - Area / Clinic / OpeningHours: public read (API key). Nothing else.
 *   - Clinic / OpeningHours update: only the Cognito owner in `adminOwner`.
 *     No client create or delete — clinics are seeded by the project owner.
 *     (Residual: AppSync owner rules are row-level, so an admin could edit
 *     more fields of their OWN clinic than the thin UI offers. The Supabase
 *     preview enforces column-level grants; see docs/SECURITY.md.)
 *   - QueueReport / ClosureFlag: NO client authorization at all. Writes go
 *     through the guarded custom mutations below, reads through
 *     `recentSignals`, which projects safe fields only. A device hash cannot
 *     leak through a selection set that does not exist, and nobody can
 *     update or delete a report through the API. 7-day TTL is wired in
 *     amplify/backend.ts; the guard stamps `ttl` on every row.
 *   - Visit slips are not here. They never leave the device.
 *
 * NOT sandbox-verified yet: @aws-amplify/backend is not installed in this
 * repo and no AWS account step has been taken (day-1 card go/no-go first).
 * First `npx ampx sandbox` may need small syntax fixes — see docs/BACKEND.md.
 */

const schema = a.schema({
  Service: a.enum(['GENERAL', 'CHILD', 'MATERNAL', 'DENTAL', 'PHARMACY', 'LAB']),
  QueueBand: a.enum(['SHORT', 'MODERATE', 'LONG', 'VERY_LONG']),
  ReportSource: a.enum(['LIVE', 'OFFLINE_SYNC', 'SEED']),

  Area: a
    .model({
      name: a.string().required(),
      lat: a.float().required(),
      lng: a.float().required(),
      sortOrder: a.integer().default(0),
      clinics: a.hasMany('Clinic', 'areaId'),
    })
    .authorization((allow) => [allow.publicApiKey().to(['read'])]),

  Clinic: a
    .model({
      slug: a.string().required(),
      name: a.string().required(),
      areaId: a.id().required(),
      area: a.belongsTo('Area', 'areaId'),
      services: a.ref('Service').array().required(),
      address: a.string().required(),
      // Required on purpose: landmark directions are what people use.
      landmark: a.string().required(),
      phone: a.string(),
      lat: a.float().required(),
      lng: a.float().required(),
      isDemo: a.boolean().required().default(true),
      tempClosedUntil: a.datetime(),
      // Cognito sub of the clinic admin. Field-level rule replaces the model
      // rules, so the public API key cannot read admin identifiers.
      adminOwner: a
        .string()
        .authorization((allow) => [allow.group('clinic-admins').to(['read'])]),
      hours: a.hasMany('OpeningHours', 'clinicId'),
    })
    .secondaryIndexes((index) => [
      index('areaId').queryField('clinicsByArea'),
      index('slug').queryField('clinicBySlug'),
    ])
    .authorization((allow) => [
      allow.publicApiKey().to(['read']),
      allow.ownerDefinedIn('adminOwner').to(['read', 'update']),
    ]),

  OpeningHours: a
    .model({
      clinicId: a.id().required(),
      clinic: a.belongsTo('Clinic', 'clinicId'),
      dayOfWeek: a.integer().required(), // 0-6
      // Africa/Lagos wall clock "HH:MM". '00:00'-'00:00' = 24 hours;
      // closesAt < opensAt = overnight (tested open-now function).
      opensAt: a.string().required(),
      closesAt: a.string().required(),
      isClosed: a.boolean().required().default(false),
      // Denormalized from the clinic so owner rules work without a join.
      adminOwner: a
        .string()
        .authorization((allow) => [allow.group('clinic-admins').to(['read'])]),
    })
    .secondaryIndexes((index) => [index('clinicId').queryField('hoursByClinic')])
    .authorization((allow) => [
      allow.publicApiKey().to(['read']),
      allow.ownerDefinedIn('adminOwner').to(['read', 'update']),
    ]),

  // No .authorization(): deny-by-default means no client can read, create,
  // update or delete these models. Only the report-guard Lambda (IAM grants
  // in amplify/backend.ts) and the project owner touch the tables.
  QueueReport: a
    .model({
      clinicId: a.id().required(),
      band: a.ref('QueueBand').required(),
      deviceTokenHash: a.string().required(), // SHA-256 hex, never exposed
      reportedAt: a.datetime().required(), // clamped to server now +/- 10m
      receivedAt: a.datetime().required(),
      source: a.ref('ReportSource').required(), // server-set; SEED is owner-only
      ttl: a.integer(), // epoch seconds, 7 days
    })
    .secondaryIndexes((index) => [
      index('clinicId').sortKeys(['reportedAt']).queryField('reportsByClinicAndTime'),
      index('deviceTokenHash').sortKeys(['reportedAt']).queryField('reportsByDevice'),
    ]),

  ClosureFlag: a
    .model({
      clinicId: a.id().required(),
      deviceTokenHash: a.string().required(),
      reportedAt: a.datetime().required(),
      receivedAt: a.datetime().required(),
      ttl: a.integer(),
    })
    .secondaryIndexes((index) => [
      index('clinicId').sortKeys(['reportedAt']).queryField('closuresByClinicAndTime'),
      index('deviceTokenHash').sortKeys(['reportedAt']).queryField('closuresByDevice'),
    ]),

  GuardResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    reportedAt: a.datetime(),
  }),

  submitQueueReport: a
    .mutation()
    .arguments({
      clinicId: a.id().required(),
      band: a.string().required(), // validated in the guard, not just schema
      deviceTokenHash: a.string().required(),
      reportedAt: a.datetime(),
      offline: a.boolean(),
    })
    .returns(a.ref('GuardResult'))
    .handler(a.handler.function(reportGuard))
    .authorization((allow) => [allow.publicApiKey()]),

  submitClosureFlag: a
    .mutation()
    .arguments({
      clinicId: a.id().required(),
      deviceTokenHash: a.string().required(),
      reportedAt: a.datetime(),
      offline: a.boolean(),
    })
    .returns(a.ref('GuardResult'))
    .handler(a.handler.function(reportGuard))
    .authorization((allow) => [allow.publicApiKey()]),

  // JSON text: { reports: [...last 4h], closures: [...last 3h] }, safe
  // fields only. One call keeps the low-data budget honest.
  recentSignals: a
    .query()
    .returns(a.string())
    .handler(a.handler.function(reportGuard))
    .authorization((allow) => [allow.publicApiKey()]),
});

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: 'apiKey',
    // Rotate before judging ends; an expired key must not kill the demo.
    // The bundled seed fallback covers the gap either way.
    apiKeyAuthorizationMode: { expiresInDays: 90 },
  },
});
