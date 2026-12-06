import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { User as UserRow } from '@finnit/database';
import {
  ApiKeysService,
  type ApiKeyRecord,
} from '../../modules/api-keys/api-keys.service';

/** A REST request authenticated with an API key. */
export interface ApiKeyRequest {
  headers: Record<string, string | string[] | undefined>;
  /** The key's owner (the full row, as the JWT strategy sets it). */
  user?: UserRow;
  /** The key used, without its hash. */
  apiKey?: ApiKeyRecord;
}

export const INVALID_API_KEY = 'invalid_api_key';

function bearer(req: ApiKeyRequest): string | undefined {
  const value = req.headers?.authorization;
  const header = Array.isArray(value) ? value[0] : value;
  const match = header?.match(/^Bearer\s+(\S+)\s*$/i);
  return match?.[1];
}

/**
 * REST guard for the developer API: `Authorization: Bearer fk_…`. Sets
 * `req.user` (the key's owner) and `req.apiKey`; anything else answers
 * 401 `{ error: 'invalid_api_key', message }`. JWTs are not accepted here.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly keys: ApiKeysService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<ApiKeyRequest>();
    const secret = bearer(req);
    if (!secret) {
      throw new UnauthorizedException({
        error: INVALID_API_KEY,
        message: 'Missing API key: send "Authorization: Bearer fk_…"',
      });
    }
    const auth = await this.keys.authenticate(secret);
    if (!auth) {
      throw new UnauthorizedException({
        error: INVALID_API_KEY,
        message: 'The API key is invalid, expired or revoked',
      });
    }
    req.user = auth.user;
    req.apiKey = auth.key;
    return true;
  }
}
