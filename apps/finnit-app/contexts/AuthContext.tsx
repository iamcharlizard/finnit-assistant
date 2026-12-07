import * as React from 'react';
import { AppState } from 'react-native';
import {
  Provider as UrqlProvider,
  type Client,
  type CombinedError,
} from 'urql';

import { isLocale } from '@finnit/core/i18n/locales';

import {
  graphqlClient,
  onSessionEnded,
  resetGraphqlClient,
} from '@/lib/graphql/client';
import { useLocale } from '@/lib/i18n/i18n-provider';
import { clearWidget } from '@/lib/widget/sync';
import { clearAdvisorBlocks } from '@/lib/advisor/block-store';
import { offlineSync, type GraphqlRunner } from '@/lib/offline/sync-service';
import { localResetPending, resetLocalDataIfAsked } from '@/lib/offline/reset-local-data';
import { rawRunner } from '@/lib/graphql/raw-runner';
import { requestGoogleIdToken, signOutFromGoogle } from '@/lib/google-signin';
import { requestAppleIdentity } from '@/lib/apple-signin';
import { unregisterPushDevice } from '@/lib/push/push';
import { signOutOnServer } from '@/lib/session/sign-out';
import {
  clearSession,
  readItem,
  saveTokens,
  writeItem,
  type AuthProviderKind,
} from '@/lib/session/storage';

// "Mantener sesión iniciada" was off last time: this start ends that
// session. Only when the user opens the app: the system waking it in the
// background (offline sync, widget) is not "starting it again".
if (AppState.currentState !== 'background' && readItem('remember') === 'false') void clearSession();

// Installed with "Reset local data": this start drops the offline copies
// and the session (once per install), before anything uses them.
const localReset = resetLocalDataIfAsked();

export type UserRole = 'user' | 'admin';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isMaster: boolean;
  locale: string | null;
  avatar: {
    source: 'uploaded' | 'google';
    url: string;
    version: string | null;
  } | null;
  privacy: { hasPin: boolean; unlocked: boolean };
  /** Sign in with Apple is linked (settings shows link or unlink). */
  hasApple: boolean;
  /** Ways to sign in besides Apple (Apple can be unlinked only with one). */
  hasPassword: boolean;
  hasGoogle: boolean;
}

const ME_QUERY = `query Me {
  me { id name email role isMaster locale hasApple hasPassword hasGoogle avatar { source url version } }
  privacyStatus { hasPin unlocked }
}`;

const AUTH_FIELDS = 'accessToken refreshToken accountDeletionCancelled';

const SIGN_IN_MUTATION = `mutation SignIn($input: SignInInput!) { signIn(input: $input) { ${AUTH_FIELDS} } }`;
const SIGN_IN_WITH_GOOGLE_MUTATION = `mutation SignInWithGoogle($input: SignInWithGoogleInput!) {
  signInWithGoogle(input: $input) { ${AUTH_FIELDS} }
}`;
const SIGN_IN_WITH_APPLE_MUTATION = `mutation SignInWithApple($input: AppleIdentityTokenInput!) {
  signInWithApple(input: $input) { ${AUTH_FIELDS} }
}`;
const LINK_APPLE_MUTATION = `mutation LinkApple($input: AppleIdentityTokenInput!) {
  linkApple(input: $input) { id hasApple }
}`;
const UNLINK_APPLE_MUTATION = `mutation UnlinkApple { unlinkApple { id hasApple } }`;
const REQUEST_ACCOUNT_DELETION_MUTATION = `mutation RequestAccountDeletion {
  requestAccountDeletion { deleteAfter graceDays }
}`;
const UPDATE_PREFERENCES_MUTATION = `mutation UpdateMyPreferences($input: UpdateMyPreferencesInput!) {
  updateMyPreferences(input: $input) { id locale }
}`;

/** Why sign-in failed: the login screen shows `login.errors.<code>`. */
export type LoginError =
  | 'missingFields'
  | 'unavailable'
  | 'failed'
  | 'invalidCredentials'
  | 'tooManyAttempts'
  | 'google_no_access'
  | 'google_failed'
  | 'google_unavailable'
  | 'apple_no_access'
  | 'apple_not_linked'
  | 'apple_failed'
  | 'apple_unavailable';

/**
 * `cancelled`: the user closed Google's or Apple's sheet, show nothing.
 * `deletionCancelled`: this sign-in cancelled a requested account deletion.
 */
export type LoginOutcome = {
  error?: LoginError;
  cancelled?: boolean;
  deletionCancelled?: boolean;
};

/** Linking Apple from settings: `error` is a `settings.apple.errors.*` key. */
export type AppleLinkOutcome = {
  error?: 'failed' | 'unavailable' | 'linkedElsewhere' | 'onlyWay';
  cancelled?: boolean;
};

interface SessionTokens {
  accessToken: string;
  refreshToken: string;
  accountDeletionCancelled?: boolean | null;
}

type Status = 'loading' | 'signedOut' | 'signedIn';

/** Waits between tries to reach the API at start (the last one repeats). */
const RETRY_DELAYS_MS = [2000, 4000, 8000, 15000, 30000];

interface AuthContextValue {
  status: Status;
  user: AuthUser | null;
  /** Kept for the screens not migrated yet. */
  isLoading: boolean;
  /** While loading: the API could not be reached yet (it keeps trying). */
  unreachable: boolean;
  /** Try to reach the API again now. */
  retryConnection: () => void;
  /** `remember` off: the session ends when the app starts again. */
  login: (
    email: string,
    password: string,
    remember?: boolean,
  ) => Promise<LoginOutcome>;
  signInWithGoogle: (remember?: boolean) => Promise<LoginOutcome>;
  signInWithApple: (remember?: boolean) => Promise<LoginOutcome>;
  /** Links the user's Apple account (works with a hidden email). */
  linkApple: () => Promise<AppleLinkOutcome>;
  unlinkApple: () => Promise<AppleLinkOutcome>;
  /**
   * Deletes the account: the API ends every session and erases it after the
   * grace days; this device signs out. Returns the erase date, or null.
   */
  requestAccountDeletion: () => Promise<{ deleteAfter: string; graceDays: number } | null>;
  logout: () => Promise<void>;
  /** Reload the user (after changing the name, photo, language or privacy PIN). */
  refreshUser: () => Promise<void>;
  /** Save the language preference in the account (and switch to it now). */
  saveLocale: (locale: 'es' | 'en') => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

/** Message the API uses when GOOGLE_CLIENT_IDS is not set on the server. */
const API_GOOGLE_DISABLED = 'Google sign-in is not available';
/** Start of the API's message for an Apple account nobody linked (hidden email). */
const API_APPLE_NOT_LINKED = 'Este Apple ID no está vinculado';

function errorCode(error: CombinedError | undefined): string | undefined {
  return error?.graphQLErrors[0]?.extensions?.code as string | undefined;
}

function googleError(error: CombinedError): LoginError {
  if (error.networkError) return 'unavailable';
  const gqlError = error.graphQLErrors[0];
  if (gqlError?.extensions?.code === 'FORBIDDEN') {
    return gqlError.message === API_GOOGLE_DISABLED
      ? 'google_unavailable'
      : 'google_no_access';
  }
  return 'google_failed';
}

function appleError(error: CombinedError): LoginError {
  if (error.networkError) return 'unavailable';
  const gqlError = error.graphQLErrors[0];
  if (gqlError?.extensions?.code === 'FORBIDDEN') {
    return gqlError.message.startsWith(API_APPLE_NOT_LINKED)
      ? 'apple_not_linked'
      : 'apple_no_access';
  }
  return 'apple_failed';
}

/**
 * The session: tokens in secure storage, the signed-in user from `me`,
 * and the GraphQL client (a fresh one per session, so no data from the
 * previous user stays in the cache). Access is invitation-only: there is
 * no sign-up.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { setLocale } = useLocale();
  const [client, setClient] = React.useState<Client>(graphqlClient);
  const [status, setStatus] = React.useState<Status>(() =>
    readItem('accessToken') && readItem('remember') !== 'false' && !localResetPending()
      ? 'loading'
      : 'signedOut',
  );
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const clientRef = React.useRef(client);
  clientRef.current = client;

  const ending = React.useRef(false);
  /**
   * `pushOnServer: false`: the API already dropped this user's push devices
   * and sessions (account deletion), so only this phone forgets its token.
   */
  const endSession = React.useCallback(async ({ pushOnServer = true } = {}) => {
    // Unregistering can end the session itself (a refresh that fails): one at a time.
    if (ending.current) return;
    ending.current = true;
    try {
      const provider = readItem('provider');
      // While the tokens still exist: the API stops sending this user's pushes
      // here and ends this session. Neither blocks signing out (time limit,
      // errors ignored).
      const run = rawRunner(() => clientRef.current);
      await unregisterPushDevice(run, { server: pushOnServer });
      if (pushOnServer) await signOutOnServer(run);
      // The offline copy and its pending changes stay on the device (in its
      // encrypted file): the same user gets them back when signing in again.
      await offlineSync.stop();
      await writeItem('cachedMe', null);
      await clearSession();
      // The home screen widget must not keep showing this user's payments.
      clearWidget();
      // Nor the advisor's blocks opened full screen.
      clearAdvisorBlocks();
      setUser(null);
      setStatus('signedOut');
      setClient(resetGraphqlClient());
      if (provider === 'google') await signOutFromGoogle();
    } finally {
      ending.current = false;
    }
  }, []);

  const loadUser = React.useCallback(async (): Promise<boolean> => {
    const result = await clientRef.current
      .query<{
        me: Omit<AuthUser, 'privacy'>;
        privacyStatus: AuthUser['privacy'];
      }>(ME_QUERY, {}, { requestPolicy: 'network-only' })
      .toPromise();
    const me = result.data?.me;
    if (!me) {
      // Offline: the user from the last time, so the app opens with its
      // offline copy; rejected: sign out.
      if (result.error?.networkError) {
        const cached = readItem('cachedMe');
        if (cached) {
          setUser(JSON.parse(cached) as AuthUser);
          setStatus('signedIn');
          return true;
        }
        return false;
      }
      await endSession();
      return false;
    }
    const loaded = { ...me, privacy: result.data!.privacyStatus };
    setUser(loaded);
    void writeItem('cachedMe', JSON.stringify(loaded));
    setStatus('signedIn');
    if (isLocale(me.locale)) setLocale(me.locale);
    return true;
  }, [endSession, setLocale]);

  // At start, with a saved session: load the user. Offline or with the API
  // down, keep the session and try again (with growing waits, and whenever
  // the app comes back to the foreground) instead of staying on a blank screen.
  const [unreachable, setUnreachable] = React.useState(false);
  const [retryKey, setRetryKey] = React.useState(0);
  const loading = status === 'loading';
  React.useEffect(() => {
    if (!loading) return;
    let cancelled = false;
    let inFlight = false;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = async () => {
      if (inFlight) return;
      inFlight = true;
      clearTimeout(timer);
      const ok = await loadUser();
      inFlight = false;
      if (cancelled || ok) return;
      setUnreachable(true);
      const delay =
        RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)];
      attempt += 1;
      timer = setTimeout(() => void run(), delay);
    };
    void run();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void run();
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      subscription.remove();
    };
  }, [loading, loadUser, retryKey]);

  React.useEffect(() => onSessionEnded(() => void endSession()), [endSession]);

  // The signed-in user's offline copy: opened and kept in sync while signed in.
  const userId = user?.id ?? null;
  React.useEffect(() => {
    if (status !== 'signedIn' || !userId) return;
    const run: GraphqlRunner = rawRunner(() => clientRef.current);
    void offlineSync.start(userId, run).catch((error: unknown) => {
      if (__DEV__) console.warn('[offline] could not open the offline copy', error);
    });
  }, [status, userId, client]);

  const startSession = React.useCallback(
    async (
      tokens: SessionTokens,
      provider: AuthProviderKind,
      remember: boolean,
    ): Promise<LoginOutcome> => {
      // A reset still running would delete the tokens about to be saved.
      await localReset;
      await saveTokens(
        { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken },
        provider,
      );
      await writeItem('remember', remember ? null : 'false');
      const fresh = resetGraphqlClient();
      clientRef.current = fresh;
      setClient(fresh);
      await loadUser();
      return tokens.accountDeletionCancelled ? { deletionCancelled: true } : {};
    },
    [loadUser],
  );

  const value = React.useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      isLoading: status === 'loading',
      unreachable: status === 'loading' && unreachable,
      retryConnection: () => setRetryKey((key) => key + 1),
      async login(email, password, remember = true) {
        if (!email.trim() || !password) return { error: 'missingFields' };
        const result = await clientRef.current
          .mutation<{ signIn: SessionTokens }>(
            SIGN_IN_MUTATION,
            {
              input: { email: email.trim(), password },
            },
          )
          .toPromise();
        if (result.data?.signIn) {
          return startSession(result.data.signIn, 'password', remember);
        }
        if (errorCode(result.error) === 'TOO_MANY_REQUESTS')
          return { error: 'tooManyAttempts' };
        if (result.error?.networkError) return { error: 'unavailable' };
        // Same message for unknown email and wrong password (no account probing).
        return {
          error: result.error?.graphQLErrors.length
            ? 'invalidCredentials'
            : 'failed',
        };
      },
      async signInWithGoogle(remember = true) {
        const google = await requestGoogleIdToken();
        if (google.type === 'cancelled') return { cancelled: true };
        if (google.type === 'unavailable')
          return { error: 'google_unavailable' };
        if (google.type === 'error') return { error: 'google_failed' };
        const result = await clientRef.current
          .mutation<{
            signInWithGoogle: SessionTokens;
          }>(SIGN_IN_WITH_GOOGLE_MUTATION, { input: { idToken: google.idToken } })
          .toPromise();
        if (!result.data?.signInWithGoogle) {
          // Forget the Google account so the picker shows again next time.
          await signOutFromGoogle();
          return {
            error: result.error ? googleError(result.error) : 'google_failed',
          };
        }
        return startSession(result.data.signInWithGoogle, 'google', remember);
      },
      async signInWithApple(remember = true) {
        const apple = await requestAppleIdentity();
        if (apple.type === 'cancelled') return { cancelled: true };
        if (apple.type === 'unavailable') return { error: 'apple_unavailable' };
        if (apple.type === 'error') return { error: 'apple_failed' };
        const result = await clientRef.current
          .mutation<{ signInWithApple: SessionTokens }>(SIGN_IN_WITH_APPLE_MUTATION, {
            input: { identityToken: apple.identityToken, nonce: apple.nonce },
          })
          .toPromise();
        if (!result.data?.signInWithApple) {
          return { error: result.error ? appleError(result.error) : 'apple_failed' };
        }
        return startSession(result.data.signInWithApple, 'apple', remember);
      },
      async linkApple() {
        const apple = await requestAppleIdentity();
        if (apple.type === 'cancelled') return { cancelled: true };
        if (apple.type === 'unavailable') return { error: 'unavailable' };
        if (apple.type === 'error') return { error: 'failed' };
        const result = await clientRef.current
          .mutation(LINK_APPLE_MUTATION, {
            input: { identityToken: apple.identityToken, nonce: apple.nonce },
          })
          .toPromise();
        if (result.error) {
          return {
            error: errorCode(result.error) === 'VALIDATION_ERROR' ? 'linkedElsewhere' : 'failed',
          };
        }
        await loadUser();
        return {};
      },
      async unlinkApple() {
        const result = await clientRef.current.mutation(UNLINK_APPLE_MUTATION, {}).toPromise();
        if (result.error) {
          return { error: errorCode(result.error) === 'VALIDATION_ERROR' ? 'onlyWay' : 'failed' };
        }
        await loadUser();
        return {};
      },
      async requestAccountDeletion() {
        const result = await clientRef.current
          .mutation<{
            requestAccountDeletion: { deleteAfter: string; graceDays: number };
          }>(REQUEST_ACCOUNT_DELETION_MUTATION, {})
          .toPromise();
        const deletion = result.data?.requestAccountDeletion ?? null;
        // The API already ended every session. This device drops its offline
        // copy (signing in again within the grace days downloads it again).
        if (deletion) {
          await offlineSync.forget();
          await endSession({ pushOnServer: false });
        }
        return deletion;
      },
      logout: () => endSession(),
      async refreshUser() {
        await loadUser();
      },
      async saveLocale(locale) {
        setLocale(locale);
        if (status !== 'signedIn') return;
        await clientRef.current
          .mutation(UPDATE_PREFERENCES_MUTATION, { input: { locale } })
          .toPromise();
        setUser((current) => (current ? { ...current, locale } : current));
      },
    }),
    [status, user, unreachable, startSession, endSession, loadUser, setLocale],
  );

  return (
    <AuthContext.Provider value={value}>
      <UrqlProvider value={client}>{children}</UrqlProvider>
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = React.useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within <AuthProvider>');
  return context;
}
