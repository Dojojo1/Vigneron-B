import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BACKUP_TABLES,
  decodeSnapshot,
  encodeSnapshot,
  forgottenTables,
  snapshotPath,
  type Snapshot,
} from './backup';
import { pushBackup, readBackupConfig } from './backup-github';
import { dailySlot, isBackupDue } from './backup-run';

const TOKEN = 'github_pat_' + 'x'.repeat(30);

describe('backup content', () => {
  it('covers every table of the schema', () => {
    expect(forgottenTables()).toEqual([]);
  });

  it('round-trips a snapshot and names it by date', () => {
    const snapshot = {
      version: 1,
      createdAt: '2026-12-12T13:05:09.123Z',
      migration: '20261218200000_bot_link',
      tables: Object.fromEntries(BACKUP_TABLES.map((t) => [t, []])),
    } as unknown as Snapshot;
    snapshot.tables.setting = [{ key: 'a', value: { nested: [1, 'b'] } }];
    snapshot.tables.sale = [
      { id: 42, amount: 5_000_000n, createdAt: new Date('2026-12-14T10:00:00Z'), receiver: null },
    ];
    snapshot.tables.member = [{ id: '900000000000000010', avatar: new Uint8Array([1, 2, 255]) }];
    const decoded = decodeSnapshot(encodeSnapshot(snapshot));
    expect(decoded).toEqual(snapshot);
    // Les montants, dates et photos gardent leur type.
    expect(typeof decoded.tables.sale[0]!.amount).toBe('bigint');
    expect(decoded.tables.sale[0]!.createdAt).toBeInstanceOf(Date);
    expect(decoded.tables.member[0]!.avatar).toBeInstanceOf(Uint8Array);
    expect(snapshotPath(snapshot)).toBe('sauvegardes/2026-12-12T13-05-09Z.json.gz');
  });
});

describe('backup settings', () => {
  it('needs both variables, well formed', () => {
    expect(readBackupConfig({})).toBeNull();
    expect(readBackupConfig({ BACKUP_GITHUB_REPO: 'moi/sauvegardes' })).toBeNull();
    expect(
      readBackupConfig({ BACKUP_GITHUB_REPO: 'pas un dépôt', BACKUP_GITHUB_TOKEN: TOKEN }),
    ).toBeNull();
    expect(
      readBackupConfig({ BACKUP_GITHUB_REPO: ' moi/sauvegardes ', BACKUP_GITHUB_TOKEN: TOKEN }),
    ).toEqual({ repo: 'moi/sauvegardes', token: TOKEN });
  });
});

describe('push to GitHub', () => {
  afterEach(() => vi.unstubAllGlobals());

  function fakeGitHub({ empty }: { empty: boolean }) {
    let started = !empty;
    const calls: { method: string; path: string; body?: Record<string, unknown> }[] = [];
    const json = (status: number, body: object) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        const path = url.replace('https://api.github.com/repos/moi/sauvegardes', '');
        const method = init.method ?? 'GET';
        const body = init.body
          ? (JSON.parse(String(init.body)) as Record<string, unknown>)
          : undefined;
        calls.push({ method, path, ...(body && { body }) });
        expect(new Headers(init.headers).get('Authorization')).toBe(`Bearer ${TOKEN}`);
        if (path === '') return json(200, { default_branch: 'main' });
        if (path === '/git/ref/heads/main')
          return started ? json(200, { object: { sha: 'c1' } }) : json(409, {});
        if (path === '/contents/README.md') {
          started = true;
          return json(201, {});
        }
        if (path === '/git/commits/c1') return json(200, { tree: { sha: 't1' } });
        if (path.startsWith('/git/trees/t1'))
          return json(200, { tree: [{ path: 'images/old' }], truncated: false });
        if (path === '/git/blobs') return json(201, { sha: `b${calls.length}` });
        if (path === '/git/trees') return json(201, { sha: 't2' });
        if (path === '/git/commits') return json(201, { sha: 'c2' });
        if (path === '/git/refs/heads/main') return json(200, {});
        return json(500, {});
      }),
    );
    return calls;
  }

  const files = (read = vi.fn(async () => new Uint8Array([1, 2, 3]))) => ({
    read,
    list: [
      { path: 'sauvegardes/x.json.gz', read },
      { path: 'images/old', read },
      { path: 'images/new', read },
    ],
  });

  it('sends only the missing files, in one commit', async () => {
    const calls = fakeGitHub({ empty: false });
    const { read, list } = files();
    const config = { repo: 'moi/sauvegardes', token: TOKEN };
    expect(await pushBackup(config, list, 'Sauvegarde')).toEqual({ sent: 2 });
    expect(read).toHaveBeenCalledTimes(2);
    const tree = calls.find((c) => c.path === '/git/trees');
    expect(tree?.body).toMatchObject({ base_tree: 't1' });
    expect((tree?.body?.tree as { path: string }[]).map((e) => e.path)).toEqual([
      'sauvegardes/x.json.gz',
      'images/new',
    ]);
    expect(calls.at(-1)).toMatchObject({ method: 'PATCH', body: { sha: 'c2' } });
  });

  it('starts a brand-new empty repository', async () => {
    const calls = fakeGitHub({ empty: true });
    await pushBackup({ repo: 'moi/sauvegardes', token: TOKEN }, files().list, 'Sauvegarde');
    expect(calls.some((c) => c.method === 'PUT' && c.path === '/contents/README.md')).toBe(true);
  });

  it('explains a refused token without showing it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 401 })),
    );
    const error = await pushBackup({ repo: 'moi/sauvegardes', token: TOKEN }, [], 'x').catch(
      (e: Error) => e,
    );
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain('jeton GitHub refusé');
    expect((error as Error).message).not.toContain(TOKEN);
  });
});

describe('daily backup at 7 in Paris', () => {
  it('finds the last 7 o’clock, winter and summer time', () => {
    // hiver : 7 h à Paris = 6 h UTC ; été : 5 h UTC
    expect(dailySlot(new Date('2026-12-12T10:00:00Z')).toISOString()).toBe(
      '2026-12-12T06:00:00.000Z',
    );
    expect(dailySlot(new Date('2026-07-01T10:00:00Z')).toISOString()).toBe(
      '2026-07-01T05:00:00.000Z',
    );
    // avant 7 h : celui de la veille
    expect(dailySlot(new Date('2026-12-12T05:59:00Z')).toISOString()).toBe(
      '2026-12-11T06:00:00.000Z',
    );
  });

  it('is due once per day, and catches up a missed one', () => {
    const at = (iso: string) => new Date(iso);
    expect(isBackupDue(null, at('2026-12-12T03:00:00Z'))).toBe(true);
    // faite hier à 7 h, il est 6 h 30 à Paris : pas encore
    expect(isBackupDue(at('2026-12-11T06:10:00Z'), at('2026-12-12T05:30:00Z'))).toBe(false);
    // 7 h passé : oui, puis plus une fois faite
    expect(isBackupDue(at('2026-12-11T06:10:00Z'), at('2026-12-12T06:05:00Z'))).toBe(true);
    expect(isBackupDue(at('2026-12-12T06:06:00Z'), at('2026-12-12T20:00:00Z'))).toBe(false);
    // site arrêté plusieurs jours : rattrapée au redémarrage
    expect(isBackupDue(at('2026-12-08T06:10:00Z'), at('2026-12-12T15:00:00Z'))).toBe(true);
  });
});
