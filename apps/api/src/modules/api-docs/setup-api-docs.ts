import type { INestApplication } from '@nestjs/common';
import { ApiDocsService } from './api-docs.service';
import { buildOpenApiDocument } from './openapi';

/**
 * Builds the OpenAPI documents from the REST controllers once, at bootstrap
 * (before `listen`), and hands them to the `/docs` pages.
 */
export function setupApiDocs(app: INestApplication): void {
  app.get(ApiDocsService).setOpenApi(buildOpenApiDocument(app));
}
