-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "payment_ref" VARCHAR(100);

-- CreateIndex
CREATE UNIQUE INDEX "orders_payment_ref_key" ON "orders"("payment_ref");

