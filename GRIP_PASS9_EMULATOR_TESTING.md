# GRIP Pass 9 — Firestore Emulator Integration Tests

## Added
- Firebase Emulator configuration (`firebase.json`) with Firestore Rules loading from `firestore.rules`.
- `@firebase/rules-unit-testing` and `firebase-tools` development dependencies.
- `tests/firestoreRules.emulator.test.mjs`, covering configured Owner access, forged Owner membership rejection, delegated-admin least privilege, user self-access, `/system/ownerIdentity` confidentiality/integrity, client-side `/admins` mutation denial, and `/apiUsage` denial.
- `test:rules` script to launch the Firestore emulator and run the integration suite.
- Kept source-level security tests separate so the regular source suite does not fail when emulator dependencies are not installed.

## Run after installing dependencies

```bash
npm install
npm run test:security
npm run test:rules
```

The rules test script runs:

```bash
firebase emulators:exec --only firestore "node --test tests/firestoreRules.emulator.test.mjs"
```

## Test fixture
The emulator test seeds its own isolated project (`grip-rules-emulator`) with a configured Owner identity, a second forged `role: owner` membership, a support admin, and an ordinary user. Test writes use `withSecurityRulesDisabled`; assertions use authenticated client contexts with `email_verified: true`.

## Important
The emulator suite is authored but has **not been executed in this environment** because `@firebase/rules-unit-testing` and `firebase-tools` are not installed and package registry access was unavailable. The 19 source-level tests were executed and passed. Firestore Rules compilation, emulator integration, TypeScript/Vite build, and live Firebase checks remain unverified. `bun.lock` is still not regenerated; do not use Bun frozen-lockfile installation until it is synchronized.

## Pass 10 reliability changes

- Delegated admin grant/update now reads and writes membership inside one Firestore transaction, preventing a concurrent grant from overwriting a protected Owner membership based on a stale pre-transaction read.
- Delegated admin revoke now validates and updates membership inside one Firestore transaction.
- Both operations write a minimal `adminAudit` event in the same transaction. Audit events contain actor/target UIDs, action, role context, and timestamp only; no user content or credentials.
- The client API helper performs at most one forced Firebase ID-token refresh/retry after HTTP 401. It does not retry timeouts, network failures, or 5xx responses, avoiding unsafe duplicate submissions when server execution is uncertain.
- Source-level wiring tests cover the transaction/audit and token-refresh behavior. These checks do not replace Firestore Emulator or live integration tests.
