# GRIP — Authentication Implementation Pass 1

Status: source patch prepared; NOT production-validated.

## Changes

- Added Firebase Admin SDK initialization in `server.ts` using Application Default Credentials and `FIREBASE_PROJECT_ID`.
- Added shared Firebase ID-token verification middleware for the `/api/ai/*` route namespace.
- Revoked tokens are rejected (`verifyIdToken(token, true)`).
- Unverified-email accounts are rejected.
- Added `authenticatedApiFetch` in `src/firebase.ts`; it obtains the current user's Firebase ID token and attaches `Authorization: Bearer ...`.
- Migrated all seven AI client call sites to the authenticated fetch helper.
- Added `firebase-admin` to `package.json` and documented server credentials in `.env.example`.

## Important limitations / required next steps

1. `bun.lock` was not regenerated. Bun is unavailable in the working environment and an `npx bun` lockfile-only attempt timed out. A frozen Bun install will therefore require lockfile regeneration before CI/deployment.
2. No dependencies were installed; TypeScript build, lint, tests, and runtime startup were not executed.
3. No automated tests have yet been added for anonymous, invalid, expired, revoked, unverified, and valid-token requests.
4. This pass authenticates cloud AI calls; it does not yet implement rate limits, quotas, per-endpoint schema validation, or delegated-admin management endpoints.
5. Configure Application Default Credentials in the server deployment and set `FIREBASE_PROJECT_ID`. Never put a service-account private key in the browser or commit it to the repository.
6. This patch does not yet replace the client-side developer-email checks or modify Firestore rules. Those belong to the next authorization pass after Owner UID bootstrap and permission schema are finalized.

## Rollout warning

After deploying this server change, all seven cloud AI routes require a signed-in Firebase user with a verified email. The client changes in this patch must be deployed together with the server change. Deploying only one side will break cloud AI requests. Local/offline AI paths are not intentionally changed.
