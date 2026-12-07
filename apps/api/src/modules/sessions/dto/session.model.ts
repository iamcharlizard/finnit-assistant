import { Field, ID, ObjectType } from '@nestjs/graphql';
import type { PushDevice, UserSession } from '@finnit/database';
import {
  PushDeviceInfo,
  toPushDeviceInfo,
} from '../../../common/types/models/push-device.model';

@ObjectType({ description: 'A sign-in on a browser or phone' })
export class SessionInfo {
  @Field(() => ID)
  id: string;

  @Field({ description: "'web', 'ios', 'android' or 'unknown'" })
  client: string;

  @Field(() => String, { nullable: true })
  deviceName: string | null;

  @Field(() => String, { nullable: true })
  userAgent: string | null;

  @Field(() => String, { nullable: true })
  appVersion: string | null;

  @Field(() => String, { nullable: true, description: 'Last IP seen' })
  ip: string | null;

  @Field()
  createdAt: Date;

  @Field({ description: 'Last sign-in or token refresh' })
  lastSeenAt: Date;

  @Field()
  expiresAt: Date;

  @Field({ description: 'The session making this request' })
  current: boolean;

  @Field(() => [PushDeviceInfo], {
    description: 'Phones this session registered for push',
  })
  devices: PushDeviceInfo[];
}

export function toSessionInfo(
  row: UserSession & { pushDevices: PushDevice[] },
  currentId: string | undefined,
): SessionInfo {
  return {
    id: row.id,
    client: row.client,
    deviceName: row.deviceName,
    userAgent: row.userAgent,
    appVersion: row.appVersion,
    ip: row.ip,
    createdAt: row.createdAt,
    lastSeenAt: row.lastSeenAt,
    expiresAt: row.expiresAt,
    current: row.id === currentId,
    devices: row.pushDevices.map(toPushDeviceInfo),
  };
}
