-- CreateTable: таблица размеров товара для подбора по росту и весу.
-- Для существующих товаров строк нет: пока админ не заполнит таблицу, кнопка «подобрать размер» скрыта.
CREATE TABLE "ProductSizeChart" (
    "id" SERIAL NOT NULL,
    "productId" INTEGER NOT NULL,
    "size" TEXT NOT NULL,
    "heightMin" INTEGER NOT NULL,
    "heightMax" INTEGER NOT NULL,
    "weightMin" INTEGER NOT NULL,
    "weightMax" INTEGER NOT NULL,

    CONSTRAINT "ProductSizeChart_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProductSizeChart_productId_size_key" ON "ProductSizeChart"("productId", "size");

-- AddForeignKey
ALTER TABLE "ProductSizeChart" ADD CONSTRAINT "ProductSizeChart_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
