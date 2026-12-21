-- Rollback of 20261222090000_exchange_rates: drops the stored Banxico rates
-- (they are fetched again after a redeploy).
BEGIN;

DROP TABLE IF EXISTS "ExchangeRate";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261222090000_exchange_rates';

COMMIT;
