import { createSign, generateKeyPairSync } from 'node:crypto';
import {
  AppleIdTokenVerifier,
  InvalidAppleTokenError,
} from './apple-id-token.verifier';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const jwk = {
  ...publicKey.export({ format: 'jwk' }),
  kid: 'key-1',
  alg: 'RS256',
};

const NOW = Date.UTC(2026, 11, 3, 12);
const seconds = Math.floor(NOW / 1000);

function b64(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function token(
  claims: Record<string, unknown> = {},
  header: Record<string, unknown> = { alg: 'RS256', kid: 'key-1' },
): string {
  const body = `${b64(header)}.${b64({
    iss: 'https://appleid.apple.com',
    aud: 'com.karlhub.finnitapp',
    exp: seconds + 600,
    iat: seconds,
    sub: 'apple-sub',
    email: 'Ana@Example.com',
    email_verified: 'true',
    is_private_email: 'false',
    nonce: 'n-1',
    ...claims,
  })}`;
  const signature = createSign('RSA-SHA256').update(body).sign(privateKey);
  return `${body}.${signature.toString('base64url')}`;
}

function verifier() {
  const fetchFn = jest.fn().mockResolvedValue({
    ok: true,
    json: () => Promise.resolve({ keys: [jwk] }),
  });
  return { verifier: new AppleIdTokenVerifier(fetchFn as never), fetchFn };
}

describe('AppleIdTokenVerifier', () => {
  const env = process.env.APPLE_CLIENT_IDS;
  beforeEach(() => delete process.env.APPLE_CLIENT_IDS);
  afterAll(() => {
    if (env === undefined) delete process.env.APPLE_CLIENT_IDS;
    else process.env.APPLE_CLIENT_IDS = env;
  });

  it('accepts a valid token and reads its claims', async () => {
    const { verifier: v } = verifier();
    await expect(v.verify(token(), NOW)).resolves.toEqual({
      subject: 'apple-sub',
      email: 'ana@example.com',
      emailVerified: true,
      isPrivateEmail: false,
      nonce: 'n-1',
    });
  });

  it('caches the keys between tokens', async () => {
    const { verifier: v, fetchFn } = verifier();
    await v.verify(token(), NOW);
    await v.verify(token(), NOW);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['another app', { aud: 'com.other.app' }],
    ['another issuer', { iss: 'https://evil.example' }],
    ['an expired token', { exp: seconds - 3600 }],
    ['no account', { sub: undefined }],
  ])('rejects %s', async (_label, claims) => {
    const { verifier: v } = verifier();
    await expect(v.verify(token(claims), NOW)).rejects.toBeInstanceOf(
      InvalidAppleTokenError,
    );
  });

  it('rejects a tampered payload', async () => {
    const { verifier: v } = verifier();
    const [header, , signature] = token().split('.');
    const forged = `${header}.${b64({ sub: 'someone-else' })}.${signature}`;
    await expect(v.verify(forged, NOW)).rejects.toThrow('Bad signature');
  });

  it('rejects an unknown key and another algorithm', async () => {
    const { verifier: v } = verifier();
    await expect(
      v.verify(token({}, { alg: 'RS256', kid: 'nope' }), NOW),
    ).rejects.toThrow('Unknown signing key');
    await expect(
      v.verify(token({}, { alg: 'HS256', kid: 'key-1' }), NOW),
    ).rejects.toThrow('Unexpected token algorithm');
  });

  it('takes the audiences from APPLE_CLIENT_IDS', async () => {
    process.env.APPLE_CLIENT_IDS = 'com.other.app, com.karlhub.finnitapp';
    const { verifier: v } = verifier();
    await expect(
      v.verify(token({ aud: 'com.other.app' }), NOW),
    ).resolves.toMatchObject({ subject: 'apple-sub' });
  });
});
