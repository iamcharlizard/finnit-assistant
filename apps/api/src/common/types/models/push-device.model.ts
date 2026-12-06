import { Field, ID, ObjectType } from '@nestjs/graphql';
import type { PushDevice as PushDeviceRow } from '@finnit/database';

@ObjectType({ description: 'A phone that receives push notifications' })
export class PushDeviceInfo {
  @Field(() => ID)
  id: string;

  @Field({ description: "'ios' or 'android'" })
  platform: string;

  @Field(() => String, { nullable: true })
  deviceName: string | null;

  @Field(() => String, { nullable: true })
  model: string | null;

  @Field(() => String, { nullable: true })
  osVersion: string | null;

  @Field(() => String, { nullable: true })
  appVersion: string | null;

  @Field(() => String, {
    nullable: true,
    description: 'The session that registered it',
  })
  sessionId: string | null;

  @Field()
  createdAt: Date;

  @Field({
    description: 'Last time the app registered it (start or foreground)',
  })
  lastSeenAt: Date;
}

/** Never the push token: it's enough to send pushes to the phone. */
export function toPushDeviceInfo(row: PushDeviceRow): PushDeviceInfo {
  return {
    id: row.id,
    platform: row.platform,
    deviceName: row.deviceName,
    model: row.model,
    osVersion: row.osVersion,
    appVersion: row.appVersion,
    sessionId: row.sessionId,
    createdAt: row.createdAt,
    lastSeenAt: row.lastSeenAt,
  };
}
