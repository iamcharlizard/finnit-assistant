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
import { offlineSync, type GraphqlRunner } from '@/lib/offline/sync-service';
import { localResetPending, resetLocalDataIfAsked } from '@/lib/offline/reset-local-data';
import { rawRunner } from '@/lib/graphql/raw-runner';
import { requestGoogleIdToken, signOutFromGoogle } from '@/lib/google-signin';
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
}

const ME_QUERY = `query Me {
  me { id name email role isMaster locale avatar { source url version } }
  privacyStatus { hasPin unlocked }
}`;

const AUTH_FIELDS = 'accessToken refreshToken';

const SIGN_IN_MUTATION = `mutation SignIn($input: SignInInput!) { signIn(input: $input) { ${AUTH_FIELDS} } }`;
const SIGN_IN_WITH_GOOGLE_MUTATION = `mutation SignInWithGoogle($input: SignInWithGoogleInput!) {
  signInWithGoogle(input: $input) { ${AUTH_FIELDS} }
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
  | 'google_unavailable';

/** `cancelled`: the user closed Google's picker, show nothing. */
export type LoginOutcome = { error?: LoginError; cancelled?: boolean };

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
  logout: () => Promise<void>;
  /** Reload the user (after changing the name, photo, language or privacy PIN). */
  refreshUser: () => Promise<void>;
  /** Save the language preference in the account (and switch to it now). */
  saveLocale: (locale: 'es' | 'en') => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

/** Message the API uses when GOOGLE_CLIENT_IDS is not set on the server. */
const API_GOOGLE_DISABLED = 'Google sign-in is not available';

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

  const endSession = React.useCallback(async () => {
    const provider = readItem('provider');
    // The offline copy and its pending changes stay on the device (in its
    // encrypted file): the same user gets them back when signing in again.
    await offlineSync.stop();
    await writeItem('cachedMe', null);
    await clearSession();
    // The home screen widget must not keep showing this user's payments.
    clearWidget();
    setUser(null);
    setStatus('signedOut');
    setClient(resetGraphqlClient());
    if (provider === 'google') await signOutFromGoogle();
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
      tokens: { accessToken: string; refreshToken: string },
      provider: AuthProviderKind,
      remember: boolean,
    ) => {
      // A reset still running would delete the tokens about to be saved.
      await localReset;
      await saveTokens(tokens, provider);
      await writeItem('remember', remember ? null : 'false');
      const fresh = resetGraphqlClient();
      clientRef.current = fresh;
      setClient(fresh);
      await loadUser();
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
          .mutation<{ signIn: { accessToken: string; refreshToken: string } }>(
            SIGN_IN_MUTATION,
            {
              input: { email: email.trim(), password },
            },
          )
          .toPromise();
        if (result.data?.signIn) {
          await startSession(result.data.signIn, 'password', remember);
          return {};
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
            signInWithGoogle: { accessToken: string; refreshToken: string };
          }>(SIGN_IN_WITH_GOOGLE_MUTATION, { input: { idToken: google.idToken } })
          .toPromise();
        if (!result.data?.signInWithGoogle) {
          // Forget the Google account so the picker shows again next time.
          await signOutFromGoogle();
          return {
            error: result.error ? googleError(result.error) : 'google_failed',
          };
        }
        await startSession(result.data.signInWithGoogle, 'google', remember);
        return {};
      },
      logout: endSession,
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
