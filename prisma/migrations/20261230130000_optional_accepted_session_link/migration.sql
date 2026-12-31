-- AlterTable
-- A Shared Session outlives the Player Link it came through: deleting the link
-- sets "linkId" to NULL (the foreign key is already ON DELETE SET NULL).
ALTER TABLE "AcceptedSession" ALTER COLUMN "linkId" DROP NOT NULL;
