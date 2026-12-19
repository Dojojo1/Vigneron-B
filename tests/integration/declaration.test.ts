import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { GameLogEntry } from '@heritage/contracts';
import { createDatabase } from '@heritage/database';

import type * as Declaration from '../../apps/website/src/server/staff/declaration';
import type * as StaffStore from '../../apps/website/src/server/staff/store';

// Base jetable uniquement (jamais une vraie base) : sans TEST_DATABASE_URL, ces tests sont sautés.
const url = process.env.TEST_DATABASE_URL;

let next = 900000000000500000n;
const entry = (description: string, eventAt: string, extra: Record<string, string> = {}) => {
  next += 1n;
  return {
    sourceId: `${next}:0`,
    messageId: String(next),
    channel: 'company',
    eventAt,
    title: '',
    description,
    fields: { playerId: '900101', playerCharacter: 'Nora Vale', jobName: 'Vigneron', ...extra },
    sourceUrl: null,
  } satisfies GameLogEntry;
};

describe.skipIf(!url)('Declaration against PostgreSQL', () => {
  const database = createDatabase(url ?? 'postgresql://unused@127.0.0.1/unused', {
    maxConnections: 2,
  });
  const { prisma } = database;
  let store: typeof StaffStore;
  let declaration: typeof Declaration;

  beforeAll(async () => {
    store = await import('../../apps/website/src/server/staff/store');
    declaration = await import('../../apps/website/src/server/staff/declaration');
  });
  beforeEach(async () => {
    await prisma.gameLog.deleteMany();
    await prisma.employee.deleteMany();
    await prisma.setting.deleteMany({
      where: { key: { in: ['declaration:2026-12-14', 'declarationCategories'] } },
    });
  });
  afterAll(() => database.close());

  it('files the pasted statement, checks it against the logs and copies each tab', async () => {
    await store.storeGameLogs(prisma, [
      entry(
        "Transfert de 180000$ depuis le compte de l'entreprise Vigneron vers le compte 20031. Nouveau solde: 900000$ (Raison: #1 Bidons essences)",
        '2026-12-14T21:55:00+01:00',
        { toJobName: 'Station Test', toBankAccount: '20031' },
      ),
      entry(
        "Transfert de 100000$ depuis le compte de l'entreprise Vigneron vers le compte 21112. Nouveau solde: 800000$ (Raison: #1 Facture)",
        '2026-12-16T23:49:00+01:00',
        { toJobName: 'SafeGuard Test', toBankAccount: '21112' },
      ),
      entry(
        'Nora Vale a versé un salaire/prime de 18970$ à Milo Hart',
        '2026-12-14T20:00:00+01:00',
      ),
      // Vu par le bot mais oublié dans le relevé collé.
      entry(
        "a retiré 42000$ du compte de l'entreprise Vigneron. Motif: Achat divers",
        '2026-12-15T10:00:00+01:00',
      ),
    ]);
    await prisma.setting.create({
      data: {
        key: 'declaration:2026-12-14',
        value: {
          rows: [
            { day: '2026-12-14', label: '#1 Bidons essences', amount: -180000 },
            { day: '2026-12-16', label: '#1 Facture', amount: -100000 },
            { day: '2026-12-14', label: 'Salaire/prime Milo Hart', amount: -18970 },
            { day: '2026-12-16', label: 'Raisin | Club Test', amount: 3500 },
            { day: '2026-12-17', label: 'Achat caisse', amount: -5500 },
            // Semaine suivante : ignorée sur cette semaine.
            { day: '2026-12-21', label: '#2 impot test', amount: -1000 },
          ],
          edits: {},
        },
      },
    });

    const page = await declaration.declarationPage(
      prisma,
      '2026-12-14',
      new Date('2026-12-19T12:00:00Z'),
    );
    expect(page.outside).toBe(1);
    const line = (label: string) => page.lines.find((row) => row.label === label)!;
    expect(line('#1 Bidons essences')).toMatchObject({ tab: 'deductible', category: 'Essence' });
    expect(line('#1 Bidons essences').log?.party).toBe('Station Test');
    // La catégorie vient de l'entreprise payée, donnée par le log.
    expect(line('#1 Facture')).toMatchObject({ category: "Police d'assurance" });
    expect(line('Salaire/prime Milo Hart')).toMatchObject({ tab: 'salary' });
    expect(line('Salaire/prime Milo Hart').log).not.toBeNull();
    expect(line('Achat caisse')).toMatchObject({ tab: 'withdrawal', log: null });
    expect(page.missing.map((log) => log.amount)).toEqual([42000]);
    // Dans l'ordre du relevé collé.
    expect(page.copy.deductible.split('\n')).toEqual([
      '14/12/2026\tEssence\t#1 Bidons essences\t180000',
      "16/12/2026\tPolice d'assurance\t#1 Facture\t100000",
    ]);
    expect(page.copy.income).toBe('16/12/2026\tRaisin | Club Test\tFACTURE\t3500');
    expect(page.copy.withdrawal).toBe('17/12/2026\tAchat caisse\t5500');
  });
});
