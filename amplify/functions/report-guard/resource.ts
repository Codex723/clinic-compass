import { defineFunction } from '@aws-amplify/backend';

/**
 * The one guarded write path for anonymous signals. AppSync model mutations
 * for QueueReport/ClosureFlag are not authorized for any client; the custom
 * mutations in amplify/data/resource.ts land here, and this function talks
 * to DynamoDB directly with the narrow IAM grants wired in amplify/backend.ts.
 */
export const reportGuard = defineFunction({
  name: 'report-guard',
  entry: './handler.ts',
  timeoutSeconds: 15,
  memoryMB: 256,
  runtime: 20,
});
