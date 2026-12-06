import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';

/** Paths of the developer API (API keys), the only ones clients see. */
export const CLIENT_PATH_PREFIX = '/v1';

const CLIENT_DESCRIPTION = [
  'The Finnit developer API.',
  '',
  'Authenticate every request with an API key: `Authorization: Bearer fk_live_…`',
  '(or `fk_test_…`). Create and revoke keys in the Finnit web app under',
  'Ajustes → Desarrolladores; each key only has the scopes picked for it.',
  '',
  'To try an endpoint here, paste your key in the authentication box and press',
  '"Test Request": the request goes to this same server.',
].join('\n');

const INTERNAL_DESCRIPTION = [
  "Every REST endpoint of the Finnit API (internal, admins only). The apps'",
  'own endpoints take an access token (`jwt`): get one with the GraphQL',
  '`signIn` mutation. The developer API (`/v1`) takes an API key (`apiKey`).',
  '',
  'Most of the API is GraphQL: see /docs/internal/graphql.',
].join('\n');

/** The whole OpenAPI document of the app's REST controllers. */
export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Finnit API')
    .setDescription(INTERNAL_DESCRIPTION)
    .setVersion('1')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'fk_live_… / fk_test_…',
        description: 'API key fk_live_…/fk_test_…',
      },
      'apiKey',
    )
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Access token from signIn',
      },
      'jwt',
    )
    .build();
  return SwaggerModule.createDocument(app, config);
}

/** Every `#/components/...` reference inside a value. */
function refsIn(value: unknown, found: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) refsIn(item, found);
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (key === '$ref' && typeof child === 'string') found.add(child);
      else refsIn(child, found);
    }
  }
}

/**
 * The client's document: only the developer API's paths, the components
 * they reference (and those reference), their tags and the API key scheme.
 */
export function clientDocument(full: OpenAPIObject): OpenAPIObject {
  const paths = Object.fromEntries(
    Object.entries(full.paths).filter(
      ([path]) =>
        path === CLIENT_PATH_PREFIX ||
        path.startsWith(`${CLIENT_PATH_PREFIX}/`),
    ),
  );

  const refs = new Set<string>();
  refsIn(paths, refs);
  const schemas = full.components?.schemas ?? {};
  const keptSchemas: Record<string, unknown> = {};
  const pending = [...refs];
  while (pending.length > 0) {
    const ref = pending.pop() as string;
    const name = /^#\/components\/schemas\/(.+)$/.exec(ref)?.[1];
    if (!name || name in keptSchemas || !(name in schemas)) continue;
    keptSchemas[name] = schemas[name];
    const inner = new Set<string>();
    refsIn(schemas[name], inner);
    pending.push(...inner);
  }

  const usedTags = new Set<string>();
  for (const item of Object.values(paths)) {
    for (const operation of Object.values(item ?? {})) {
      const tags = (operation as { tags?: unknown })?.tags;
      if (Array.isArray(tags)) {
        for (const tag of tags) usedTags.add(String(tag));
      }
    }
  }

  const apiKey = full.components?.securitySchemes?.apiKey;
  return {
    ...full,
    info: { ...full.info, description: CLIENT_DESCRIPTION },
    paths,
    tags: (full.tags ?? []).filter((tag) => usedTags.has(tag.name)),
    components: {
      schemas: keptSchemas as NonNullable<
        OpenAPIObject['components']
      >['schemas'],
      securitySchemes: apiKey ? { apiKey } : {},
    },
  };
}

/** The document with this server as its only one, so "Try it" calls it. */
export function withServer(doc: OpenAPIObject, origin: string): OpenAPIObject {
  return { ...doc, servers: [{ url: origin }] };
}
