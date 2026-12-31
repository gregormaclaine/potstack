-- A Shared Session goes with the Player entry it stands on: removing the entry
-- (a Session edit that drops the Player) deletes the Shared Session. The foreign
-- key was ON DELETE SET NULL, which the NOT NULL "sessionPlayerId" column can
-- never satisfy.

-- DropForeignKey
ALTER TABLE "AcceptedSession" DROP CONSTRAINT "AcceptedSession_sessionPlayerId_fkey";

-- AddForeignKey
ALTER TABLE "AcceptedSession" ADD CONSTRAINT "AcceptedSession_sessionPlayerId_fkey" FOREIGN KEY ("sessionPlayerId") REFERENCES "SessionPlayer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
