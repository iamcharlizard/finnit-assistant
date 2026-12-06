import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { GraphQLSchemaHost } from '@nestjs/graphql';
import type { OpenAPIObject } from '@nestjs/swagger';
import {
  type IntrospectionQuery,
  introspectionFromSchema,
  printSchema,
} from 'graphql';
import { clientDocument } from './openapi';

/**
 * Holds what the docs pages show: the OpenAPI documents (built once at
 * bootstrap by `setupApiDocs`, see main.ts) and the GraphQL schema, read
 * from memory so the docs work in production with introspection off.
 */
@Injectable()
export class ApiDocsService {
  private internal?: OpenAPIObject;
  private client?: OpenAPIObject;
  private sdl?: string;
  private introspection?: IntrospectionQuery;

  constructor(private readonly moduleRef: ModuleRef) {}

  setOpenApi(full: OpenAPIObject): void {
    this.internal = full;
    this.client = clientDocument(full);
  }

  internalDocument(): OpenAPIObject {
    return this.required(this.internal);
  }

  clientDocument(): OpenAPIObject {
    return this.required(this.client);
  }

  graphqlSdl(): string {
    this.sdl ??= printSchema(this.schema());
    return this.sdl;
  }

  graphqlIntrospection(): IntrospectionQuery {
    this.introspection ??= introspectionFromSchema(this.schema(), {
      descriptions: true,
      specifiedByUrl: true,
      directiveIsRepeatable: true,
      inputValueDeprecation: true,
    });
    return this.introspection;
  }

  private schema() {
    return this.moduleRef.get(GraphQLSchemaHost, { strict: false }).schema;
  }

  private required(doc: OpenAPIObject | undefined): OpenAPIObject {
    if (!doc) throw new Error('setupApiDocs(app) was not called in main.ts');
    return doc;
  }
}
