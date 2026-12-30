/**
 * Role-Based Access Control (RBAC) — fail-closed permission matrix.
 * Explicit permissions are evaluated server-side on every protected route.
 */
export const ROLES = Object.freeze({
  VIEWER: 'viewer',
  LEARNER: 'learner',
  INSTRUCTOR: 'instructor',
  ADMIN: 'admin',
});

export const PERMISSIONS = Object.freeze({
  ENVIRONMENTS_READ: 'environments:read',
  ENVIRONMENTS_WRITE: 'environments:write',
  CHALLENGES_MANAGE: 'challenges:manage',
  AUDIT_READ: 'audit:read',
  USERS_MANAGE: 'users:manage',
  PROXY_INVOKE: 'proxy:invoke',
});

const ROLE_PERMISSIONS = Object.freeze({
  [ROLES.VIEWER]: new Set([PERMISSIONS.ENVIRONMENTS_READ]),
  [ROLES.LEARNER]: new Set([
    PERMISSIONS.ENVIRONMENTS_READ,
    PERMISSIONS.ENVIRONMENTS_WRITE,
    PERMISSIONS.PROXY_INVOKE,
  ]),
  [ROLES.INSTRUCTOR]: new Set([
    PERMISSIONS.ENVIRONMENTS_READ,
    PERMISSIONS.ENVIRONMENTS_WRITE,
    PERMISSIONS.CHALLENGES_MANAGE,
    PERMISSIONS.AUDIT_READ,
    PERMISSIONS.PROXY_INVOKE,
  ]),
  [ROLES.ADMIN]: new Set(Object.values(PERMISSIONS)),
});

export function isValidRole(role) {
  return Object.prototype.hasOwnProperty.call(ROLE_PERMISSIONS, role);
}

/**
 * Returns true strictly if the user has a valid role granting the requested permission.
 * Unknown/missing roles or permissions always evaluate to false (fail-closed).
 */
export function hasPermission(role, permission) {
  if (!role || !isValidRole(role)) return false;
  return ROLE_PERMISSIONS[role].has(permission);
}

export function authorize(user, permission) {
  if (!user) {
    return { allowed: false, status: 401, error: 'Authentication required.' };
  }
  if (!hasPermission(user.role, permission)) {
    return {
      allowed: false,
      status: 403,
      error: `Forbidden: role "${user.role}" lacks permission "${permission}".`,
    };
  }
  return { allowed: true };
}
