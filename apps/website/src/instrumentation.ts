/** Au démarrage du serveur : la sauvegarde quotidienne est programmée (ADR 0007). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const [{ getDatabase }, { startBackupSchedule }] = await Promise.all([
    import('./server/database'),
    import('./server/backup-run'),
  ]);
  try {
    const database = getDatabase();
    if (database && startBackupSchedule(database.prisma)) console.info('Daily backup scheduled.');
  } catch {
    console.error('Backup schedule could not start (database unavailable).');
  }
}
