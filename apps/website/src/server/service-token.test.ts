import { describe, expect, it } from 'vitest';

import { readAccessRules } from './site-config';
import { verifyServiceToken } from './service-token';

describe('verifyServiceToken', () => {
  const key = 'k'.repeat(32);

  it('accepts only the exact key', () => {
    expect(verifyServiceToken(key, key)).toBe(true);
    expect(verifyServiceToken(`${key}x`, key)).toBe(false);
    expect(verifyServiceToken('k'.repeat(31), key)).toBe(false);
  });

  it('refuses everything when the key is missing or too short', () => {
    expect(verifyServiceToken(undefined, key)).toBe(false);
    expect(verifyServiceToken('', '')).toBe(false);
    expect(verifyServiceToken('short', 'short')).toBe(false);
  });
});

describe('readAccessRules', () => {
  it('reads Discord ids and ignores anything else', () => {
    expect(
      readAccessRules({
        DISCORD_EMPLOYEE_ROLE_ID: ' 900000000000000001 ',
        SITE_OWNER_DISCORD_ID: 'not-an-id',
      }),
    ).toEqual({ employeeRoleId: '900000000000000001', ownerId: null });
  });
});
