import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMIN_ROLE_PERMISSIONS,
  canGrantDelegatedMembership,
  canRevokeMembership,
  extractBearerToken,
  hasPermissionForRole,
  isConfiguredOwner,
  isValidFirebaseUid,
  isVerifiedDecodedToken,
} from '../src/securityPolicy.mjs';

const ownerUid = 'W9wiTNJY8xeTKoIwnX0wzoLfcSm2';
const delegateUid = 'delegated_user_123';

test('Firebase UID validation rejects malformed and oversized IDs', () => {
  assert.equal(isValidFirebaseUid(ownerUid), true);
  assert.equal(isValidFirebaseUid('bad uid'), false);
  assert.equal(isValidFirebaseUid('a'.repeat(129)), false);
  assert.equal(isValidFirebaseUid(''), false);
});

test('only the configured UID is Owner', () => {
  assert.equal(isConfiguredOwner(ownerUid, ownerUid), true);
  assert.equal(isConfiguredOwner(delegateUid, ownerUid), false);
  assert.equal(isConfiguredOwner(ownerUid, ''), false);
  assert.equal(isConfiguredOwner('bad uid', ownerUid), false);
});

test('bearer token parsing rejects missing, malformed, and multi-token headers', () => {
  assert.equal(extractBearerToken('Bearer abc.def.ghi'), 'abc.def.ghi');
  assert.equal(extractBearerToken(undefined), null);
  assert.equal(extractBearerToken('Basic abc'), null);
  assert.equal(extractBearerToken('Bearer token extra'), null);
});

test('verified email is required for privileged API identity', () => {
  assert.equal(isVerifiedDecodedToken({ uid: ownerUid, email_verified: true }), true);
  assert.equal(isVerifiedDecodedToken({ uid: ownerUid, email_verified: false }), false);
  assert.equal(isVerifiedDecodedToken({ uid: ownerUid }), false);
  assert.equal(isVerifiedDecodedToken(null), false);
});

test('Owner can grant each known delegated role to another account', () => {
  for (const role of Object.keys(ADMIN_ROLE_PERMISSIONS)) {
    assert.equal(canGrantDelegatedMembership({ actorUid: ownerUid, configuredOwnerUid: ownerUid, targetUid: delegateUid, requestedRole: role }), true);
  }
});

test('delegated roles cannot grant, self-elevate, or replace Owner', () => {
  assert.equal(canGrantDelegatedMembership({ actorUid: delegateUid, configuredOwnerUid: ownerUid, targetUid: 'another_user', requestedRole: 'support_admin' }), false);
  assert.equal(canGrantDelegatedMembership({ actorUid: ownerUid, configuredOwnerUid: ownerUid, targetUid: ownerUid, requestedRole: 'support_admin' }), false);
  assert.equal(canGrantDelegatedMembership({ actorUid: ownerUid, configuredOwnerUid: ownerUid, targetUid: 'other_owner', targetExistingRole: 'owner', requestedRole: 'support_admin' }), false);
  assert.equal(canGrantDelegatedMembership({ actorUid: ownerUid, configuredOwnerUid: ownerUid, targetUid: delegateUid, requestedRole: 'owner' }), false);
  assert.equal(canGrantDelegatedMembership({ actorUid: ownerUid, configuredOwnerUid: ownerUid, targetUid: delegateUid, requestedRole: 'unknown_role' }), false);
});

test('only Owner can revoke an existing non-Owner membership', () => {
  assert.equal(canRevokeMembership({ actorUid: ownerUid, configuredOwnerUid: ownerUid, targetUid: delegateUid, targetExists: true, targetExistingRole: 'support_admin' }), true);
  assert.equal(canRevokeMembership({ actorUid: delegateUid, configuredOwnerUid: ownerUid, targetUid: 'another_user', targetExists: true, targetExistingRole: 'support_admin' }), false);
  assert.equal(canRevokeMembership({ actorUid: ownerUid, configuredOwnerUid: ownerUid, targetUid: ownerUid, targetExists: true, targetExistingRole: 'owner' }), false);
  assert.equal(canRevokeMembership({ actorUid: ownerUid, configuredOwnerUid: ownerUid, targetUid: 'missing_user', targetExists: false }), false);
});

test('permissions are fixed by role and cannot be broadened by request input', () => {
  assert.equal(hasPermissionForRole('operations_admin', 'config.ai.manage'), true);
  assert.equal(hasPermissionForRole('support_admin', 'config.ai.manage'), false);
  assert.equal(hasPermissionForRole('support_admin', 'users.read.all'), false);
  assert.equal(hasPermissionForRole('owner', '*'), false);
});

test('role permission sets stay least-privilege and disjoint where intended', () => {
  assert.deepEqual([...ADMIN_ROLE_PERMISSIONS.support_admin], ['support.cases.read_limited']);
  assert.equal(ADMIN_ROLE_PERMISSIONS.support_admin.includes('users.read.all'), false);
  assert.equal(ADMIN_ROLE_PERMISSIONS.security_admin.includes('config.ai.manage'), false);
  assert.equal(ADMIN_ROLE_PERMISSIONS.operations_admin.includes('users.ban'), false);
  assert.equal(ADMIN_ROLE_PERMISSIONS.content_admin.includes('support.cases.read_limited'), false);
});
