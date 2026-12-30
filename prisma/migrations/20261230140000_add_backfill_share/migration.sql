-- A Backfill Share: every eligible Owned Session of the sender Shared in one go
-- through a Player Link. Deleting the link deletes its Backfill Shares.

-- CreateTable
CREATE TABLE "BackfillShare" (
    "id" SERIAL NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "linkId" INTEGER NOT NULL,
    "senderId" INTEGER NOT NULL,
    "recipientId" INTEGER NOT NULL,

    CONSTRAINT "BackfillShare_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "SessionInvite" ADD COLUMN "backfillShareId" INTEGER;

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN "backfillShareId" INTEGER;

-- CreateIndex
CREATE INDEX "BackfillShare_linkId_idx" ON "BackfillShare"("linkId");

-- CreateIndex
CREATE INDEX "BackfillShare_recipientId_status_idx" ON "BackfillShare"("recipientId", "status");

-- CreateIndex
CREATE INDEX "SessionInvite_backfillShareId_idx" ON "SessionInvite"("backfillShareId");

-- AddForeignKey
ALTER TABLE "SessionInvite" ADD CONSTRAINT "SessionInvite_backfillShareId_fkey" FOREIGN KEY ("backfillShareId") REFERENCES "BackfillShare"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BackfillShare" ADD CONSTRAINT "BackfillShare_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "PlayerLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BackfillShare" ADD CONSTRAINT "BackfillShare_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BackfillShare" ADD CONSTRAINT "BackfillShare_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_backfillShareId_fkey" FOREIGN KEY ("backfillShareId") REFERENCES "BackfillShare"("id") ON DELETE SET NULL ON UPDATE CASCADE;
