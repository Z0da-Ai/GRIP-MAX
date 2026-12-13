import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.ts', import.meta.url), 'utf8');

test('Firestore Owner identity is bound to backend-managed singleton', () => {
  assert.match(rules, /function isConfiguredOwnerIdentity\(\)/);
  assert.match(rules, /documents\/system\/ownerIdentity/);
  assert.match(rules, /\.data\.uid == request\.auth\.uid/);
  assert.match(rules, /function isOwnerAdmin\(\)[\s\S]*?isConfiguredOwnerIdentity\(\)/);
});

test('clients cannot read or mutate the trusted system identity document', () => {
  assert.match(rules, /match \/system\/\{documentId\} \{\s*allow read, write: if false;/);
});

test('Owner bootstrap writes the configured UID to the trusted identity anchor', () => {
  assert.match(server, /db\.collection\('system'\)\.doc\('ownerIdentity'\)/);
  assert.match(server, /transaction\.set\(ownerIdentityRef,\s*\{[\s\S]*?uid: ownerUid/);
});

test('a membership role alone cannot grant Owner-wide access', () => {
  assert.match(rules, /data\.role != 'owner' \|\| isConfiguredOwnerIdentity\(\)/);
  assert.match(rules, /\(isConfiguredOwnerIdentity\(\) && get\([\s\S]*?\.data\.role == 'owner'\)/);
});
