import { AppException } from '../../common/errors/app-exception.js';
import { assertRoleChangeAllowed, assertSuspendAllowed, escalatedPermissions, type RbacActor, type RoleChange } from './staff-rules.js';

const superAdmin: RbacActor = { id: 'sa', roles: ['SUPER_ADMIN'], permissions: ['roles.manage', 'orders.read', 'cms.manage', 'customers.manage'] };
const roleManager: RbacActor = { id: 'rm', roles: ['ROLE_MANAGER'], permissions: ['roles.manage', 'orders.read'] };

function change(over: Partial<RoleChange>): RoleChange {
  return { actor: superAdmin, targetId: 't', current: [], next: [], grantedPermissions: [], otherActiveSuperAdmins: 1, ...over };
}

function codeOf(fn: () => void): string | null {
  try {
    fn();
    return null;
  } catch (e) {
    return e instanceof AppException ? String(e.code) : 'UNKNOWN';
  }
}

describe('assertRoleChangeAllowed', () => {
  it('blocks changing your own roles', () => {
    expect(codeOf(() => assertRoleChangeAllowed(change({ targetId: 'sa', next: ['SUPPORT'] })))).toBe('CANNOT_MODIFY_SELF');
  });

  it('only a Super Admin may grant, revoke or touch Super Admin holders', () => {
    expect(codeOf(() => assertRoleChangeAllowed(change({ actor: roleManager, next: ['SUPER_ADMIN'] })))).toBe('SUPER_ADMIN_REQUIRED');
    expect(codeOf(() => assertRoleChangeAllowed(change({ actor: roleManager, current: ['SUPER_ADMIN'], next: [] })))).toBe('SUPER_ADMIN_REQUIRED');
    expect(codeOf(() => assertRoleChangeAllowed(change({ actor: roleManager, current: ['SUPER_ADMIN'], next: ['SUPER_ADMIN', 'SUPPORT'] })))).toBe(
      'SUPER_ADMIN_REQUIRED',
    );
    expect(codeOf(() => assertRoleChangeAllowed(change({ next: ['SUPER_ADMIN'] })))).toBeNull();
  });

  it('prevents granting permissions the actor lacks', () => {
    expect(codeOf(() => assertRoleChangeAllowed(change({ actor: roleManager, next: ['X'], grantedPermissions: ['cms.manage'] })))).toBe(
      'PRIVILEGE_ESCALATION',
    );
    expect(codeOf(() => assertRoleChangeAllowed(change({ actor: roleManager, next: ['X'], grantedPermissions: ['orders.read'] })))).toBeNull();
  });

  it('never removes the last active Super Admin', () => {
    expect(codeOf(() => assertRoleChangeAllowed(change({ current: ['SUPER_ADMIN'], next: [], otherActiveSuperAdmins: 0 })))).toBe('LAST_SUPER_ADMIN');
    expect(codeOf(() => assertRoleChangeAllowed(change({ current: ['SUPER_ADMIN'], next: [], otherActiveSuperAdmins: 1 })))).toBeNull();
    // keeping SUPER_ADMIN while adding other roles is fine even when they are the last one
    expect(codeOf(() => assertRoleChangeAllowed(change({ current: ['SUPER_ADMIN'], next: ['SUPER_ADMIN', 'SUPPORT'], otherActiveSuperAdmins: 0 })))).toBeNull();
  });
});

describe('assertSuspendAllowed', () => {
  it('rejects self-suspension', () => {
    expect(codeOf(() => assertSuspendAllowed({ actor: superAdmin, targetId: 'sa', targetRoles: ['SUPER_ADMIN'], otherActiveSuperAdmins: 3 }))).toBe(
      'CANNOT_MODIFY_SELF',
    );
  });
  it('requires a Super Admin to suspend a Super Admin, and never the last one', () => {
    expect(codeOf(() => assertSuspendAllowed({ actor: roleManager, targetId: 't', targetRoles: ['SUPER_ADMIN'], otherActiveSuperAdmins: 2 }))).toBe(
      'SUPER_ADMIN_REQUIRED',
    );
    expect(codeOf(() => assertSuspendAllowed({ actor: superAdmin, targetId: 't', targetRoles: ['SUPER_ADMIN'], otherActiveSuperAdmins: 0 }))).toBe(
      'LAST_SUPER_ADMIN',
    );
    expect(codeOf(() => assertSuspendAllowed({ actor: superAdmin, targetId: 't', targetRoles: ['SUPER_ADMIN'], otherActiveSuperAdmins: 1 }))).toBeNull();
  });
  it('lets any manager suspend a customer', () => {
    expect(codeOf(() => assertSuspendAllowed({ actor: roleManager, targetId: 't', targetRoles: ['CUSTOMER'], otherActiveSuperAdmins: 0 }))).toBeNull();
  });
});

describe('escalatedPermissions', () => {
  it('ignores permissions the role already had', () => {
    expect(escalatedPermissions(roleManager, ['orders.read', 'cms.manage', 'audit.read'], ['audit.read'])).toEqual(['cms.manage']);
  });
});
