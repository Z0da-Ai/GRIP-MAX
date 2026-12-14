export type DelegatedAdminRole = 'security_admin' | 'support_admin' | 'operations_admin' | 'content_admin';
export const ADMIN_ROLE_PERMISSIONS: Readonly<Record<DelegatedAdminRole, readonly string[]>>;
export function isValidFirebaseUid(uid: unknown): uid is string;
export function isConfiguredOwner(uid: unknown, configuredOwnerUid: unknown): boolean;
export function isVerifiedDecodedToken(decoded: unknown): boolean;
export function extractBearerToken(header: unknown): string | null;
export function canGrantDelegatedMembership(input: { actorUid: string; configuredOwnerUid: string; targetUid: string; targetExistingRole?: string; requestedRole: string }): boolean;
export function canRevokeMembership(input: { actorUid: string; configuredOwnerUid: string; targetUid: string; targetExists: boolean; targetExistingRole?: string }): boolean;
export function hasPermissionForRole(role: string, permission: string): boolean;
