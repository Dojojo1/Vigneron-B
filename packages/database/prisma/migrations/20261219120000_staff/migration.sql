-- Gestion des employés depuis les logs du jeu (ADR 0008) : logs relayés par vinbot, employés, corrections de prime.
-- CreateTable
CREATE TABLE "GameLog" (
    "sourceId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "eventAt" TIMESTAMP(3) NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "fields" JSONB NOT NULL,
    "actorGameId" TEXT,
    "actorName" TEXT,
    "actorDiscord" TEXT,
    "targetGameId" TEXT,
    "targetName" TEXT,
    "targetDiscord" TEXT,
    "amount" BIGINT,
    "quantity" INTEGER,
    "details" JSONB NOT NULL DEFAULT '{}',
    "sourceUrl" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GameLog_pkey" PRIMARY KEY ("sourceId")
);

-- CreateTable
CREATE TABLE "Employee" (
    "gameId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "discordId" TEXT,
    "playerName" TEXT,
    "gameGrade" TEXT,
    "recruitedById" TEXT,
    "hiredAt" TIMESTAMP(3),
    "leftAt" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Employee_pkey" PRIMARY KEY ("gameId")
);

-- CreateTable
CREATE TABLE "BonusAdjustment" (
    "weekStart" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "note" TEXT,
    "updatedBy" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BonusAdjustment_pkey" PRIMARY KEY ("weekStart","gameId")
);

-- CreateIndex
CREATE INDEX "GameLog_kind_eventAt_idx" ON "GameLog"("kind", "eventAt");

-- CreateIndex
CREATE INDEX "GameLog_actorGameId_eventAt_idx" ON "GameLog"("actorGameId", "eventAt");

-- CreateIndex
CREATE INDEX "GameLog_eventAt_sourceId_idx" ON "GameLog"("eventAt" DESC, "sourceId" DESC);

-- CreateIndex
CREATE INDEX "Employee_discordId_idx" ON "Employee"("discordId");

