CREATE TABLE "guild_support_goals" (
    "guildId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "channelId" TEXT,
    "title" TEXT NOT NULL DEFAULT 'Meta de apoiadores',
    "description" TEXT NOT NULL DEFAULT 'Juntos, vamos mais longe!',
    "supporterLabel" TEXT NOT NULL DEFAULT 'Apoiadores',
    "target" INTEGER NOT NULL DEFAULT 50,
    "accentColor" TEXT NOT NULL DEFAULT '#A78BFA',
    "roleIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "buttonUrl" TEXT,
    "pinMessage" BOOLEAN NOT NULL DEFAULT false,
    "publishedChannelId" TEXT,
    "pendingNonce" TEXT,
    "pinnedByGoal" BOOLEAN NOT NULL DEFAULT false,
    "messageId" TEXT,
    "renderHash" TEXT,
    "lastError" TEXT,
    "lastSyncedAt" TIMESTAMP(3),
    CONSTRAINT "guild_support_goals_pkey" PRIMARY KEY ("guildId")
);

ALTER TABLE "guild_support_goals" ADD CONSTRAINT "guild_support_goals_guildId_fkey"
FOREIGN KEY ("guildId") REFERENCES "guilds"("id") ON DELETE CASCADE ON UPDATE CASCADE;
