import { defineAuth } from '@aws-amplify/backend';

/**
 * Cognito for clinic admins ONLY. Care seekers never create an account:
 * the whole core loop (find, rank, QR slip, queue report) is anonymous.
 *
 * Admins are created by the project owner, not by public sign-up flow in
 * the app: create the user in the Cognito console, add them to the
 * `clinic-admins` group, and set that user's sub as `adminOwner` on their
 * Clinic and OpeningHours rows. Group membership alone grants no clinic;
 * owner rules in amplify/data/resource.ts decide which clinic they can edit.
 *
 * NOTE (remaining account step, docs/BACKEND.md): after the first sandbox
 * deploy, turn OFF self-service sign-up on the user pool
 * (AdminCreateUserOnly) — defineAuth does not expose that switch, and an
 * open sign-up pool for an admin-only app is surface we do not need.
 */
export const auth = defineAuth({
  loginWith: { email: true },
  groups: ['clinic-admins'],
  userAttributes: {
    // Nothing beyond email. No names, no phone, no health data exists here.
    email: { required: true, mutable: false },
  },
});
