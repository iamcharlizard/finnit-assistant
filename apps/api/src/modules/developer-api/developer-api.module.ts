import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { PushModule } from '../push/push.module';
import { SessionsModule } from '../sessions/sessions.module';
import { V1Controller } from './v1.controller';

/** The versioned REST API for the user's own scripts (API keys). */
@Module({
  imports: [ApiKeysModule, SessionsModule, PushModule],
  controllers: [V1Controller],
})
export class DeveloperApiModule {}
