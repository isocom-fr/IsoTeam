-- Lot E : serveur MCP pour les agents IA, fermé par défaut, sous contrôle de l'administrateur.

-- Réglages (une seule ligne, id = 1) : interrupteur général coupé, aucune exclusion.
CREATE TABLE "McpSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "excludedChannelIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "excludedTeamIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "McpSettings_pkey" PRIMARY KEY ("id")
);

-- Accès accordé personne par personne par un administrateur.
CREATE TABLE "McpAccess" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "canPropose" BOOLEAN NOT NULL DEFAULT false,
    "canManageTasks" BOOLEAN NOT NULL DEFAULT false,
    "grantedById" TEXT,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "warningAcceptedAt" TIMESTAMP(3),
    "visibility" TEXT NOT NULL DEFAULT 'none',
    "selectedConversationIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "selectedChannelIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    CONSTRAINT "McpAccess_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "McpAccess_userId_key" ON "McpAccess"("userId");
ALTER TABLE "McpAccess" ADD CONSTRAINT "McpAccess_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Jetons : personnels (Claude Code) et OAuth (Claude.ai), stockés hachés (SHA-256).
CREATE TABLE "McpToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'personal',
    "tokenHash" TEXT NOT NULL,
    "grantId" TEXT NOT NULL,
    "clientId" TEXT,
    "lastUsedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "McpToken_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "McpToken_tokenHash_key" ON "McpToken"("tokenHash");
CREATE INDEX "McpToken_userId_idx" ON "McpToken"("userId");
CREATE INDEX "McpToken_grantId_idx" ON "McpToken"("grantId");
ALTER TABLE "McpToken" ADD CONSTRAINT "McpToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Journal des appels (sans contenu de message), conservé 12 mois.
CREATE TABLE "McpAuditLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenId" TEXT,
    "tool" TEXT NOT NULL,
    "targetType" TEXT,
    "targetId" TEXT,
    "ok" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "McpAuditLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "McpAuditLog_createdAt_idx" ON "McpAuditLog"("createdAt");
CREATE INDEX "McpAuditLog_userId_createdAt_idx" ON "McpAuditLog"("userId", "createdAt");
CREATE INDEX "McpAuditLog_tokenId_createdAt_idx" ON "McpAuditLog"("tokenId", "createdAt");

-- Propositions de l'agent, validées par la personne dans IsoTeams.
CREATE TABLE "McpProposal" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenId" TEXT,
    "tokenName" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "conversationId" TEXT,
    "channelId" TEXT,
    "parentId" TEXT,
    "messageId" TEXT,
    "cardId" TEXT,
    "content" TEXT,
    "data" JSONB,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "resultId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),
    CONSTRAINT "McpProposal_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "McpProposal_userId_status_idx" ON "McpProposal"("userId", "status");
CREATE INDEX "McpProposal_conversationId_idx" ON "McpProposal"("conversationId");
CREATE INDEX "McpProposal_channelId_idx" ON "McpProposal"("channelId");
CREATE INDEX "McpProposal_cardId_idx" ON "McpProposal"("cardId");
ALTER TABLE "McpProposal" ADD CONSTRAINT "McpProposal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Codes d'autorisation OAuth (usage unique, 5 minutes), hachés.
CREATE TABLE "McpOAuthCode" (
    "id" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "clientName" TEXT NOT NULL,
    "redirectUri" TEXT NOT NULL,
    "codeChallenge" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "McpOAuthCode_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "McpOAuthCode_codeHash_key" ON "McpOAuthCode"("codeHash");
ALTER TABLE "McpOAuthCode" ADD CONSTRAINT "McpOAuthCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
