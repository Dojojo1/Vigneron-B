import { describe, expect, it } from 'vitest';

import {
  canOpen,
  decideAccess,
  highestRole,
  landingPage,
  type MemberAccessInput,
  type MemberRoleInput,
} from './access';
import { PAGES } from './pages';

// Identifiants factices, sans rapport avec le vrai serveur.
const EMPLOYEE = '900000000000000001';
const OWNER = '900000000000000099';
const rules = { employeeRoleId: EMPLOYEE, ownerId: OWNER };
const now = new Date('2026-12-18T12:00:00Z');

function role(id: string, position: number, extra: Partial<MemberRoleInput> = {}): MemberRoleInput {
  return {
    id,
    name: `Rôle ${id.slice(-2)}`,
    position,
    active: true,
    inDomain: false,
    pages: new Set(),
    ...extra,
  };
}

function member(extra: Partial<MemberAccessInput> = {}): MemberAccessInput {
  return {
    id: '900000000000000010',
    inGuild: true,
    blocked: false,
    roles: [role(EMPLOYEE, 1)],
    accessAccount: null,
    ...extra,
  };
}

describe('highestRole', () => {
  it('takes the highest position, then the smallest id', () => {
    expect(highestRole([role('900000000000000003', 2), role('900000000000000004', 5)])?.id).toBe(
      '900000000000000004',
    );
    expect(highestRole([role('900000000000000009', 5), role('900000000000000004', 5)])?.id).toBe(
      '900000000000000004',
    );
    expect(highestRole([])).toBeNull();
  });
});

describe('decideAccess', () => {
  it('gives the pages of the highest role only, and only if it is a domain role', () => {
    const officer = role('900000000000000002', 5, {
      inDomain: true,
      pages: new Set(['overview', 'sales', 'council']),
    });
    const access = decideAccess(member({ roles: [role(EMPLOYEE, 1), officer] }), rules, PAGES, now);
    expect(access.allowed && [...access.pages].sort()).toEqual(['overview', 'profile', 'sales']);
    expect(canOpen(access, 'council')).toBe(false);
    expect(landingPage(access)).toBe('overview');

    const outside = role('900000000000000002', 5, { pages: new Set(['overview']) });
    const denied = decideAccess(member({ roles: [role(EMPLOYEE, 1), outside] }), rules, PAGES, now);
    expect(denied.allowed && [...denied.pages]).toEqual(['profile']);
    expect(landingPage(denied)).toBe('profile');
  });

  it('ignores a role that left the server when picking the highest role', () => {
    const gone = role('900000000000000002', 9, {
      active: false,
      inDomain: true,
      pages: new Set(['sales']),
    });
    const access = decideAccess(member({ roles: [role(EMPLOYEE, 1), gone] }), rules, PAGES, now);
    expect(access.allowed && access.role?.id).toBe(EMPLOYEE);
    expect(canOpen(access, 'sales')).toBe(false);
  });

  it('maps rankings to the stats permission', () => {
    const stats = role(EMPLOYEE, 1, { inDomain: true, pages: new Set(['stats']) });
    const access = decideAccess(member({ roles: [stats] }), rules, PAGES, now);
    expect(canOpen(access, 'rankings')).toBe(true);
  });

  it('refuses without the employee role, outside the server, or when blocked', () => {
    expect(decideAccess(member({ roles: [] }), rules, PAGES, now)).toEqual({
      allowed: false,
      reason: 'employee_required',
    });
    expect(decideAccess(member({ inGuild: false }), rules, PAGES, now)).toEqual({
      allowed: false,
      reason: 'membership',
    });
    expect(decideAccess(member({ blocked: true }), rules, PAGES, now)).toEqual({
      allowed: false,
      reason: 'site_access_revoked',
    });
    // Rôle Employé non configuré : personne n'entre, comme le site actuel.
    expect(decideAccess(member(), { ...rules, employeeRoleId: null }, PAGES, now).allowed).toBe(
      false,
    );
  });

  it('opens everything to the owner, even blocked, outside the server or without roles', () => {
    const access = decideAccess(
      member({ id: OWNER, roles: [], inGuild: false, blocked: true }),
      rules,
      PAGES,
      now,
    );
    expect(access.allowed && access.kind).toBe('owner');
    for (const page of PAGES) expect(canOpen(access, page.id)).toBe(true);
  });

  it('gives an access code its chosen pages until its end date', () => {
    const accessAccount = {
      pages: ['sales', 'council', 'rankings', 'grades'],
      expiresAt: new Date('2026-12-19T00:00:00Z'),
    };
    const access = decideAccess(
      member({ id: 'guest-1', roles: [], inGuild: false, accessAccount }),
      rules,
      PAGES,
      now,
    );
    expect(access.allowed && access.kind).toBe('code');
    expect(canOpen(access, 'sales')).toBe(true);
    expect(canOpen(access, 'profile')).toBe(true);
    expect(canOpen(access, 'council')).toBe(false);
    // Réglages des grades se donne comme les autres pages ; seul le Conseil reste au propriétaire.
    expect(canOpen(access, 'grades')).toBe(true);
    // Classements suit Statistiques, même pour un code.
    expect(canOpen(access, 'rankings')).toBe(false);

    const later = new Date('2026-12-19T00:00:00Z');
    expect(decideAccess(member({ id: 'guest-1', accessAccount }), rules, PAGES, later)).toEqual({
      allowed: false,
      reason: 'expired',
    });
  });
});
