import { Module } from '@nestjs/common';
import { ApiDocsController } from './api-docs.controller';
import { ApiDocsService } from './api-docs.service';
import { DocsAuthGuard } from './docs-auth.guard';
import { DocsLoginThrottle } from './docs-login-throttle';

/** Online API docs at `/docs` (see ApiDocsController); main.ts calls setupApiDocs. */
@Module({
  controllers: [ApiDocsController],
  providers: [ApiDocsService, DocsAuthGuard, DocsLoginThrottle],
})
export class ApiDocsModule {}
