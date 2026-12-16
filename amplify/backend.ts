import { defineBackend } from '@aws-amplify/backend';
import type { CfnTable } from 'aws-cdk-lib/aws-dynamodb';
import { auth } from './auth/resource';
import { data } from './data/resource';
import { reportGuard } from './functions/report-guard/resource';

/**
 * Amplify Gen 2 backend: Cognito (admins only), AppSync + DynamoDB, and one
 * guard function. No storage, no paid APIs, no RDS.
 *
 * This has NOT been deployed: the AWS account/card go/no-go in
 * product/ARCHITECTURE.md comes first, and @aws-amplify/backend is not yet a
 * dependency (amplify/ is excluded from the app tsconfig so the Next build
 * never depends on it). Setup steps: docs/BACKEND.md.
 */
const backend = defineBackend({ auth, data, reportGuard });

const tables = backend.data.resources.tables;
const guard = backend.reportGuard;

// Table names are deploy-generated; pass them, never hardcode or commit them.
guard.addEnvironment('CLINIC_TABLE', tables.Clinic.tableName);
guard.addEnvironment('QUEUE_REPORT_TABLE', tables.QueueReport.tableName);
guard.addEnvironment('CLOSURE_FLAG_TABLE', tables.ClosureFlag.tableName);

// Least privilege for the only anonymous write path: read clinics to check
// they exist, read/write signals. No access to areas, hours, or auth, and
// no delete anywhere (TTL does deletion).
// Named actions, not grantReadWriteData (which would include DeleteItem).
tables.Clinic.grant(guard.resources.lambda, 'dynamodb:GetItem');
for (const signals of [tables.QueueReport, tables.ClosureFlag]) {
  signals.grant(guard.resources.lambda, 'dynamodb:Scan', 'dynamodb:Query', 'dynamodb:PutItem', 'dynamodb:TransactWriteItems');
}

// 7-day TTL on signals. The guard stamps `ttl` (epoch seconds) on every row;
// Amplify models do not expose TTL, so set it on the CloudFormation table.
for (const table of [tables.QueueReport, tables.ClosureFlag]) {
  const cfn = table.node.defaultChild as CfnTable;
  cfn.timeToLiveSpecification = { attributeName: 'ttl', enabled: true };
}

// Admins are created by the owner only. defineAuth does not expose the
// switch, so set it on the user pool itself instead of leaving self
// sign-up open until somebody remembers a console step.
backend.auth.resources.cfnResources.cfnUserPool.adminCreateUserConfig = {
  allowAdminCreateUserOnly: true,
};
