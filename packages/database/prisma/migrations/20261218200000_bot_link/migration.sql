-- Liaison avec le nouveau bot : salon d'une fiche Sales, messages de rappel d'un lot, rappels coupés.
ALTER TABLE "Sale" ADD COLUMN "discordChannelId" TEXT;
ALTER TABLE "Machine" ADD COLUMN "remindersMuted" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Machine" ADD COLUMN "noticeMessageIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
