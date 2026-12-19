/**
 * Au démarrage du serveur : la sauvegarde quotidienne est programmée (ADR 0007), et les logs du jeu
 * déjà reçus sont relus si leur lecture a changé avec ce déploiement (ADR 0008).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const [{ getDatabase }, { startBackupSchedule }, { refreshStoredLogs }] = await Promise.all([
    import('./server/database'),
    import('./server/backup-run'),
    import('./server/staff/store'),
  ]);
  try {
    const database = getDatabase();
    if (database && startBackupSchedule(database.prisma)) console.info('Daily backup scheduled.');
    // En arrière-plan : le site répond pendant la relecture.
    if (database) {
      refreshStoredLogs(database.prisma).catch(() =>
        console.error('Game logs could not be reread at startup.'),
      );
    }
  } catch {
    console.error('Backup schedule could not start (database unavailable).');
  }
}
