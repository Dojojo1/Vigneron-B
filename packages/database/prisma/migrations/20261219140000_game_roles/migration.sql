-- Rôles du serveur de l'entreprise, envoyés par vinbot. Les rôles des employés viennent désormais de
-- ce serveur, plus du serveur du bot Héritage : les anciennes copies sont effacées.
-- CreateTable
CREATE TABLE "GameRole" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "color" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GameRole_pkey" PRIMARY KEY ("id")
);

UPDATE "Employee" SET "onServer" = NULL, "discordRoles" = ARRAY[]::TEXT[];
