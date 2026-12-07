import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import {
  TEST_PUSH_BODY_MAX,
  TEST_PUSH_TITLE_MAX,
} from '../../push/dto/push.dto';
import { API_KEY_SCOPES } from '../../api-keys/scopes';

// Response and request shapes of the developer REST API (/v1). Plain classes
// for the OpenAPI document; they never carry tokens, push tokens or hashes.

export class V1User {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'ana@example.com' })
  email: string;

  @ApiProperty({ example: 'Ana' })
  name: string;

  @ApiProperty({ example: 'es', description: 'UI language (es, en)' })
  locale: string;

  @ApiProperty({ enum: ['user', 'admin'] })
  role: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

export class V1ApiKey {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Mi script' })
  name: string;

  @ApiProperty({
    example: 'fk_live_a1B2',
    description: 'The first 12 characters of the secret',
  })
  prefix: string;

  @ApiProperty({
    enum: API_KEY_SCOPES,
    isArray: true,
    example: ['me:read', 'push:test'],
  })
  scopes: string[];

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Last call made with the key (updated at most once a minute)',
  })
  lastUsedAt: Date | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Null: never expires',
  })
  expiresAt: Date | null;
}

export class V1Auth {
  @ApiProperty({ enum: ['api_key'], example: 'api_key' })
  type: 'api_key';

  @ApiProperty({ type: V1ApiKey, description: 'The key making this request' })
  key: V1ApiKey;
}

export class V1PushDevice {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: ['ios', 'android'] })
  platform: string;

  @ApiProperty({ type: String, nullable: true, example: 'iPhone de Ana' })
  deviceName: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'iPhone 17 Pro' })
  model: string | null;

  @ApiProperty({ type: String, nullable: true, example: '26.1' })
  osVersion: string | null;

  @ApiProperty({ type: String, nullable: true, example: '1.4.0 (52)' })
  appVersion: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The session that registered it (null: registered before sessions existed)',
  })
  sessionId: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Last time the app registered it (start or foreground)',
  })
  lastSeenAt: Date;
}

export class V1Session {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: ['web', 'ios', 'android', 'unknown'] })
  client: string;

  @ApiProperty({ type: String, nullable: true })
  deviceName: string | null;

  @ApiProperty({ type: String, nullable: true })
  userAgent: string | null;

  @ApiProperty({ type: String, nullable: true })
  appVersion: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'Last IP seen' })
  ip: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Last sign-in or token refresh',
  })
  lastSeenAt: Date;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description: '7 days after the last refresh',
  })
  expiresAt: Date;

  @ApiProperty({
    type: [V1PushDevice],
    description: 'Phones this session registered for push',
  })
  devices: V1PushDevice[];
}

export class V1Me {
  @ApiProperty({ type: V1User })
  user: V1User;

  @ApiProperty({ type: V1Auth })
  auth: V1Auth;

  @ApiProperty({
    type: [V1Session],
    description: 'Open sessions (browsers and phones), most recent first',
  })
  sessions: V1Session[];

  @ApiProperty({
    type: [V1PushDevice],
    description:
      "Every phone that receives the user's push notifications, most recently seen first",
  })
  devices: V1PushDevice[];
}

export class V1TestPushBody {
  @ApiPropertyOptional({
    maxLength: TEST_PUSH_TITLE_MAX,
    example: 'Prueba',
    description: 'Default: "Notificación de prueba"',
  })
  @IsOptional()
  @IsString()
  @MaxLength(TEST_PUSH_TITLE_MAX)
  title?: string;

  @ApiPropertyOptional({
    maxLength: TEST_PUSH_BODY_MAX,
    example: 'Hola desde la API',
    description:
      'Default: "Si ves esto, las notificaciones llegan a este teléfono."',
  })
  @IsOptional()
  @IsString()
  @MaxLength(TEST_PUSH_BODY_MAX)
  body?: string;
}

export class V1TestPushResult {
  @ApiProperty({ format: 'uuid' })
  deviceId: string;

  @ApiProperty({
    enum: ['ok', 'error'],
    description: "'ok': Expo accepted it for delivery",
  })
  status: 'ok' | 'error';

  @ApiPropertyOptional({
    example: 'DeviceNotRegistered',
    description:
      "Expo's error. DeviceNotRegistered: the app was uninstalled; the device is forgotten.",
  })
  error?: string | null;

  @ApiPropertyOptional({ description: "Expo's ticket id, when accepted" })
  ticketId?: string | null;
}

export class V1Error {
  @ApiProperty({
    example: 'invalid_api_key',
    description:
      'invalid_api_key (401), not_found (404), invalid_request (400), rate_limited (429)',
  })
  error: string;

  @ApiProperty({ example: 'The API key is invalid, expired or revoked' })
  message: string;
}

export class V1ScopeError {
  @ApiProperty({ example: 'insufficient_scope' })
  error: string;

  @ApiProperty({
    enum: API_KEY_SCOPES,
    isArray: true,
    description: 'The scopes the route needs',
  })
  required: string[];

  @ApiProperty({ example: 'This API key needs the scope push:test' })
  message: string;
}
