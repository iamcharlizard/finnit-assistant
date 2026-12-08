import { File } from 'expo-file-system';

import { API_ORIGIN } from '@/lib/api/config';
import { graphqlClient } from '@/lib/graphql/client';
import { readItem } from '@/lib/session/storage';

/** A picked file: a local URI (camera, photo library, document picker). */
export interface LocalFile {
  uri: string;
  name: string;
  mimeType: string;
}

export class UploadError extends Error {
  constructor(
    /** HTTP status, or 0 without a response. */
    readonly status: number,
    /** Without a response: what the request said (e.g. "Network request failed"). */
    readonly detail: string | null = null,
  ) {
    super(`Upload failed (${status}${detail ? `: ${detail}` : ''})`);
    this.name = 'UploadError';
  }
}

/**
 * The file as a multipart part. Expo's runtime installs `expo/fetch` as the
 * global `fetch` (SDK 58), which can't read React Native's `{ uri, name,
 * type }` parts ("Unsupported FormDataPart implementation"); it takes any
 * object with `bytes()`, and the part's filename and content type come from
 * its `name` and `type`.
 */
export function filePart(file: LocalFile) {
  const source = new File(file.uri);
  return { name: file.name, type: file.mimeType, bytes: () => source.bytes() };
}

async function post(path: string, file: LocalFile, fields: Record<string, string>, headers: Record<string, string>): Promise<Response> {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.append(key, value);
  body.append('file', filePart(file) as unknown as Blob);
  const token = readItem('accessToken');
  return fetch(`${API_ORIGIN}${path}`, {
    method: 'POST',
    headers: { ...headers, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body,
  });
}

/**
 * Uploads a file to one of the API's REST endpoints (multipart `file`,
 * Bearer token): receipts, screenshots, statements, a movement's
 * attachments. A 401 renews the session once (through the GraphQL client)
 * and retries. Returns the JSON body.
 */
export async function uploadFile<T>(
  path: '/receipts' | '/screenshots' | '/statements' | `/transactions/${string}/attachments`,
  file: LocalFile,
  /** Other multipart fields (e.g. a statement's accountId). */
  fields: Record<string, string> = {},
  /** Extra headers: `Idempotency-Key` and `X-Finnit-Queued` for queued uploads. */
  headers: Record<string, string> = {},
): Promise<T> {
  let response: Response;
  try {
    response = await post(path, file, fields, headers);
    if (response.status === 401) {
      // Any authenticated query makes the auth exchange refresh the tokens.
      await graphqlClient.query('query Me { me { id } }', {}, { requestPolicy: 'network-only' }).toPromise();
      response = await post(path, file, fields, headers);
    }
  } catch (error) {
    throw new UploadError(0, error instanceof Error ? error.message : null);
  }
  if (!response.ok) throw new UploadError(response.status);
  return (await response.json()) as T;
}
