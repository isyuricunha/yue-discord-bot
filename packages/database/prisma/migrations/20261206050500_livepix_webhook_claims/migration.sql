-- Persist attempt ownership without altering historical webhook outcomes.
ALTER TABLE "livepix_webhook_events"
    ADD COLUMN "claimToken" TEXT,
    ADD COLUMN "claimExpiresAt" TIMESTAMP(3);
