-- Compte Discord choisi à la main : les logs du jeu ne le remplacent plus.
ALTER TABLE "Employee" ADD COLUMN "discordLocked" BOOLEAN NOT NULL DEFAULT false;
