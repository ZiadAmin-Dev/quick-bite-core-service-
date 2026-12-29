import { ForbiddenError } from '../error/errors';

export type ScopeLevel = 'TENANT' | 'RESTAURANT' | 'BRANCH';
export type TenantStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

export interface MembershipContext {
  membershipId: string;
  tenantId: string;
  tenantStatus: TenantStatus;
  roleName: string;
  scopeLevel: ScopeLevel;
  restaurantIds: string[];
  branchIds: string[];
  permissions: string[];
}

export interface ResourceScope {
  tenantId: string;
  restaurantId?: string;
  branchId?: string;
}

/**
 * Blueprint §2 + §8.1: every check verifies permission AND resource scope AND tenant approval gate.
 * Code checks permission strings, never role names.
 */
export function assertPermission(
  membership: MembershipContext | undefined,
  permission: string,
  resource: ResourceScope,
): void {
  if (!membership) {
    throw new ForbiddenError('NO_MEMBERSHIP', 'No active membership for this tenant');
  }
  if (membership.tenantStatus === 'SUSPENDED') {
    throw new ForbiddenError('TENANT_SUSPENDED', 'Tenant is suspended');
  }
  if (membership.tenantStatus !== 'APPROVED') {
    throw new ForbiddenError('TENANT_PENDING_APPROVAL', 'Tenant is not approved');
  }
  if (membership.tenantId !== resource.tenantId) {
    throw new ForbiddenError('TENANT_MISMATCH', 'Resource belongs to another tenant');
  }
  if (!membership.permissions.includes(permission)) {
    throw new ForbiddenError('PERMISSION_DENIED', `Missing permission: ${permission}`);
  }
  if (membership.scopeLevel === 'RESTAURANT') {
    if (!resource.restaurantId || !membership.restaurantIds.includes(resource.restaurantId)) {
      throw new ForbiddenError('SCOPE_DENIED', 'Resource is outside the assigned restaurants');
    }
  }
  if (membership.scopeLevel === 'BRANCH') {
    if (!resource.branchId || !membership.branchIds.includes(resource.branchId)) {
      throw new ForbiddenError('SCOPE_DENIED', 'Resource is outside the assigned branches');
    }
  }
}

/** An inviter can grant only a role/scope within their own (UC-04). */
export function assertCanInvite(
  inviter: MembershipContext,
  targetScopeLevel: ScopeLevel,
  targetRestaurantIds: string[],
  targetBranchIds: string[],
): void {
  // Approval gate + permission on the inviter's own membership; target scope is checked below.
  if (inviter.tenantStatus !== 'APPROVED') {
    throw new ForbiddenError(
      inviter.tenantStatus === 'SUSPENDED' ? 'TENANT_SUSPENDED' : 'TENANT_PENDING_APPROVAL',
      'Tenant is not active',
    );
  }
  if (!inviter.permissions.includes('member:invite')) {
    throw new ForbiddenError('PERMISSION_DENIED', 'Missing permission: member:invite');
  }
  const rank: Record<ScopeLevel, number> = { TENANT: 3, RESTAURANT: 2, BRANCH: 1 };
  if (rank[targetScopeLevel] > rank[inviter.scopeLevel]) {
    throw new ForbiddenError('SCOPE_DENIED', 'Cannot grant a scope wider than your own');
  }
  if (targetRestaurantIds.some((id) => !inviter.restaurantIds.includes(id))) {
    throw new ForbiddenError('SCOPE_DENIED', 'Cannot invite to an unassigned restaurant');
  }
  if (targetBranchIds.some((id) => !inviter.branchIds.includes(id))) {
    throw new ForbiddenError('SCOPE_DENIED', 'Cannot invite to an unassigned branch');
  }
}
