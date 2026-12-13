/** Pure authorization policy helpers shared by the Express middleware and Node tests. */
export const ADMIN_ROLE_PERMISSIONS = Object.freeze({
  security_admin: Object.freeze(['security.logs.read', 'users.ban', 'abuse.manage']),
  support_admin: Object.freeze(['support.cases.read_limited']),
  operations_admin: Object.freeze(['operations.settings.manage', 'config.ai.manage']),
  content_admin: Object.freeze(['content.manage']),
});

export function isValidFirebaseUid(uid) {
  return typeof uid === 'string' && uid.length >= 1 && uid.length <= 128 && /^[A-Za-z0-9_-]+$/.test(uid);
}

export function isConfiguredOwner(uid, configuredOwnerUid) {
  return isValidFirebaseUid(uid) && typeof configuredOwnerUid === 'string' && configuredOwnerUid.trim().length > 0 && uid === configuredOwnerUid.trim();
}

export function isVerifiedDecodedToken(decoded) {
  return Boolean(decoded && decoded.email_verified === true && typeof decoded.uid === 'string' && decoded.uid.length > 0);
}

export function extractBearerToken(header) {
  if (typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+([^\s]+)$/i);
  return match?.[1] ?? null;
}

export function canGrantDelegatedMembership({ actorUid, configuredOwnerUid, targetUid, targetExistingRole, requestedRole }) {
  return isConfiguredOwner(actorUid, configuredOwnerUid) &&
    isValidFirebaseUid(targetUid) &&
    targetUid !== actorUid &&
    targetExistingRole !== 'owner' &&
    Object.prototype.hasOwnProperty.call(ADMIN_ROLE_PERMISSIONS, requestedRole);
}

export function canRevokeMembership({ actorUid, configuredOwnerUid, targetUid, targetExists, targetExistingRole }) {
  return isConfiguredOwner(actorUid, configuredOwnerUid) &&
    isValidFirebaseUid(targetUid) &&
    targetUid !== actorUid &&
    targetExists === true &&
    targetExistingRole !== 'owner';
}

export function hasPermissionForRole(role, permission) {
  return typeof permission === 'string' &&
    Array.isArray(ADMIN_ROLE_PERMISSIONS[role]) &&
    ADMIN_ROLE_PERMISSIONS[role].includes(permission);
}
