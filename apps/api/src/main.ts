import './load-env';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './modules/app.module';

// Synced rows carry "syncTxid" (a Postgres BigInt). Anything that turns a
// whole row into JSON (logs, stored results) writes it as a string instead
// of throwing.
(BigInt.prototype as unknown as { toJSON: () => string }).toJSON = function (
  this: bigint,
) {
  return this.toString();
};

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Behind Dokploy's reverse proxy (one hop): req.ip is the caller's address,
  // which the rate limit uses. TRUST_PROXY_HOPS=0 when exposed directly.
  app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS ?? 1));
  // Close Prisma connections cleanly when Docker stops the container.
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
}

void bootstrap();
