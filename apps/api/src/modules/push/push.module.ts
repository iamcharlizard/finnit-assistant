import { Module } from '@nestjs/common';
import { createPushClient, PUSH_CLIENT } from './push-client';
import { PushDispatcherService } from './push-dispatcher.service';
import { PushResolver } from './push.resolver';
import { PushService } from './push.service';

@Module({
  providers: [
    { provide: PUSH_CLIENT, useFactory: createPushClient },
    PushService,
    PushDispatcherService,
    PushResolver,
  ],
})
export class PushModule {}
