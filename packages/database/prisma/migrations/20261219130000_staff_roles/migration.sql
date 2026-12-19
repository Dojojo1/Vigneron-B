-- Grade des employés : rôles Discord sur le serveur Vigneron, copiés par la synchronisation du bot.
-- AlterTable
ALTER TABLE "Employee" ADD COLUMN     "discordRoles" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "onServer" BOOLEAN;

