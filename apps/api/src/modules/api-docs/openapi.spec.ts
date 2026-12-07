import type { OpenAPIObject } from '@nestjs/swagger';
import { clientDocument, withServer } from './openapi';

const full = {
  openapi: '3.0.0',
  info: { title: 'Finnit API', version: '1', description: 'internal' },
  tags: [{ name: 'Developer API' }, { name: 'Receipts' }],
  paths: {
    '/v1/me': {
      get: {
        tags: ['Developer API'],
        responses: {
          200: {
            description: '',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Me' },
              },
            },
          },
        },
      },
    },
    '/v1beta/x': { get: { responses: {} } },
    '/receipts': {
      post: {
        tags: ['Receipts'],
        responses: {
          202: {
            description: '',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Receipt' },
              },
            },
          },
        },
      },
    },
  },
  components: {
    schemas: {
      Me: {
        type: 'object',
        properties: { device: { $ref: '#/components/schemas/Device' } },
      },
      Device: { type: 'object' },
      Receipt: { type: 'object' },
    },
    securitySchemes: {
      apiKey: { type: 'http', scheme: 'bearer' },
      jwt: { type: 'http', scheme: 'bearer' },
    },
  },
} as unknown as OpenAPIObject;

describe('clientDocument', () => {
  const client = clientDocument(full);

  it('keeps only the developer API paths', () => {
    expect(Object.keys(client.paths)).toEqual(['/v1/me']);
  });

  it('keeps the schemas they reference, transitively, and nothing else', () => {
    expect(Object.keys(client.components?.schemas ?? {}).sort()).toEqual([
      'Device',
      'Me',
    ]);
  });

  it('keeps their tags and only the API key scheme', () => {
    expect(client.tags).toEqual([{ name: 'Developer API' }]);
    expect(Object.keys(client.components?.securitySchemes ?? {})).toEqual([
      'apiKey',
    ]);
    expect(client.info.description).not.toBe('internal');
  });

  it('points "Try it" at the given server without changing the original', () => {
    expect(withServer(client, 'https://api.example.com').servers).toEqual([
      { url: 'https://api.example.com' },
    ]);
    expect(client.servers).toBeUndefined();
  });
});
