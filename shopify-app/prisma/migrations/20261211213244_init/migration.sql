-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "isOnline" BOOLEAN NOT NULL DEFAULT false,
    "scope" TEXT,
    "expires" TIMESTAMP(3),
    "accessToken" TEXT NOT NULL,
    "userId" BIGINT,
    "firstName" TEXT,
    "lastName" TEXT,
    "email" TEXT,
    "accountOwner" BOOLEAN NOT NULL DEFAULT false,
    "locale" TEXT,
    "collaborator" BOOLEAN DEFAULT false,
    "emailVerified" BOOLEAN DEFAULT false,
    "refreshToken" TEXT,
    "refreshTokenExpires" TIMESTAMP(3),

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Shop" (
    "id" TEXT NOT NULL,
    "writeKey" TEXT NOT NULL,
    "installedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "uninstalledAt" TIMESTAMP(3),
    "appInstallationId" TEXT,
    "pixelId" TEXT,
    "autonomy" TEXT NOT NULL DEFAULT 'validation',
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0.95,
    "minVisitors" INTEGER NOT NULL DEFAULT 400,
    "minConversions" INTEGER NOT NULL DEFAULT 20,
    "minDays" INTEGER NOT NULL DEFAULT 7,
    "maxDays" INTEGER NOT NULL DEFAULT 28,
    "holdbackPercent" INTEGER NOT NULL DEFAULT 5,
    "protectedSelectors" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "retentionDays" INTEGER NOT NULL DEFAULT 90,
    "configRev" INTEGER NOT NULL DEFAULT 0,
    "publishedAt" TIMESTAMP(3),
    "publishError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Shop_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Experiment" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "hypothesis" TEXT NOT NULL,
    "observation" TEXT,
    "pageType" TEXT NOT NULL,
    "pathFilter" TEXT,
    "segment" JSONB NOT NULL DEFAULT '{}',
    "traffic" INTEGER NOT NULL DEFAULT 100,
    "metric" TEXT NOT NULL DEFAULT 'order',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "risk" TEXT NOT NULL DEFAULT 'standard',
    "riskReasons" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "source" TEXT NOT NULL DEFAULT 'merchant',
    "salt" TEXT NOT NULL,
    "restarts" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "outcome" TEXT,
    "winner" TEXT,
    "result" JSONB,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Experiment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Variant" (
    "id" TEXT NOT NULL,
    "experimentId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "weight" INTEGER NOT NULL DEFAULT 50,
    "ops" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "Variant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Rollout" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "experimentId" TEXT,
    "variantKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "pageType" TEXT NOT NULL,
    "pathFilter" TEXT,
    "segment" JSONB NOT NULL DEFAULT '{}',
    "ops" JSONB NOT NULL,
    "holdback" INTEGER NOT NULL DEFAULT 5,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "risk" TEXT NOT NULL DEFAULT 'standard',
    "salt" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "outcome" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Rollout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Allocation" (
    "scopeId" TEXT NOT NULL,
    "visitorId" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "arm" TEXT NOT NULL,
    "firstSeenAt" TIMESTAMP(3) NOT NULL,
    "device" TEXT,
    "visitorType" TEXT,
    "source" TEXT,
    "country" TEXT,
    "addToCartAt" TIMESTAMP(3),
    "checkoutAt" TIMESTAMP(3),
    "convertedAt" TIMESTAMP(3),
    "orders" INTEGER NOT NULL DEFAULT 0,
    "revenueCents" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Allocation_pkey" PRIMARY KEY ("scopeId","visitorId")
);

-- CreateTable
CREATE TABLE "VisitorDay" (
    "shopId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "visitorId" TEXT NOT NULL,
    "device" TEXT,
    "source" TEXT,
    "visitorType" TEXT,
    "pageViews" INTEGER NOT NULL DEFAULT 0,
    "viewedProduct" BOOLEAN NOT NULL DEFAULT false,
    "addedToCart" BOOLEAN NOT NULL DEFAULT false,
    "startedCheckout" BOOLEAN NOT NULL DEFAULT false,
    "purchased" BOOLEAN NOT NULL DEFAULT false,
    "revenueCents" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "VisitorDay_pkey" PRIMARY KEY ("shopId","day","visitorId")
);

-- CreateTable
CREATE TABLE "ProductDay" (
    "shopId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "productId" TEXT NOT NULL,
    "title" TEXT,
    "views" INTEGER NOT NULL DEFAULT 0,
    "addToCarts" INTEGER NOT NULL DEFAULT 0,
    "purchases" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ProductDay_pkey" PRIMARY KEY ("shopId","day","productId")
);

-- CreateTable
CREATE TABLE "VisitorAlias" (
    "shopId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "visitorId" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VisitorAlias_pkey" PRIMARY KEY ("shopId","clientId")
);

-- CreateTable
CREATE TABLE "OrderSeen" (
    "shopId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderSeen_pkey" PRIMARY KEY ("shopId","orderId")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetId" TEXT,
    "detail" JSONB,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Session_shop_idx" ON "Session"("shop");

-- CreateIndex
CREATE UNIQUE INDEX "Shop_writeKey_key" ON "Shop"("writeKey");

-- CreateIndex
CREATE INDEX "Experiment_shopId_status_idx" ON "Experiment"("shopId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Variant_experimentId_key_key" ON "Variant"("experimentId", "key");

-- CreateIndex
CREATE INDEX "Rollout_shopId_status_idx" ON "Rollout"("shopId", "status");

-- CreateIndex
CREATE INDEX "Allocation_shopId_visitorId_idx" ON "Allocation"("shopId", "visitorId");

-- CreateIndex
CREATE INDEX "Allocation_scopeId_arm_idx" ON "Allocation"("scopeId", "arm");

-- CreateIndex
CREATE INDEX "VisitorDay_shopId_day_idx" ON "VisitorDay"("shopId", "day");

-- CreateIndex
CREATE INDEX "ProductDay_shopId_day_idx" ON "ProductDay"("shopId", "day");

-- CreateIndex
CREATE INDEX "AuditLog_shopId_at_idx" ON "AuditLog"("shopId", "at");

-- AddForeignKey
ALTER TABLE "Experiment" ADD CONSTRAINT "Experiment_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Variant" ADD CONSTRAINT "Variant_experimentId_fkey" FOREIGN KEY ("experimentId") REFERENCES "Experiment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rollout" ADD CONSTRAINT "Rollout_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
