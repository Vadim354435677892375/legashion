ALTER TYPE "OrderStatus" ADD VALUE 'PAID' AFTER 'NEW';

ALTER TABLE "Order" ADD COLUMN "stockReserved" BOOLEAN NOT NULL DEFAULT false;
-- У старых неотменённых заказов товар уже списан.
UPDATE "Order" SET "stockReserved" = true WHERE "status" <> 'CANCELLED';
