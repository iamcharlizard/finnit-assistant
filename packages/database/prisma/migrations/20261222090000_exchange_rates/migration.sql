-- Official exchange rates from Banco de México (DOF and FIX), global.
BEGIN;

CREATE TABLE "ExchangeRate" (
    "id" TEXT NOT NULL,
    "series" VARCHAR(20) NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "date" DATE NOT NULL,
    "rate" DECIMAL(12,6) NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExchangeRate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ExchangeRate_series_date_key" ON "ExchangeRate"("series", "date");
CREATE INDEX "ExchangeRate_currency_date_idx" ON "ExchangeRate"("currency", "date");

COMMIT;
