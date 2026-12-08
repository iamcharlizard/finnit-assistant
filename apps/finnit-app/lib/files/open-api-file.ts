import { Directory, File, Paths } from 'expo-file-system';

import { API_ORIGIN } from '@/lib/api/config';
import { graphqlClient } from '@/lib/graphql/client';
import { readItem } from '@/lib/session/storage';

function download(path: string, target: File | Directory): Promise<File> {
  const token = readItem('accessToken');
  return File.downloadFileAsync(`${API_ORIGIN}${path}`, target, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    idempotent: true,
  });
}

/** Downloads once; a failure renews the session (any authenticated query refreshes it) and retries. */
async function downloadRenewing(path: string, target: File | Directory): Promise<File> {
  try {
    return await download(path, target);
  } catch {
    await graphqlClient.query('query Me { me { id } }', {}, { requestPolicy: 'network-only' }).toPromise();
    return download(path, target);
  }
}

function cacheDir(...folders: string[]): Directory {
  const dir = new Directory(Paths.cache, ...folders);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/**
 * Downloads a file from one of the API's authenticated REST endpoints
 * (e.g. `/statements/<id>/file`) into the cache and opens the system's
 * preview (Quick Look on iOS), which also offers sharing and saving. A
 * failure renews the session once (through the GraphQL client) and retries.
 */
export async function openApiFile(path: string, folder: string, fileName: string): Promise<void> {
  const target = new File(cacheDir(folder), fileName);
  const file = target.exists ? target : await downloadRenewing(path, target);
  await file.preview();
}

/**
 * The cached copy of an API file kept under `folder/key`, downloaded the
 * first time with the name (and so the extension) the server sends, which
 * the system preview needs to recognise the file (a screenshot may be a
 * PNG, JPEG or HEIC).
 */
export async function cachedApiFile(path: string, folder: string, key: string): Promise<File> {
  const dir = cacheDir(folder, key);
  const cached = dir.list().find((entry): entry is File => entry instanceof File);
  return cached ?? downloadRenewing(path, dir);
}
