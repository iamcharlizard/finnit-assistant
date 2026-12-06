/**
 * Ajustes → Desarrolladores: the API keys, the open sessions and the push
 * devices. GraphQL documents, their types and the create-key form.
 */

/** What a key may do (the API's `api-keys/scopes.ts`). */
export const API_KEY_SCOPES = ['me:read', 'push:test'] as const;
export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

/** The API refuses more active keys than this. */
export const MAX_API_KEYS = 10;
export const API_KEY_NAME_MAX_LENGTH = 60;

/** How long a new key lasts, in days; null = until revoked. */
export const API_KEY_EXPIRY_DAYS = [30, 90, 365, null] as const;
export type ApiKeyExpiry = (typeof API_KEY_EXPIRY_DAYS)[number];

export type SessionClient = 'web' | 'ios' | 'android';

export interface ApiKeyInfo {
  id: string;
  name: string;
  /** The key's first characters ("fk_live_AbC1"), the only part shown again. */
  prefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
}

export interface PushDeviceInfo {
  id: string;
  platform: string;
  deviceName: string | null;
  model: string | null;
  osVersion: string | null;
  appVersion: string | null;
  sessionId: string | null;
  createdAt: string;
  lastSeenAt: string | null;
}

export interface SessionInfo {
  id: string;
  client: SessionClient | string;
  deviceName: string | null;
  userAgent: string | null;
  appVersion: string | null;
  ip: string | null;
  createdAt: string;
  lastSeenAt: string | null;
  expiresAt: string | null;
  /** The session of this request (this browser). */
  current: boolean;
  devices: PushDeviceInfo[];
}

export interface TestPushResult {
  deviceId: string;
  status: 'ok' | 'error' | string;
  error: string | null;
  ticketId: string | null;
}

const KEY_FIELDS = 'id name prefix scopes createdAt lastUsedAt expiresAt';
const DEVICE_FIELDS =
  'id platform deviceName model osVersion appVersion sessionId createdAt lastSeenAt';
const SESSION_FIELDS = `id client deviceName userAgent appVersion ip createdAt lastSeenAt expiresAt current devices { ${DEVICE_FIELDS} }`;

export const DEVELOPERS_QUERY = `query Developers {
  apiKeys { ${KEY_FIELDS} }
  mySessions { ${SESSION_FIELDS} }
  myPushDevices { ${DEVICE_FIELDS} }
}`;

export interface DevelopersResult {
  apiKeys: ApiKeyInfo[];
  mySessions: SessionInfo[];
  myPushDevices: PushDeviceInfo[];
}

export interface DevelopersData {
  keys: ApiKeyInfo[];
  sessions: SessionInfo[];
  /** Every push device, also those registered before sessions existed (no session). */
  devices: PushDeviceInfo[];
}

export function developersData(result: DevelopersResult): DevelopersData {
  return {
    keys: result.apiKeys,
    sessions: result.mySessions,
    devices: result.myPushDevices,
  };
}

export const CREATE_API_KEY_MUTATION = `mutation CreateApiKey($input: CreateApiKeyInput!) {
  createApiKey(input: $input) { key { ${KEY_FIELDS} } secret }
}`;

export interface CreatedApiKey {
  key: ApiKeyInfo;
  /** The whole key: the API returns it this once and keeps only its hash. */
  secret: string;
}

export const REVOKE_API_KEY_MUTATION = `mutation RevokeApiKey($id: ID!) { revokeApiKey(id: $id) }`;

export const REVOKE_SESSION_MUTATION = `mutation RevokeSession($id: ID!) { revokeSession(id: $id) }`;

export const SEND_TEST_PUSH_MUTATION = `mutation SendTestPush($deviceId: ID, $title: String, $body: String) {
  sendTestPush(deviceId: $deviceId, title: $title, body: $body) { deviceId status error ticketId }
}`;

// The create-key form

export interface ApiKeyForm {
  name: string;
  scopes: ApiKeyScope[];
  expiresInDays: ApiKeyExpiry;
}

export function emptyApiKeyForm(): ApiKeyForm {
  return { name: '', scopes: [...API_KEY_SCOPES], expiresInDays: 90 };
}

export type ApiKeyFormErrors = Partial<
  Record<'name', 'nameRequired' | 'nameTooLong'> & Record<'scopes', 'scopesRequired'>
>;

export function validateApiKeyForm(form: ApiKeyForm): ApiKeyFormErrors {
  const errors: ApiKeyFormErrors = {};
  const name = form.name.trim();
  if (!name) errors.name = 'nameRequired';
  else if (name.length > API_KEY_NAME_MAX_LENGTH) errors.name = 'nameTooLong';
  if (form.scopes.length === 0) errors.scopes = 'scopesRequired';
  return errors;
}

export function createApiKeyInput(form: ApiKeyForm) {
  return {
    name: form.name.trim(),
    // In the catalog's order, whatever order they were checked in.
    scopes: API_KEY_SCOPES.filter((scope) => form.scopes.includes(scope)),
    expiresInDays: form.expiresInDays,
  };
}

/** The select's value for an expiry ("never" for none). */
export function expiryValue(expiry: ApiKeyExpiry): string {
  return expiry === null ? 'never' : String(expiry);
}

export function parseExpiry(value: string): ApiKeyExpiry {
  const days = Number(value);
  return API_KEY_EXPIRY_DAYS.find((option) => option === days) ?? null;
}
