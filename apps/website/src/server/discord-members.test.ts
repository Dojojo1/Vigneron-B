import { describe, expect, it } from 'vitest';

import { planMemberSync } from './discord-members';

const EMPLOYEE = '900000000000000001';
const OFFICER = '900000000000000002';
const OWNER = '900000000000000099';
const rules = { employeeRoleId: EMPLOYEE, ownerId: OWNER };
const known = new Set([EMPLOYEE, OFFICER]);

describe('planMemberSync', () => {
  it('keeps the access of an employee and records their known roles', () => {
    const plan = planMemberSync(
      [{ id: '900000000000000010' }],
      [{ userId: '900000000000000010', roles: [EMPLOYEE, OFFICER, '900000000000000555'] }],
      known,
      rules,
    );
    expect(plan.revoke).toEqual([]);
    expect(plan.updates).toEqual([
      { id: '900000000000000010', inGuild: true, roleIds: [EMPLOYEE, OFFICER] },
    ]);
  });

  it('cuts whoever lost the employee role or left the server', () => {
    const plan = planMemberSync(
      [{ id: '900000000000000010' }, { id: '900000000000000011' }],
      [{ userId: '900000000000000010', roles: [OFFICER] }],
      known,
      rules,
    );
    expect(plan.revoke).toEqual(['900000000000000010', '900000000000000011']);
    expect(plan.updates[1]).toEqual({ id: '900000000000000011', inGuild: false, roleIds: [] });
  });

  it('never cuts the owner (Administrateur Suprême)', () => {
    const plan = planMemberSync([{ id: OWNER }], [], known, rules);
    expect(plan.revoke).toEqual([]);
    expect(plan.updates).toEqual([{ id: OWNER, inGuild: false, roleIds: [] }]);
  });

  it('cuts nobody while the employee role is not configured', () => {
    const plan = planMemberSync([{ id: '900000000000000010' }], [], known, {
      employeeRoleId: null,
      ownerId: null,
    });
    expect(plan.revoke).toEqual([]);
  });
});
