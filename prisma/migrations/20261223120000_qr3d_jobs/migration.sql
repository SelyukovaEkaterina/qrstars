-- Очередь серверного рендера 3D-роликов
CREATE TABLE "Qr3dJob" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "params" JSONB NOT NULL,
    "progress" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "fileKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Qr3dJob_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Qr3dJob_status_createdAt_idx" ON "Qr3dJob"("status", "createdAt");
