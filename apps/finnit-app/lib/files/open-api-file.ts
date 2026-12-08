import { Directory, File, Paths } from 'expo-file-system';

import { API_ORIGIN } from '@/lib/api/config';
import { graphqlClient } from '@/lib/graphql/client';
import { readItem } from '@/lib/session/storage';

function download(path: string, target: File): Promise<File> {
  const token = readItem('accessToken');
  return File.downloadFileAsync(`${API_ORIGIN}${path}`, target, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    idempotent: true,
  });
}

/**
 * Downloads a file from one of the API's authenticated REST endpoints
 * (e.g. `/statements/<id>/file`) into the cache and opens the system's
 * preview (Quick Look on iOS), which also offers sharing and saving. A
 * failure renews the session once (through the GraphQL client) and retries.
 */
export async function openApiFile(path: string, folder: string, fileName: string): Promise<void> {
  const dir = new Directory(Paths.cache, folder);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const target = new File(dir, fileName);
  let file: File;
  if (target.exists) file = target;
  else {
    try {
      file = await download(path, target);
    } catch {
      // Maybe an expired token: any authenticated query refreshes it.
      await graphqlClient.query('query Me { me { id } }', {}, { requestPolicy: 'network-only' }).toPromise();
      file = await download(path, target);
    }
  }
  await file.preview();
}
