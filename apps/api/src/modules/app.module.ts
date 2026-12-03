/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { Module } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { join } from 'path';

import { THROTTLER_OPTIONS } from '../common/throttling/throttling';
import { HealthController } from '../controllers/health.controller';
import { PrismaModule } from '../services/prisma.module';

import { FEATURE_MODULES } from './feature-modules';

const isProduction = process.env.NODE_ENV === 'production';

function envFlag(name: string, fallback: boolean): boolean {
  const value = process.env[name];
  return value === undefined ? fallback : value === 'true';
}

@Module({
  imports: [
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      // Production keeps the schema in memory: the container filesystem is
      // read-only for the app user and schema.gql is a dev artifact.
      autoSchemaFile: isProduction ? true : join(process.cwd(), 'schema.gql'),
      sortSchema: true,
      playground: envFlag('GRAPHQL_PLAYGROUND', !isProduction),
      introspection: envFlag('GRAPHQL_INTROSPECTION', !isProduction),
      context: ({ req, res }) => ({ req, res }),
    }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot(THROTTLER_OPTIONS),
    PrismaModule,
    ...FEATURE_MODULES,
  ],
  controllers: [HealthController],
})
export class AppModule {}
