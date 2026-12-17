import { describe, expect, it } from 'vitest';

import {
  apiErrorResponseSchema,
  discordMembersSyncRequestSchema,
  discordRolesSyncRequestSchema,
} from '../src/index.js';

const role = (id: string, position = 1) => ({ id, name: 'Employé', color: 0, position });

describe('discord roles sync request', () => {
  it('accepts a list of unique roles', () => {
    const request = { roles: [role('900000000000000030'), role('900000000000000031', 2)] };
    expect(discordRolesSyncRequestSchema.safeParse(request).success).toBe(true);
  });

  it('refuses duplicates, bad ids and blank names', () => {
    const duplicate = { roles: [role('900000000000000030'), role('900000000000000030')] };
    expect(discordRolesSyncRequestSchema.safeParse(duplicate).success).toBe(false);
    expect(discordRolesSyncRequestSchema.safeParse({ roles: [role('12')] }).success).toBe(false);
    const blank = { roles: [{ ...role('900000000000000030'), name: '   ' }] };
    expect(discordRolesSyncRequestSchema.safeParse(blank).success).toBe(false);
  });
});

describe('discord members sync request', () => {
  it('accepts members with their roles and refuses duplicated members', () => {
    const member = { userId: '900000000000000030', roles: ['900000000000000031'] };
    expect(discordMembersSyncRequestSchema.safeParse({ members: [member] }).success).toBe(true);
    expect(discordMembersSyncRequestSchema.safeParse({ members: [member, member] }).success).toBe(
      false,
    );
  });
});

describe('api error response', () => {
  it('requires a code, a message and a request id', () => {
    const error = { error: { code: 'UNAUTHORIZED', message: 'No.', requestId: 'r1' } };
    expect(apiErrorResponseSchema.safeParse(error).success).toBe(true);
    expect(apiErrorResponseSchema.safeParse({ error: { code: 'X' } }).success).toBe(false);
  });
});
