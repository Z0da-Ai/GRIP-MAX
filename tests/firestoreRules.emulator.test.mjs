import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc } from 'firebase/firestore';

// Must equal the --project value of the `test:rules` npm script (tests/emulatorConfig.test.mjs enforces this).
const PROJECT_ID = 'demo-grip-rules';
const OWNER_UID = 'W9wiTNJY8xeTKoIwnX0wzoLfcSm2';
const OTHER_OWNER_UID = 'other_owner_123';
const SUPPORT_UID = 'support_user_123';
const USER_UID = 'ordinary_user_123';
let env;

before(async () => {
  assert.ok(
    process.env.FIRESTORE_EMULATOR_HOST,
    'FIRESTORE_EMULATOR_HOST is not set: run this suite through `npm run test:rules` (firebase emulators:exec).',
  );
  if (process.env.GCLOUD_PROJECT) {
    assert.equal(process.env.GCLOUD_PROJECT, PROJECT_ID, 'emulator CLI project id and test project id differ');
  }
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: await readFile(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'system/ownerIdentity'), {
      uid: OWNER_UID, status: 'active', email: 'owner@example.test',
      createdAt: new Date(), updatedAt: new Date(), managedBy: 'bootstrap',
    });
    for (const [uid, role, permissions] of [
      [OWNER_UID, 'owner', ['*']],
      [OTHER_OWNER_UID, 'owner', ['*']],
      [SUPPORT_UID, 'support_admin', ['support.cases.read_limited']],
    ]) {
      await setDoc(doc(db, `admins/${uid}`), {
        uid, email: `${uid}@example.test`, role, permissions, status: 'active', createdAt: new Date(),
      });
    }
    await setDoc(doc(db, `users/${USER_UID}`), {
      uid: USER_UID, displayName: 'Test User', email: 'user@example.test', role: 'user',
      preferredCurrency: 'USD', createdAt: new Date(), updatedAt: new Date(),
    });
  });
});

after(async () => { await env?.cleanup(); });

function authed(uid) {
  return env.authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: true }).firestore();
}

test('configured Owner can read another user profile', async () => {
  await assertSucceeds(getDoc(doc(authed(OWNER_UID), `users/${USER_UID}`)));
});

test('a forged second owner membership cannot grant Owner-wide access', async () => {
  await assertFails(getDoc(doc(authed(OTHER_OWNER_UID), `users/${USER_UID}`)));
});

test('delegated support admin cannot read arbitrary user profiles', async () => {
  await assertFails(getDoc(doc(authed(SUPPORT_UID), `users/${USER_UID}`)));
});

test('ordinary user can read own profile but not another user profile', async () => {
  const db = authed(USER_UID);
  await assertSucceeds(getDoc(doc(db, `users/${USER_UID}`)));
  await assertFails(getDoc(doc(db, `users/${OWNER_UID}`)));
});

test('clients cannot read or alter the Owner identity trust anchor', async () => {
  const db = authed(OWNER_UID);
  await assertFails(getDoc(doc(db, 'system/ownerIdentity')));
  await assertFails(setDoc(doc(db, 'system/ownerIdentity'), { uid: OTHER_OWNER_UID, status: 'active' }));
});

test('clients cannot create, update, or delete admin memberships', async () => {
  const db = authed(OWNER_UID);
  await assertFails(setDoc(doc(db, 'admins/new_admin_123'), { uid: 'new_admin_123', role: 'security_admin' }));
  await assertFails(setDoc(doc(db, `admins/${SUPPORT_UID}`), { uid: SUPPORT_UID, role: 'owner' }));
});

test('clients cannot read or write server-managed AI quota counters', async () => {
  const db = authed(USER_UID);
  await assertFails(getDoc(doc(db, `apiUsage/${USER_UID}`)));
  await assertFails(setDoc(doc(db, `apiUsage/${USER_UID}`), { count: 1 }));
});
