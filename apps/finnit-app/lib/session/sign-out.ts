import type { GraphqlRunner } from '@/lib/offline/sync-service';
import { readItem } from '@/lib/session/storage';

const SIGN_OUT_MUTATION = `mutation SignOut { signOut }`;

const SIGN_OUT_TIMEOUT_MS = 4000;

/**
 * Ends this session on the API (it stops accepting its tokens and drops its
 * push devices). Best effort: offline, without tokens or when the API takes
 * too long, signing out on the phone goes on anyway.
 */
export async function signOutOnServer(run: GraphqlRunner): Promise<void> {
  if (!readItem('accessToken')) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    run(SIGN_OUT_MUTATION, {}).catch(() => undefined),
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, SIGN_OUT_TIMEOUT_MS);
    }),
  ]);
  clearTimeout(timer);
}
