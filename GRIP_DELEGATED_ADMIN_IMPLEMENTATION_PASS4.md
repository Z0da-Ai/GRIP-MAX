# GRIP Delegated Admin Authorization — Pass 4

Date: 2026-12-13

## Implemented

### Owner bootstrap
- The single Owner is provisioned from the deployment environment variable `GRIP_OWNER_UID`.
- The configured UID must resolve through Firebase Admin Auth to an email-verified account.
- Added optional `GRIP_OWNER_EMAIL` as a startup identity assertion; if set, the UID's Firebase Auth email must match it. The email does not grant authority; the UID remains the sole authority. The intended account email supplied by the project owner is configured in `.env.example`.
- If the variable is absent, the server starts without granting Owner to anyone and logs a warning.
- Bootstrap writes `/admins/{uid}` with `role: owner`, `status: active`, and `permissions: ['*']` using the Admin SDK.
- No email address, first-user registration, profile field, or client-side check can claim Owner.

### Delegated roles
Server-defined fixed permission sets:
- `security_admin`: `security.logs.read`, `users.ban`, `abuse.manage`
- `support_admin`: `support.cases.read_limited`
- `operations_admin`: `operations.settings.manage`, `config.ai.manage`
- `content_admin`: `content.manage`

The API accepts a role, not an arbitrary permission array. The backend determines permissions.

### Backend routes
All `/api/admin/**` routes require a valid, non-revoked Firebase ID token and verified email.
- `GET /api/admin/me`: returns the caller's active membership status, role, and permissions.
- `GET /api/admin/members`: Owner-only membership listing.
- `PUT /api/admin/members/:uid`: Owner-only grant/update of a delegated role. Target account must exist and have a verified email.
- `DELETE /api/admin/members/:uid`: Owner-only revocation (`status: revoked`, permissions cleared).

Owner membership cannot be replaced or revoked through delegated membership routes. Membership is read from Firestore on privileged requests, so revocation does not wait for custom-claim refresh.

### Firestore rules
- Client-side create/update/delete on `/admins/**` is denied unconditionally.
- Owner-only access to other users' profiles and workspaces is retained; delegated admins do not inherit broad PII access.
- Developer AI configuration requires the explicit `config.ai.manage` permission (Owner implicitly has all permissions).
- Legacy user profile `role: developer` is no longer accepted. User profiles are normalized to `role: user`; a legacy profile may demote itself to `user` during sync but cannot elevate itself.
- AI quota documents remain client-inaccessible.

### Frontend
- Removed the hard-coded developer email check.
- Admin UI visibility now derives from the authenticated `/api/admin/me` response.
- Developer AI configuration helpers no longer rely on a client-side email guard; Firestore Rules are authoritative.

## Static verification
10 source invariants passed, including:
- Owner bootstrap depends on `GRIP_OWNER_UID`.
- No hard-coded developer email remains in application source.
- Client writes to admin membership documents are denied.
- Fixed server-defined role permission sets exist.
- Broad PII access is Owner-only.
- Developer AI configuration is permission-gated.

## Not verified / remaining work
- TypeScript check is blocked before project compilation because dependencies are not installed; global `tsc` reports missing `vite-plugin-pwa/client` and `vite/client` type definitions.
- `bun.lock` still does not contain `firebase-admin`; regenerate it with Bun before accepting this as a reproducible build.
- Firestore Emulator tests, backend integration tests, production startup, and deployment were not run.
- No Owner UID was configured or inferred. The deployment operator must retrieve the Firebase Auth UID for the intended account and set `GRIP_OWNER_UID`; `GRIP_OWNER_EMAIL` is an additional mismatch guard, not an authorization credential.
- Owner membership-management UI is not yet built; the authenticated backend endpoints are implemented.
- The delegated role permission names are foundational policy grants; corresponding security/support/operations/content workflows still need their own narrowly scoped backend endpoints before those permissions are useful.
- The existing Firestore Rules contain many data-shape constraints that still need Emulator validation against the actual client write patterns.

## Required pre-deployment sequence
1. Set `GRIP_OWNER_UID` to the explicitly verified Firebase Auth UID.
2. Regenerate `bun.lock` using the project's Bun version.
3. Install dependencies and run `tsc --noEmit`, `vite build`, and `vitest run`.
4. Run Firestore Emulator tests for the original 12 adversarial cases and added delegated-admin cases 13–24.
5. Integration-test grant, role update, revocation, Owner protection, and cross-user PII denial.
6. Deploy backend and Firestore Rules together; do not deploy the frontend against old rules.
