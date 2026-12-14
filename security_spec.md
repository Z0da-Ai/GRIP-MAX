# GRIP Security Specification (Phase 0 + Delegated Admin Authorization)

## 1. Data Invariants
1. **Strict PII Isolation (current policy)**: `/users/{userId}` can be read by its owner or the active Owner membership. Delegated roles do not inherit broad user-data access.
2. **Non-Escalatable Roles**: Non-developer users can NEVER create or update a profile with `role == 'developer'`, nor mutate their own `role` field on update.
3. **Admin Config and Registry Gate (current policy)**: developer AI config requires `config.ai.manage`; admin membership records are backend-managed and client writes are always denied.
4. **Master Gate**: `/users/{userId}/preferences/{prefId}` requires the parent `/users/{userId}` document to exist and strictly belong to `request.auth.uid`.
5. **Temporal Integrity & Field Allowlisting**: All `createdAt` / `updatedAt` fields must equal `request.time`; shadow fields are rejected via `hasAll` + `hasOnly` and `affectedKeys().hasOnly(...)`.

## 2. The Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated read of `/users/u1`**: No `request.auth` -> DENIED.
2. **Cross-user PII read**: User B (`u2`) attempts `get(/users/u1)` -> DENIED.
3. **Self-assigned Developer Role on Create**: Regular user creates `/users/u2` with `role: "developer"` -> DENIED.
4. **Role Escalation on Update**: Regular user updates `/users/u2` changing `role` to `"developer"` -> DENIED.
5. **Email Spoofing Attack**: Unverified token (`email: "zodamoda2007@gmail.com"`, `email_verified: false`) reads `/developerConfig/ai` -> DENIED.
6. **Non-Developer Access to Developer Config**: Verified regular user reads or writes `/developerConfig/ai` -> DENIED.
7. **Shadow Field Injection**: Owner creates `/users/u1` with extra ghost field `isAdmin: true` -> DENIED.
8. **ID Poisoning**: Owner writes `/users/a...1500chars` or ID with spaces/slashes -> DENIED (`isValidId`).
9. **Client Timestamp Forgery**: Owner creates `/users/u1` with forged past `createdAt` != `request.time` -> DENIED.
10. **Immutable Field Mutation**: Owner updates `/users/u1` changing `createdAt` or `uid` -> DENIED.
11. **Orphaned Subcollection Write**: Owner writes `/users/u1/preferences/main` before parent `/users/u1` exists -> DENIED.
12. **Value Poisoning**: Owner updates `preferredCurrency` to invalid format `"1234567890"` or `focusSpanMin` to `9999` -> DENIED.


## Delegated Admin Authorization v2 (2026-12-13)

1. **Single Owner Bootstrap**: The only Owner is configured by the deployment operator through `GRIP_OWNER_UID`. No email address, first-user registration, or client-side role field can claim Owner. If unset, no Owner is bootstrapped. The configured UID must resolve to an email-verified Firebase Auth account.
2. **Backend-Only Membership Management**: `/admins/{uid}` records are created, changed, and revoked only by authenticated backend routes using Firebase Admin SDK. Firestore client writes to `/admins/**` are always denied.
3. **Owner-Only Membership Changes**: Only an active `owner` membership may list, grant, update, or revoke delegated memberships. Owner cannot revoke or replace their own membership through delegated-admin routes.
4. **Delegated Roles Are Permission-Bounded**: `security_admin`, `support_admin`, `operations_admin`, and `content_admin` receive fixed server-defined permission sets. The client cannot submit arbitrary permissions.
5. **Immediate Revocation**: Backend authorization reads the current membership document for each privileged request; revoked/suspended memberships are denied without relying on long-lived custom claims.
6. **No Broad PII by Delegation**: Only Owner may read other users' profiles, preferences, or workspaces through Firestore rules. Delegated support permissions do not grant raw chat or workspace access.
7. **Client UI Is Not Authority**: Admin UI visibility is derived from `/api/admin/me`; every protected server route and Firestore operation independently checks authorization.

### Added adversarial cases

13. First registered user attempts to become Owner without matching `GRIP_OWNER_UID` -> DENIED.
14. User creates or updates their own `/admins/{uid}` document -> DENIED.
15. Delegated admin attempts to grant another admin -> DENIED.
16. Delegated admin attempts to elevate their own role -> DENIED.
17. Delegated admin submits arbitrary permissions in a membership request -> DENIED/ignored; role permissions are server-defined.
18. Revoked admin calls a protected endpoint -> DENIED on the next request.
19. Support admin attempts to read another user's workspace -> DENIED.
20. Operations admin with `config.ai.manage` accesses developer AI configuration -> ALLOWED; unrelated delegated roles -> DENIED.
21. Any delegated admin attempts to delete or overwrite Owner membership -> DENIED.
22. Unverified Firebase account attempts admin API access -> DENIED.
23. Missing `GRIP_OWNER_UID` -> application may start, but no account receives Owner authority.
24. Malformed or unknown delegated role -> DENIED.

### Automated security checks (Pass 7)

25. Firebase UID parser rejects empty, malformed, and overlong identifiers.
26. Only the configured `GRIP_OWNER_UID` can satisfy Owner identity checks.
27. Missing, malformed, or multi-token Authorization headers are rejected by the bearer parser.
28. Tokens without `email_verified == true` are rejected by the verified-token policy.
29. Only the configured Owner can grant one of the four known delegated roles to a different UID.
30. Delegated users cannot grant roles, self-elevate, target the Owner UID, or request an unknown role.
31. Only the configured Owner can revoke an existing non-Owner membership; self-revocation and Owner revocation are denied.
32. Role permissions remain fixed and support access does not gain broad user-data permissions.
33. Source-wiring checks ensure AI authentication and quotas execute before JSON parsing.
34. Source-wiring checks ensure admin membership endpoints use Owner middleware and Firestore client writes to `/admins/**` and `/apiUsage/**` remain denied.

Pass 7 adds executable Node built-in test coverage for pure authorization policies and source-wiring contracts. These tests do not replace Firebase Emulator Rules tests or end-to-end API tests; those remain pending dependency installation and emulator setup.

## Pass 8 — Firestore Owner Identity Binding

23. **Canonical Owner Identity Anchor**: the trusted backend writes `/system/ownerIdentity` from `GRIP_OWNER_UID` during Owner bootstrap. The document is not client-readable or client-writable. Firestore Rules require its UID to match `request.auth.uid` before granting Owner-wide privileges.
24. **Membership Role Is Not Owner Authority**: an `/admins/{uid}` document with `role == 'owner'` is insufficient by itself. The UID must also match the active canonical Owner identity anchor.
25. **Owner Anchor Bootstrap**: deployment must configure `GRIP_OWNER_UID`; bootstrap validates the Firebase Auth account and writes both the Owner membership and canonical identity anchor using Admin SDK.
26. **Configuration Change Semantics**: changing `GRIP_OWNER_UID` rebinds the anchor on the next successful backend bootstrap. Until that bootstrap completes, the new Owner does not receive Firestore Owner privileges. The old UID loses Owner privileges once the anchor is rebound.

## Pass 10 — Backend integration and reliability hardening

- Delegated admin grant/update and revoke operations use Firestore transactions for membership reads and writes. This removes the prior stale-read window around Owner membership protection.
- Each successful delegated-admin grant/update or revoke writes a minimal `adminAudit` record in the same transaction. Audit records intentionally exclude private user content and credentials.
- Authenticated client API requests perform one forced Firebase ID-token refresh and retry only after HTTP 401. They do not automatically retry network failures, timeouts, or 5xx responses because server-side completion may be uncertain.
- Open-source model upstream error bodies are no longer echoed to clients; the backend returns a bounded generic provider failure message with HTTP status.
- Existing AI quotas remain Firestore-transactional and fail closed when the shared quota store is unavailable.
- Verification in this pass: source-level Node tests pass 21/21. Firestore Emulator tests, TypeScript/Vite build, Firebase Admin runtime, provider integration, and live deployment remain unverified until dependencies and Firebase credentials/emulator are available.
