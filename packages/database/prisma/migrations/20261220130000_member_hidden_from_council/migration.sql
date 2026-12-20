-- « Retirer de la liste » du Conseil des Accès : le compte revient à sa prochaine connexion Discord.
ALTER TABLE "Member" ADD COLUMN "hiddenFromCouncil" BOOLEAN NOT NULL DEFAULT false;
