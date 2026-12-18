-- CreateEnum
CREATE TYPE "SaleStatus" AS ENUM ('active', 'finished', 'cancelled');

-- CreateEnum
CREATE TYPE "SaleManualStatus" AS ENUM ('waiting', 'progress');

-- AlterTable
ALTER TABLE "Member" ADD COLUMN     "avatarHash" TEXT;

-- CreateTable
CREATE TABLE "Sale" (
    "id" INTEGER NOT NULL,
    "group" TEXT NOT NULL,
    "giver" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "receivedOn" DATE,
    "employee" TEXT NOT NULL,
    "employeeId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "status" "SaleStatus" NOT NULL DEFAULT 'active',
    "manualStatus" "SaleManualStatus" NOT NULL DEFAULT 'waiting',
    "treated" BIGINT NOT NULL DEFAULT 0,
    "progressDeduction" BIGINT NOT NULL DEFAULT 0,
    "receiver" TEXT,
    "receiverId" TEXT,
    "returnedOn" DATE,
    "archive" TEXT,
    "openingRef" TEXT,
    "openingAmount" BIGINT,
    "discordMessageId" TEXT,
    "threadId" TEXT,
    "completeNotified" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Sale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesArchive" (
    "name" TEXT NOT NULL,
    "year" INTEGER,
    "week" INTEGER,
    "sequence" INTEGER NOT NULL DEFAULT 1,
    "closedAt" TIMESTAMP(3),
    "mode" TEXT NOT NULL,

    CONSTRAINT "SalesArchive_pkey" PRIMARY KEY ("name")
);

-- CreateTable
CREATE TABLE "Machine" (
    "id" INTEGER NOT NULL,
    "amount" BIGINT NOT NULL,
    "launchedBy" TEXT NOT NULL,
    "actorId" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "recovered" BOOLEAN NOT NULL DEFAULT false,
    "recoveredBy" TEXT,
    "recoveredAt" TIMESTAMP(3),
    "cancelled" BOOLEAN NOT NULL DEFAULT false,
    "machineCount" INTEGER NOT NULL DEFAULT 5,
    "unitAmount" BIGINT NOT NULL DEFAULT 200000,
    "lotLabel" TEXT,
    "lotYear" TEXT,
    "historical" BOOLEAN NOT NULL DEFAULT false,
    "remindersSent" INTEGER NOT NULL DEFAULT 0,
    "lastReminderAt" TIMESTAMP(3),
    "discordMessageId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Machine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TombolaRecord" (
    "id" TEXT NOT NULL,
    "week" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "discordMessageId" TEXT,

    CONSTRAINT "TombolaRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TombolaVehicle" (
    "recordId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "price" BIGINT,
    "bought" BOOLEAN NOT NULL DEFAULT false,
    "paid" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "TombolaVehicle_pkey" PRIMARY KEY ("recordId","position")
);

-- CreateTable
CREATE TABLE "CatalogVehicle" (
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "CatalogVehicle_pkey" PRIMARY KEY ("kind","name")
);

-- CreateTable
CREATE TABLE "DomainEvent" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "page" TEXT NOT NULL,
    "action" TEXT,
    "target" TEXT,
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "author" TEXT NOT NULL,

    CONSTRAINT "DomainEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyHistory" (
    "id" TEXT NOT NULL,
    "gross" BIGINT NOT NULL,
    "company" BIGINT NOT NULL,
    "group" BIGINT NOT NULL,
    "operations" BIGINT NOT NULL,
    "asOf" DATE NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recordedBy" TEXT NOT NULL,
    "operationKey" TEXT NOT NULL,

    CONSTRAINT "CompanyHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ArchiveSheet" (
    "sheetId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "ArchiveSheet_pkey" PRIMARY KEY ("sheetId")
);

-- CreateTable
CREATE TABLE "ArchiveRow" (
    "sheetId" INTEGER NOT NULL,
    "row" INTEGER NOT NULL,
    "amount" BIGINT,
    "amountText" TEXT NOT NULL DEFAULT '',
    "receivedDate" TEXT NOT NULL DEFAULT '',
    "returnedDate" TEXT NOT NULL DEFAULT '',
    "group" TEXT NOT NULL DEFAULT '',
    "employee" TEXT NOT NULL DEFAULT '',
    "giver" TEXT NOT NULL DEFAULT '',
    "receiver" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "ArchiveRow_pkey" PRIMARY KEY ("sheetId","row")
);

-- CreateTable
CREATE TABLE "MachineSheetRow" (
    "sheet" TEXT NOT NULL,
    "row" INTEGER NOT NULL,
    "date" TEXT NOT NULL DEFAULT '',
    "time" TEXT NOT NULL DEFAULT '',
    "launchedBy" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,

    CONSTRAINT "MachineSheetRow_pkey" PRIMARY KEY ("sheet","row")
);

-- CreateTable
CREATE TABLE "MachineWeekCount" (
    "weekStart" DATE NOT NULL,
    "memberKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "count" INTEGER NOT NULL,

    CONSTRAINT "MachineWeekCount_pkey" PRIMARY KEY ("weekStart","memberKey")
);

-- CreateTable
CREATE TABLE "CoffreLog" (
    "sourceId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "eventAt" TIMESTAMP(3) NOT NULL,
    "action" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "playerName" TEXT NOT NULL,
    "playerDiscord" TEXT,
    "sourceUrl" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CoffreLog_pkey" PRIMARY KEY ("sourceId")
);

-- CreateTable
CREATE TABLE "CoffreExclusion" (
    "messageId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "relatedSaleId" INTEGER,

    CONSTRAINT "CoffreExclusion_pkey" PRIMARY KEY ("messageId")
);

-- CreateTable
CREATE TABLE "CoffreCheck" (
    "saleId" INTEGER NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "baselineTreated" BIGINT NOT NULL,
    "baselineAmount" BIGINT NOT NULL,

    CONSTRAINT "CoffreCheck_pkey" PRIMARY KEY ("saleId")
);

-- CreateTable
CREATE TABLE "BotRequest" (
    "id" BIGSERIAL NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kind" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "claimedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "doneAt" TIMESTAMP(3),
    "error" TEXT,

    CONSTRAINT "BotRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Sale_discordMessageId_key" ON "Sale"("discordMessageId");

-- CreateIndex
CREATE INDEX "Sale_createdAt_idx" ON "Sale"("createdAt");

-- CreateIndex
CREATE INDEX "Sale_status_idx" ON "Sale"("status");

-- CreateIndex
CREATE INDEX "Sale_archive_idx" ON "Sale"("archive");

-- CreateIndex
CREATE UNIQUE INDEX "Machine_discordMessageId_key" ON "Machine"("discordMessageId");

-- CreateIndex
CREATE INDEX "Machine_startedAt_idx" ON "Machine"("startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "TombolaRecord_discordMessageId_key" ON "TombolaRecord"("discordMessageId");

-- CreateIndex
CREATE INDEX "TombolaRecord_week_idx" ON "TombolaRecord"("week");

-- CreateIndex
CREATE INDEX "DomainEvent_createdAt_idx" ON "DomainEvent"("createdAt");

-- CreateIndex
CREATE INDEX "DomainEvent_page_createdAt_idx" ON "DomainEvent"("page", "createdAt");

-- CreateIndex
CREATE INDEX "CompanyHistory_recordedAt_idx" ON "CompanyHistory"("recordedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyHistory_recordedBy_operationKey_key" ON "CompanyHistory"("recordedBy", "operationKey");

-- CreateIndex
CREATE INDEX "CoffreLog_eventAt_sourceId_idx" ON "CoffreLog"("eventAt" DESC, "sourceId" DESC);

-- CreateIndex
CREATE INDEX "CoffreLog_messageId_idx" ON "CoffreLog"("messageId");

-- CreateIndex
CREATE INDEX "BotRequest_doneAt_id_idx" ON "BotRequest"("doneAt", "id");

-- AddForeignKey
ALTER TABLE "TombolaVehicle" ADD CONSTRAINT "TombolaVehicle_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "TombolaRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArchiveRow" ADD CONSTRAINT "ArchiveRow_sheetId_fkey" FOREIGN KEY ("sheetId") REFERENCES "ArchiveSheet"("sheetId") ON DELETE CASCADE ON UPDATE CASCADE;


-- Total de l'entreprise déclaré : chaque déclaration est conservée telle quelle.
CREATE FUNCTION "company_history_is_permanent"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Historique déclaré : modification interdite';
END;
$$;

CREATE TRIGGER "CompanyHistory_no_update_or_delete"
BEFORE UPDATE OR DELETE ON "CompanyHistory"
FOR EACH ROW EXECUTE FUNCTION "company_history_is_permanent"();

CREATE TRIGGER "CompanyHistory_no_truncate"
BEFORE TRUNCATE ON "CompanyHistory"
FOR EACH STATEMENT EXECUTE FUNCTION "company_history_is_permanent"();
