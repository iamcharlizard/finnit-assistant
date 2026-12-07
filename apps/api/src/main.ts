import './load-env';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import './common/json/bigint-json';
import { AppModule } from './modules/app.module';
import { setupApiDocs } from './modules/api-docs/setup-api-docs';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Behind Dokploy's reverse proxy (one hop): req.ip is the caller's address,
  // which the rate limit uses. TRUST_PROXY_HOPS=0 when exposed directly.
  app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS ?? 1));
  // Close Prisma connections cleanly when Docker stops the container.
  app.enableShutdownHooks();
  // OpenAPI documents for the /docs pages (signed in, see ApiDocsModule).
  setupApiDocs(app);
  await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
}

void bootstrap();
