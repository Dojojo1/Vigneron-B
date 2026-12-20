import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '@heritage/database';

import type * as CaptureStore from '../../apps/website/src/server/staff/capture-store';

// Base jetable uniquement (jamais une vraie base) : sans TEST_DATABASE_URL, ces tests sont sautés.
const url = process.env.TEST_DATABASE_URL;

const ACTOR = '900000000000000099';
const WEEK = '2026-12-14';
/** Début d'un PNG : le site reconnaît une image à ses premiers octets. */
const png = (tail: number) =>
  new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, tail]);

describe.skipIf(!url)('Statement captures against PostgreSQL', () => {
  const database = createDatabase(url ?? 'postgresql://unused@127.0.0.1/unused', {
    maxConnections: 1,
  });
  const { prisma } = database;
  let captures: typeof CaptureStore;

  beforeAll(async () => {
    captures = await import('../../apps/website/src/server/staff/capture-store');
  });
  beforeEach(async () => {
    await prisma.statementCapture.deleteMany();
  });
  afterAll(() => database.close());

  it('keeps the captures of a week in order and serves them back', async () => {
    const first = await captures.addCapture(prisma, WEEK, png(1), ACTOR);
    const second = await captures.addCapture(prisma, WEEK, png(2), ACTOR);
    expect(await captures.listCaptures(prisma, WEEK)).toEqual([first, second]);
    expect(await captures.listCaptures(prisma, '2026-12-07')).toEqual([]);
    const stored = await captures.readCapture(prisma, second);
    expect(stored?.type).toBe('image/png');
    expect([...stored!.data]).toEqual([...png(2)]);
  });

  it('refuses a file that is not an image', async () => {
    const text = new TextEncoder().encode('pas une image');
    await expect(captures.addCapture(prisma, WEEK, text, ACTOR)).rejects.toBeInstanceOf(
      captures.CaptureRefused,
    );
    expect(await captures.listCaptures(prisma, WEEK)).toEqual([]);
  });

  it('forgets weeks older than five weeks and clears a week with a journal line', async () => {
    const old = '2026-11-02';
    const kept = '2026-11-09';
    await captures.addCapture(prisma, old, png(1), ACTOR);
    await captures.addCapture(prisma, kept, png(2), ACTOR);
    await captures.addCapture(prisma, WEEK, png(3), ACTOR);
    expect(await captures.listCaptures(prisma, old)).toEqual([]);
    expect(await captures.listCaptures(prisma, kept)).toHaveLength(1);

    await captures.clearCaptures(prisma, WEEK, ACTOR);
    expect(await captures.listCaptures(prisma, WEEK)).toEqual([]);
    const line = await prisma.auditEntry.findFirst({
      where: { kind: 'statement_captures_cleared' },
      orderBy: { id: 'desc' },
    });
    expect(line?.detail).toEqual({ week: WEEK, count: 1 });
  });
});
