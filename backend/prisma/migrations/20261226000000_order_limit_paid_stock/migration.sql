ALTER TYPE "OrderStatus" ADD VALUE 'PAID' AFTER 'NEW';

ALTER TABLE "Order" ADD COLUMN "stockReserved" BOOLEAN NOT NULL DEFAULT false;
-- У старых неотменённых заказов товар уже списан.
UPDATE "Order" SET "stockReserved" = true WHERE "status" <> 'CANCELLED';

CREATE TABLE "OrderAttempt" (
    "id" SERIAL NOT NULL,
    "ip" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OrderAttempt_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "OrderAttempt_ip_createdAt_idx" ON "OrderAttempt"("ip", "createdAt");
