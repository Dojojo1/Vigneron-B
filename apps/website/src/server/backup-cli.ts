/**
 * Sauvegarde et restauration en local (ADR 0007), sur la base de DATABASE_URL.
 *   pnpm db:backup <dossier>             écrit une sauvegarde, même disposition que le dépôt GitHub
 *   pnpm db:restore <dossier> [fichier]  remplit une base neuve (par défaut : la plus récente)
 * Pour restaurer depuis GitHub : cloner le dépôt de sauvegarde, puis db:restore sur ce dossier.
 */
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createDatabase } from '@heritage/database';

import { backupFiles, decodeSnapshot, readSnapshot, restoreSnapshot, SNAPSHOT_DIR } from './backup';

const [command, folder, file] = process.argv.slice(2);
if (!['save', 'restore'].includes(command ?? '') || !folder) {
  process.stderr.write('Usage : pnpm db:backup <dossier> | pnpm db:restore <dossier> [fichier]\n');
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  process.stderr.write('DATABASE_URL manquante (apps/website/.env).\n');
  process.exit(1);
}

const root = path.resolve(folder);
const database = createDatabase(process.env.DATABASE_URL, { maxConnections: 1 });
try {
  if (command === 'save') {
    const snapshot = await readSnapshot(database.prisma);
    for (const entry of backupFiles(snapshot)) {
      const target = path.join(root, entry.path);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, await entry.read());
    }
    process.stdout.write(`Sauvegarde écrite dans ${root}\n`);
  } else {
    const names = (await readdir(path.join(root, SNAPSHOT_DIR))).filter((name) =>
      name.endsWith('.json.gz'),
    );
    const chosen = file ? path.basename(file) : names.sort().at(-1);
    if (!chosen) throw new Error(`Aucune sauvegarde dans ${path.join(root, SNAPSHOT_DIR)}.`);
    const snapshot = decodeSnapshot(await readFile(path.join(root, SNAPSHOT_DIR, chosen)));
    const counts = await restoreSnapshot(database.prisma, snapshot);
    process.stdout.write(
      `Restauré depuis ${chosen} :\n` +
        Object.entries(counts)
          .map(([name, count]) => `  ${name} : ${count}`)
          .join('\n') +
        '\n',
    );
  }
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
} finally {
  await database.close();
}
