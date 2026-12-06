import {
  CREATE_API_KEY_MUTATION,
  DEVELOPERS_QUERY,
  REVOKE_API_KEY_MUTATION,
  REVOKE_SESSION_MUTATION,
  SEND_TEST_PUSH_MUTATION,
  createApiKeyInput,
  developersData,
  type ApiKeyForm,
  type CreatedApiKey,
  type DevelopersData,
  type DevelopersResult,
  type TestPushResult,
} from '@finnit/core/developers/request';

import { gql } from '@/lib/graphql/client';

/** Ajustes → Desarrolladores, from the browser (through /api/graphql). */

export async function loadDevelopersData(): Promise<DevelopersData> {
  return developersData(await gql<DevelopersResult>(DEVELOPERS_QUERY));
}

/** The secret comes back only here, once. */
export async function createApiKey(form: ApiKeyForm): Promise<CreatedApiKey> {
  const data = await gql<{ createApiKey: CreatedApiKey }>(CREATE_API_KEY_MUTATION, {
    input: createApiKeyInput(form),
  });
  return data.createApiKey;
}

export async function revokeApiKey(id: string): Promise<void> {
  await gql(REVOKE_API_KEY_MUTATION, { id });
}

/** Ends another session (and drops its push devices). */
export async function revokeSession(id: string): Promise<void> {
  await gql(REVOKE_SESSION_MUTATION, { id });
}

/** `deviceId` null: every device of the user. */
export async function sendTestPush(
  deviceId: string | null,
  message: { title: string; body: string },
): Promise<TestPushResult[]> {
  const data = await gql<{ sendTestPush: TestPushResult[] }>(SEND_TEST_PUSH_MUTATION, {
    deviceId,
    ...message,
  });
  return data.sendTestPush;
}
