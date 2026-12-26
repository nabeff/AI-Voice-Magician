-- CreateEnum
CREATE TYPE "ShowStatus" AS ENUM ('STARTED', 'REVEALED', 'FAILED', 'ABANDONED');

-- CreateTable
CREATE TABLE "Show" (
    "id" TEXT NOT NULL,
    "roomName" TEXT NOT NULL,
    "seed" INTEGER NOT NULL,
    "status" "ShowStatus" NOT NULL DEFAULT 'STARTED',
    "revealedCard" TEXT,
    "corrected" BOOLEAN NOT NULL DEFAULT false,
    "confirmed" BOOLEAN,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "Show_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShowEvent" (
    "id" TEXT NOT NULL,
    "showId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShowEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Show_roomName_key" ON "Show"("roomName");

-- CreateIndex
CREATE INDEX "ShowEvent_showId_createdAt_idx" ON "ShowEvent"("showId", "createdAt");

-- AddForeignKey
ALTER TABLE "ShowEvent" ADD CONSTRAINT "ShowEvent_showId_fkey" FOREIGN KEY ("showId") REFERENCES "Show"("id") ON DELETE CASCADE ON UPDATE CASCADE;
