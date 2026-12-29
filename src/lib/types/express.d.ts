import type { ScopeLevel, TenantStatus } from '../auth/rbac';

/**
 * Authenticated request context for `quick-bite-core-service`.
 *
 * Design rules (blueprint §2, §13, ADR 0004, ADR 0005):
 * - IDs are UUIDv7 strings, never numbers.
 * - `req.user` is populated by `AccessTokenGuard` (JWT access token) and enriched by the
 *   authorization/membership layer with role, permissions and resource scope.
 * - Authorization ALWAYS checks `permissions` (`resource:action`) AND resource scope AND
 *   `tenantStatus === 'APPROVED'` — never a role name or `isPlatformAdmin` flag.
 * - `tenantId`, `restaurantId`, `restaurantIds` and `branchIds` come from the server-side
 *   `memberships` + `member_restaurant_accesses` / `member_branch_accesses` rows, never from
 *   request headers or body.
 */
export interface JwtPrincipal {
  /** Authenticated user id (UUIDv7); set by AccessTokenGuard from the JWT `sub` claim. */
  userId: string;
  /** Email claim when present in the access token; enriched from `users` by the auth layer. */
  email?: string;
}

/** Initial principal set by AccessTokenGuard before the membership/authorization layer enriches it. */
export interface UnenrichedPrincipal extends JwtPrincipal {}

/** Customer account with no tenant membership (IAM-04): can browse menus and own addresses/orders. */
export interface CustomerUser extends JwtPrincipal {
  role: 'customer';
  permissions: [];
  isCustomer: true;
}

/** Restaurant / branch member or platform admin acting inside a tenant (IAM-05, §2 RBAC). */
export interface TenantMemberUser extends JwtPrincipal {
  email: string;
  /** Role name for display/audit only; authorization checks `permissions`, never this field. */
  role: string;
  /** Permission strings such as `menu:write`, `item:availability`, `member:invite`. */
  permissions: string[];
  /** Active tenant selected by the client from the user's memberships. */
  tenantId: string;
  /** Current tenant approval status (PENDING / APPROVED / REJECTED / SUSPENDED). */
  tenantStatus?: TenantStatus;
  /** Active `memberships.id` for this tenant. */
  membershipId?: string;
  /** How far this membership's scope reaches. */
  scopeLevel: ScopeLevel;
  /** Convenience field for a member assigned to a single restaurant. */
  restaurantId?: string;
  /** Assigned restaurants (scope_level = RESTAURANT). */
  restaurantIds?: string[];
  /** Role name inside the restaurant, for display/audit; same RBAC rules apply. */
  restaurantRole?: string;
  /** Assigned branches (scope_level = BRANCH, e.g. Branch Manager / Staff). */
  branchIds?: string[];
  /** Derived from the platform admin membership; never used as an authorization shortcut. */
  isPlatformAdmin?: boolean;
}

export type AuthenticatedUser = UnenrichedPrincipal | CustomerUser | TenantMemberUser;

declare global {
  namespace Express {
    interface Request {
      /** Correlation ID created at the edge and propagated in logs/events (§15). */
      correlationId?: string;
      /** Authenticated principal; populated by AccessTokenGuard and enriched by RBAC. */
      user?: AuthenticatedUser;
    }
  }
}
