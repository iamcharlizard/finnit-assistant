import { createPublicKey, createVerify } from 'node:crypto';
import { Injectable } from '@nestjs/common';

export interface AppleIdentity {
  /** Apple's stable account id for this developer team. */
  subject: string;
  /** May be a private relay address (…@privaterelay.appleid.com). */
  email?: string;
  emailVerified: boolean;
  isPrivateEmail: boolean;
  nonce?: string;
}

/** Thrown when the token is invalid, expired or for another app. */
export class InvalidAppleTokenError extends Error {}

const ISSUER = 'https://appleid.apple.com';
const KEYS_URL = 'https://appleid.apple.com/auth/keys';
const KEYS_TTL_MS = 60 * 60 * 1000;
/** Clock skew tolerated on `exp` / `iat`. */
const SKEW_S = 60;

interface AppleJwk {
  kty: string;
  kid: string;
  n: string;
  e: string;
  alg?: string;
  use?: string;
}

interface Header {
  alg?: string;
  kid?: string;
}

interface Claims {
  iss?: string;
  aud?: string;
  exp?: number;
  iat?: number;
  sub?: string;
  email?: string;
  email_verified?: boolean | string;
  is_private_email?: boolean | string;
  nonce?: string;
}

/**
 * Verifies Sign in with Apple identity tokens (RS256 signature against
 * Apple's published keys, issuer, audience and expiry).
 * APPLE_CLIENT_IDS lists the accepted audiences: the iOS app's bundle id
 * (default com.karlhub.finnitapp), comma-separated.
 */
@Injectable()
export class AppleIdTokenVerifier {
  private keys: AppleJwk[] = [];
  private keysFetchedAt = 0;

  constructor(private readonly fetchFn: typeof fetch = fetch) {}

  get audiences(): string[] {
    return (process.env.APPLE_CLIENT_IDS ?? 'com.karlhub.finnitapp')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
  }

  async verify(token: string, now = Date.now()): Promise<AppleIdentity> {
    const parts = token.split('.');
    if (parts.length !== 3) throw new InvalidAppleTokenError('Malformed token');
    const [headerPart, claimsPart, signaturePart] = parts;
    const header = decode<Header>(headerPart);
    const claims = decode<Claims>(claimsPart);
    if (header.alg !== 'RS256' || !header.kid) {
      throw new InvalidAppleTokenError('Unexpected token algorithm');
    }

    const jwk = await this.key(header.kid, now);
    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${headerPart}.${claimsPart}`);
    const valid = verifier.verify(
      createPublicKey({ key: { ...jwk }, format: 'jwk' }),
      Buffer.from(signaturePart, 'base64url'),
    );
    if (!valid) throw new InvalidAppleTokenError('Bad signature');

    const seconds = Math.floor(now / 1000);
    if (claims.iss !== ISSUER) throw new InvalidAppleTokenError('Wrong issuer');
    if (!claims.aud || !this.audiences.includes(claims.aud)) {
      throw new InvalidAppleTokenError('Wrong audience');
    }
    if (!claims.exp || claims.exp + SKEW_S < seconds) {
      throw new InvalidAppleTokenError('Expired token');
    }
    if (claims.iat && claims.iat - SKEW_S > seconds) {
      throw new InvalidAppleTokenError('Token issued in the future');
    }
    if (!claims.sub)
      throw new InvalidAppleTokenError('The token has no account');

    return {
      subject: claims.sub,
      email: claims.email?.toLowerCase(),
      emailVerified: isTrue(claims.email_verified),
      isPrivateEmail: isTrue(claims.is_private_email),
      nonce: claims.nonce,
    };
  }

  /** Apple rotates its keys: an unknown kid refreshes the cached set once. */
  private async key(kid: string, now: number): Promise<AppleJwk> {
    const stale = now - this.keysFetchedAt > KEYS_TTL_MS;
    let jwk = stale ? undefined : this.keys.find((k) => k.kid === kid);
    if (!jwk) {
      await this.fetchKeys(now);
      jwk = this.keys.find((k) => k.kid === kid);
    }
    if (!jwk) throw new InvalidAppleTokenError('Unknown signing key');
    return jwk;
  }

  private async fetchKeys(now: number): Promise<void> {
    let body: { keys?: AppleJwk[] };
    try {
      const response = await this.fetchFn(KEYS_URL, {
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      body = (await response.json()) as { keys?: AppleJwk[] };
    } catch (error) {
      throw new Error(
        `Could not load Apple's signing keys: ${(error as Error).message}`,
        { cause: error },
      );
    }
    this.keys = body.keys ?? [];
    this.keysFetchedAt = now;
  }
}

function decode<T>(part: string): T {
  try {
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as T;
  } catch {
    throw new InvalidAppleTokenError('Malformed token');
  }
}

/** Apple sends these claims as booleans or as "true"/"false" strings. */
function isTrue(value: boolean | string | undefined): boolean {
  return value === true || value === 'true';
}
