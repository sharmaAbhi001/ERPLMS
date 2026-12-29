-- Password-reset OTPs need brute-force protection and a delivery trail.
--   attempts    caps wrong guesses per code
--   consumedAt  burns a code so it can never be replayed
--   destination records the address the code was emailed to

ALTER TABLE "OtpVerification" ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "OtpVerification" ADD COLUMN "destination" TEXT;
ALTER TABLE "OtpVerification" ADD COLUMN "consumedAt" TIMESTAMP(3);

CREATE INDEX "OtpVerification_userId_type_createdAt_idx" ON "OtpVerification"("userId", "type", "createdAt");
