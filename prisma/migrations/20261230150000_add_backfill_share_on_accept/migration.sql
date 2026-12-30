-- The requester's choice, made with a Player Link request, to send a Backfill
-- Share once the link is accepted. Existing links never made that choice.

-- AlterTable
ALTER TABLE "PlayerLink" ADD COLUMN "backfillShareOnAccept" BOOLEAN NOT NULL DEFAULT false;
