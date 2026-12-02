-- Single OpenAI-compatible AI runtime: drop the Mistral provider selections.
-- The panel AI runs on the OpenAI-compatible provider only, so the dual
-- runtime columns and the moderation provider/fallback selection are removed.
ALTER TABLE "guild_configs" DROP COLUMN "aiModerationProvider";
ALTER TABLE "guild_configs" DROP COLUMN "aiModerationFallback";

ALTER TABLE "bot_settings" DROP COLUMN "panelAiProvider";
ALTER TABLE "bot_settings" DROP COLUMN "panelAiFallbackEnabled";
ALTER TABLE "bot_settings" DROP COLUMN "discordAiTextFallbackEnabled";
