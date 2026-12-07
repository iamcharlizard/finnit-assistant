import {
  Controller,
  Get,
  Req,
  Res,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ApiDocsService } from './api-docs.service';
import { DocsAuthGuard, DocsRequest, DocsUser } from './docs-auth.guard';
import { DocsErrorFilter } from './docs-errors';
import { graphiqlPage, indexPage, scalarPage } from './docs-html';
import { withServer } from './openapi';

/** This server's own origin (https behind the proxy, see `trust proxy`). */
function origin(req: Request): string {
  return `${req.protocol}://${req.get('host')}`;
}

function signedIn(req: DocsRequest): DocsUser {
  // DocsAuthGuard always sets it before a handler runs.
  return req.docsUser as DocsUser;
}

/**
 * The API documentation, behind HTTP Basic with the user's Finnit email and
 * password (DocsAuthGuard): the developer API's reference for every user,
 * the internal REST and GraphQL references for admins (`/docs/internal*`).
 */
@ApiExcludeController()
@Controller('docs')
@UseGuards(DocsAuthGuard)
@UseFilters(DocsErrorFilter)
export class ApiDocsController {
  constructor(private readonly docs: ApiDocsService) {}

  @Get()
  index(@Req() req: DocsRequest, @Res() res: Response): void {
    res.type('text/html').send(indexPage(signedIn(req)));
  }

  @Get('client')
  client(@Req() req: Request, @Res() res: Response): void {
    res.type('text/html').send(
      scalarPage({
        title: 'Finnit developer API',
        document: withServer(this.docs.clientDocument(), origin(req)),
        securityScheme: 'apiKey',
      }),
    );
  }

  @Get('client/openapi.json')
  clientSpec(@Req() req: Request, @Res() res: Response): void {
    res.json(withServer(this.docs.clientDocument(), origin(req)));
  }

  @Get('internal')
  internal(@Req() req: Request, @Res() res: Response): void {
    res.type('text/html').send(
      scalarPage({
        title: 'Finnit API (internal)',
        document: withServer(this.docs.internalDocument(), origin(req)),
        securityScheme: 'jwt',
      }),
    );
  }

  @Get('internal/openapi.json')
  internalSpec(@Req() req: Request, @Res() res: Response): void {
    res.json(withServer(this.docs.internalDocument(), origin(req)));
  }

  @Get('internal/graphql')
  graphql(@Res() res: Response): void {
    res.type('text/html').send(graphiqlPage());
  }

  @Get('internal/graphql/schema.graphql')
  graphqlSdl(@Res() res: Response): void {
    res
      .type('text/plain')
      .set('Content-Disposition', 'inline; filename="schema.graphql"')
      .send(this.docs.graphqlSdl());
  }

  @Get('internal/graphql/introspection.json')
  graphqlIntrospection(@Res() res: Response): void {
    res.json(this.docs.graphqlIntrospection());
  }
}
