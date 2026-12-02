-- Single OpenAI-compatible AI runtime: drop the removed dual-runtime
-- provider selection columns.
-- The panel AI runs on the OpenAI-compatible provider only, so the dual
-- runtime columns and the moderation provider/fallback selection are removed.
-- Invalidate persisted panel conversations from the previous runtime. The
-- insert case covers deployments that had an agent-based runtime but no
-- BotSettings row yet; existing rows advance their current version.
INSERT INTO "bot_settings" ("id", "updatedAt", "panelAiConversationVersion")
VALUES ('global', CURRENT_TIMESTAMP, 2)
ON CONFLICT ("id") DO UPDATE SET
  "panelAiConversationVersion" = "bot_settings"."panelAiConversationVersion" + 1,
  "updatedAt" = CURRENT_TIMESTAMP;

ALTER TABLE "guild_configs" DROP COLUMN "aiModerationProvider";
ALTER TABLE "guild_configs" DROP COLUMN "aiModerationFallback";

ALTER TABLE "bot_settings" DROP COLUMN "panelAiProvider";
ALTER TABLE "bot_settings" DROP COLUMN "panelAiFallbackEnabled";
ALTER TABLE "bot_settings" DROP COLUMN "discordAiTextFallbackEnabled";
