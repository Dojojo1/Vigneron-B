-- Captures du relevé du jeu gardées sur le site (ADR 0013).
CREATE TABLE "StatementCapture" (
    "id" TEXT NOT NULL,
    "week" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "addedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StatementCapture_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "StatementCapture_week_position_idx" ON "StatementCapture"("week", "position");
