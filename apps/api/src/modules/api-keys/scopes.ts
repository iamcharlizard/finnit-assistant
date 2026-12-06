/**
 * What an API key may do. Each `/v1` route requires one with
 * @RequireScopes(...); add new scopes at the end of this list.
 */
export const API_KEY_SCOPES = ['me:read', 'push:test'] as const;

export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

export function isApiKeyScope(value: string): value is ApiKeyScope {
  return (API_KEY_SCOPES as readonly string[]).includes(value);
}

/** What each scope allows (shown in the API docs). */
export const API_KEY_SCOPE_DESCRIPTIONS: Record<ApiKeyScope, string> = {
  'me:read': 'GET /v1/me: the user, the key in use, sessions and push devices',
  'push:test': 'POST /v1/push/test[/:deviceId]: send a test push',
};
