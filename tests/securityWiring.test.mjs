import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');

test('AI routes authenticate and enforce shared quotas before parsing bodies', () => {
  assert.match(server, /app\.use\(\s*'\/api\/ai',\s*requireFirebaseAuth\(firebaseAdmin\.auth\),\s*createAiUsageLimiter\(firebaseAdmin\.db\),\s*express\.json\(\{ limit: '1mb' \}\)/s);
});

test('Firebase ID tokens are checked for revocation and verified email', () => {
  assert.match(server, /verifyIdToken\(token, true\)/);
  assert.match(server, /isVerifiedDecodedToken\(decoded\)/);
});

test('admin membership list, grant, and revoke endpoints are Owner-gated', () => {
  assert.match(server, /app\.get\('\/api\/admin\/members',\s*ownerOnly/);
  assert.match(server, /app\.put\('\/api\/admin\/members\/:uid',\s*ownerOnly/);
  assert.match(server, /app\.delete\('\/api\/admin\/members\/:uid',\s*ownerOnly/);
});

test('Owner-only backend routes also compare the caller to configured Owner UID', () => {
  assert.match(server, /isConfiguredOwner\(uid, configuredOwnerUid\)/);
  assert.match(server, /configuredOwnerUid: process\.env\.GRIP_OWNER_UID/);
});

test('Firestore client writes to admin memberships and quota counters are denied', () => {
  assert.match(rules, /match \/admins\/\{adminUid\}[\s\S]*?allow create, update, delete: if false;/);
  assert.match(rules, /match \/apiUsage\/\{uid\}[\s\S]*?allow read, write: if false;/);
});

test('delegated support access does not grant broad user/workspace reads', () => {
  assert.match(rules, /function isOwnerAdmin\(\)[\s\S]*?data\.role == 'owner'/);
  assert.match(rules, /allow list: if isOwnerAdmin\(\);/);
  assert.match(rules, /Broad user\/workspace inspection is Owner-only/);
});

test('delegated admin grant and revoke are atomic Firestore transactions with audit records', () => {
  assert.match(server, /const outcome = await db\.runTransaction\(async \(transaction\) => \{[\s\S]*?transaction\.create\(auditRef, \{[\s\S]*?delegated_admin\.grant_or_update/);
  assert.match(server, /transaction\.create\(auditRef, \{[\s\S]*?delegated_admin\.revoke/);
});

test('authenticated API fetch retries once with a forced token refresh only after HTTP 401', async () => {
  const client = await readFile(new URL('../src/firebase.ts', import.meta.url), 'utf8');
  assert.match(client, /firstResponse\.status !== 401/);
  assert.match(client, /getIdToken\(user, true\)/);
  assert.match(client, /return fetch\(input, \{ \.\.\.init, headers \}\);/);
});
