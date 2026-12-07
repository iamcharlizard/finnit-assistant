import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Req,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { User as UserRow } from '@finnit/database';
import {
  ApiKeyGuard,
  type ApiKeyRequest,
} from '../../common/guards/api-key.guard';
import {
  ApiKeyThrottlerGuard,
  apiKeyLimit,
} from '../../common/guards/api-key-throttler.guard';
import { RequireScopes, ScopesGuard } from '../../common/guards/scopes.guard';
import {
  ErrorCode,
  FinnitGraphQLError,
} from '../../common/exceptions/graphql-error.exception';
import type { ApiKeyRecord } from '../api-keys/api-keys.service';
import { PushService } from '../push/push.service';
import { toSessionInfo } from '../sessions/dto/session.model';
import { SessionsService } from '../sessions/sessions.service';
import {
  V1Error,
  V1Me,
  V1ScopeError,
  V1TestPushBody,
  V1TestPushResult,
} from './dto/v1.dto';

type AuthedRequest = ApiKeyRequest & { user: UserRow; apiKey: ApiKeyRecord };

/** Test pushes per minute per key (the default is 60 calls). */
export const PUSH_TEST_LIMIT = 10;

/** Body checks: unknown fields and wrong types answer 400 invalid_request. */
const bodyPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  exceptionFactory: (errors) =>
    new BadRequestException({
      error: 'invalid_request',
      message: errors
        .flatMap((e) => Object.values(e.constraints ?? {}))
        .join('; '),
    }),
});

/** Services throw GraphQL errors: the REST shape is `{ error, message }`. */
function restError(error: unknown): unknown {
  if (!(error instanceof FinnitGraphQLError)) return error;
  if (error.extensions.code === ErrorCode.NOT_FOUND) {
    return new NotFoundException({
      error: 'not_found',
      message: error.message,
    });
  }
  return new BadRequestException({
    error: 'invalid_request',
    message: error.message,
  });
}

/**
 * The developer REST API, authenticated with the user's API keys
 * (`Authorization: Bearer fk_…`). Every route declares its scope.
 *
 *   curl -H "Authorization: Bearer $FINNIT_API_KEY" https://api.<domain>/v1/me
 */
@ApiTags('Developer API')
@ApiBearerAuth('apiKey')
@ApiResponse({
  status: 401,
  description: 'Missing, invalid, expired or revoked API key',
  type: V1Error,
})
@ApiResponse({
  status: 403,
  description: 'The API key lacks a scope this route needs',
  type: V1ScopeError,
})
@ApiResponse({
  status: 429,
  description: 'Too many requests with this API key (Retry-After in seconds)',
  type: V1Error,
})
@Controller('v1')
@UseGuards(ApiKeyGuard, ScopesGuard, ApiKeyThrottlerGuard)
export class V1Controller {
  constructor(
    private readonly sessions: SessionsService,
    private readonly push: PushService,
  ) {}

  @Get('me')
  @RequireScopes('me:read')
  @ApiOperation({
    summary: 'Who am I',
    description:
      "Scope `me:read`. The key's user, the key making the request, the user's open sessions (browsers and phones) with the phones each one registered for push, and every push device. Never returns tokens, push tokens or key hashes.",
  })
  @ApiResponse({ status: 200, type: V1Me })
  async me(@Req() req: AuthedRequest): Promise<V1Me> {
    const { user, apiKey } = req;
    const [sessions, devices] = await Promise.all([
      this.sessions.active(user),
      this.push.devices(user.id),
    ]);
    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        locale: user.locale,
        role: user.role,
        createdAt: user.createdAt,
      },
      auth: {
        type: 'api_key',
        key: {
          id: apiKey.id,
          name: apiKey.name,
          prefix: apiKey.prefix,
          scopes: apiKey.scopes,
          createdAt: apiKey.createdAt,
          lastUsedAt: apiKey.lastUsedAt,
          expiresAt: apiKey.expiresAt,
        },
      },
      sessions: sessions.map((row) => {
        // An API key isn't a session: `current` means nothing here.
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { current, ...session } = toSessionInfo(row, undefined);
        return session;
      }),
      devices,
    };
  }

  @Post('push/test')
  @HttpCode(HttpStatus.OK)
  @RequireScopes('push:test')
  @Throttle(apiKeyLimit(PUSH_TEST_LIMIT))
  @ApiOperation({
    summary: 'Send a test push to every device',
    description:
      "Scope `push:test`. Sends a test notification right now to every phone of the key's user (quiet hours and notification settings don't apply). Returns one result per device with Expo's ticket or error; an empty list when the user has no devices. Devices Expo reports as DeviceNotRegistered are removed. Limit: 10 per minute per key.",
  })
  @ApiBody({ type: V1TestPushBody, required: false })
  @ApiResponse({ status: 200, type: [V1TestPushResult] })
  @ApiResponse({
    status: 400,
    description: 'Invalid body (e.g. title over 100 characters)',
    type: V1Error,
  })
  async testPushAll(
    @Req() req: AuthedRequest,
    @Body(bodyPipe) body: V1TestPushBody = {},
  ): Promise<V1TestPushResult[]> {
    try {
      return await this.push.sendTest(req.user.id, {
        title: body?.title,
        body: body?.body,
      });
    } catch (error) {
      throw restError(error);
    }
  }

  @Post('push/test/:deviceId')
  @HttpCode(HttpStatus.OK)
  @RequireScopes('push:test')
  @Throttle(apiKeyLimit(PUSH_TEST_LIMIT))
  @ApiOperation({
    summary: 'Send a test push to one device',
    description:
      "Scope `push:test`. The same as POST /v1/push/test for one of the user's devices (ids from GET /v1/me). Limit: 10 per minute per key.",
  })
  @ApiParam({ name: 'deviceId', description: 'A push device id from /v1/me' })
  @ApiBody({ type: V1TestPushBody, required: false })
  @ApiResponse({ status: 200, type: [V1TestPushResult] })
  @ApiResponse({ status: 400, description: 'Invalid body', type: V1Error })
  @ApiResponse({
    status: 404,
    description: "No such device among the key's user's devices",
    type: V1Error,
  })
  async testPushOne(
    @Req() req: AuthedRequest,
    @Param('deviceId') deviceId: string,
    @Body(bodyPipe) body: V1TestPushBody = {},
  ): Promise<V1TestPushResult[]> {
    try {
      return await this.push.sendTest(req.user.id, {
        deviceId,
        title: body?.title,
        body: body?.body,
      });
    } catch (error) {
      throw restError(error);
    }
  }
}
