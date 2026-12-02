import * as React from 'react';
import { RefreshControl, View, type HostInstance } from 'react-native';
import {
  useAnimatedScrollHandler,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';
import { CloudOff } from 'lucide-react-native';

import { cn } from '@finnit/ui-native/lib/utils';
import { TwAnimatedScrollView, TwView } from '@finnit/ui-native/lib/tw';
import { BOTTOM_NAV_SPACE } from '@finnit/ui-native/components/navigation/bottom-nav-bar';
import { EmptyState } from '@finnit/ui-native/components/ui/empty-state';
import { LogoSpinner } from '@finnit/ui-native/components/ui/logo-spinner';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { PageHeader } from './page-header';
import { StickyContext, type StickyScroll } from './sticky';
import { offlineSync } from '@/lib/offline/sync-service';

/** How far to pull for the mark to finish its first 120° turn. */
const PULL_FULL = 80;
/** The room the pull opens above the content (iOS holds about this much while refreshing). */
const PULL_AREA = 64;
/** Room above the content. */
const CONTENT_TOP = 8;
/** How long a pull waits for the sync, then for the screen's data (ms). */
const SYNC_WAIT = 4000;
const LOAD_WAIT = 8000;
/** How close to the end the lists start loading their next page. */
const END_DISTANCE = 600;

type EndListener = () => void;
const ScrollEndContext = React.createContext<
  ((listener: EndListener) => () => void) | null
>(null);

const ScrollLockContext = React.createContext<
  ((locked: boolean) => void) | null
>(null);

/**
 * Stops the Screen's scrolling while a component inside it handles its own
 * vertical gesture (e.g. the accounts' card deck): call it with true when
 * the finger lands on it and false when it lifts.
 */
export function useScreenScrollLock(): (locked: boolean) => void {
  return React.useContext(ScrollLockContext) ?? noop;
}

function noop() {}

/**
 * Infinite scroll inside a Screen: `onEnd` runs when the content's end comes
 * near (the lists load their next page). A list outside a Screen never
 * hears it.
 */
export function useOnScrollEnd(onEnd: () => void) {
  const subscribe = React.useContext(ScrollEndContext);
  const latest = React.useRef(onEnd);
  React.useEffect(() => {
    latest.current = onEnd;
  }, [onEnd]);
  React.useEffect(() => subscribe?.(() => latest.current()), [subscribe]);
}

interface ScreenProps {
  title: string;
  /** Under the header, scrolling: data about what is shown (a date, a period). */
  subtitle?: React.ReactNode;
  /** What the screen is for: a question mark next to the title opens it. */
  help?: string;
  /**
   * A toolbar fixed under the header (e.g. the history's month and
   * filters): the content scrolls below it, never behind it, so only the
   * screen's background shows around it. `StickyGroup` headings stick
   * right under it.
   */
  sticky?: React.ReactNode;
  actions?: React.ReactNode;
  /** Icon buttons in the header, before the bell (a screen's main action, e.g. "+"). */
  headerTools?: React.ReactNode;
  back?: boolean;
  /**
   * Pull to refresh. A promise (e.g. `useView`'s `refresh`) holds the loader
   * until the data is in, and its `false` says it couldn't load; otherwise
   * `refreshing` does. Either way the loader goes after LOAD_WAIT.
   */
  refreshing?: boolean;
  onRefresh?: () => void | Promise<unknown>;
  /** First load: a spinner instead of the content. */
  loading?: boolean;
  /** Load failed: a retry message instead of the content. */
  error?: unknown;
  /**
   * Where the content stops when a scroll ends near the top, measured from
   * the content's start: the scroll settles at the top or here (e.g. right
   * past the accounts' card deck, so it shows whole or not at all); past it
   * the content scrolls freely. The content is made tall enough to get there.
   */
  snapTo?: number;
  /** Screens with the bottom bar leave room for it (true for tabs). */
  withBottomNav?: boolean;
  className?: string;
  children?: React.ReactNode;
}

/**
 * A screen's frame (the web's page inside AppShell): safe areas, the
 * floating header (fixed: only the content under it scrolls), pull to
 * refresh and room for the bottom bar. Content
 * stacks with gap-5, like the web's screens.
 */
export function Screen({
  title,
  subtitle,
  help,
  sticky,
  actions,
  headerTools,
  back,
  refreshing = false,
  onRefresh,
  loading,
  error,
  withBottomNav = true,
  snapTo,
  className,
  children,
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  const t = useTranslations();
  const [scrollLocked, setScrollLocked] = React.useState(false);
  const [viewportHeight, setViewportHeight] = React.useState(0);
  // How far the content is pulled down (0 → 1 at PULL_FULL), for the mark.
  const pull = useSharedValue(0);
  // Only a pull shows the loader: refreshes after an edit stay quiet. It
  // stays while the pull syncs and the screen reloads, each with its time
  // limit: a reload that never ends (a request left hanging) doesn't keep it.
  const [pulled, setPulled] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const pulling = pulled && busy;
  // When it all ends, forget the pull (state adjusted during render).
  if (pulled && !busy) setPulled(false);
  // The screen's own "still loading", read by the pull after it awaited.
  const refreshingNow = React.useRef(refreshing);
  React.useEffect(() => {
    refreshingNow.current = refreshing;
  }, [refreshing]);
  // And put the mark away: the scroll view may settle back (a snap point, a
  // locked scroll) without a last scroll event, which would leave it shown.
  React.useEffect(() => {
    if (!pulling) pull.set(withTiming(0, { duration: 200 }));
  }, [pulling, pull]);

  async function pullToRefresh() {
    setPulled(true);
    setBusy(true);
    // With the offline copy, screens read the phone: pulling brings what
    // changed on the server first (a long sync doesn't hold the loader).
    const synced = await within(offlineSync.sync(), SYNC_WAIT, 'slow' as const);
    const started = Date.now();
    const loaded = await within(
      Promise.resolve(onRefresh?.()).catch(() => false),
      LOAD_WAIT,
      undefined,
    );
    // Screens whose reload returns nothing say it with `refreshing`: wait for
    // it too, within the same limit (after a render, so it has turned on).
    await new Promise((resolve) => setTimeout(resolve, 150));
    await waitFor(() => !refreshingNow.current, LOAD_WAIT - (Date.now() - started));
    setBusy(false);
    // Always say how it went: the loader alone doesn't tell.
    if (synced === 'offline') toast.info(t('common.refresh.offline'));
    else if (synced === 'error' || loaded === false) toast.error(t('common.refresh.failed'));
    else if (synced === 'slow') toast.info(t('common.refresh.slow'));
    else toast.success(t('common.refresh.done'));
  }

  const listeners = React.useRef(new Set<EndListener>());
  const subscribe = React.useCallback((listener: EndListener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  const notifyEnd = React.useCallback(() => {
    listeners.current.forEach((listener) => listener());
  }, []);

  // Read on the UI thread, so stuck headings move with the scroll.
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      const { contentOffset, contentSize, layoutMeasurement } = event;
      scrollY.value = contentOffset.y;
      pull.set(Math.max(0, -contentOffset.y) / PULL_FULL);
      if (
        contentOffset.y + layoutMeasurement.height >=
        contentSize.height - END_DISTANCE
      ) {
        scheduleOnRN(notifyEnd);
      }
    },
  });

  const viewport = React.useRef<HostInstance>(null);
  const measurers = React.useRef(new Set<() => void>());
  const stickyScroll = React.useMemo<StickyScroll>(
    () => ({
      scrollY,
      viewport,
      onBodyLayout: (measure) => {
        measurers.current.add(measure);
        return () => {
          measurers.current.delete(measure);
        };
      },
    }),
    [scrollY],
  );

  return (
    <TwView className="flex-1">
      {/* The bar stays put; everything under it scrolls (and pulls to refresh). */}
      <TwView className="px-4 pb-2" style={{ paddingTop: insets.top + 8 }}>
        <PageHeader title={title} back={back} help={help} tools={headerTools} />
      </TwView>
      {sticky ? <TwView className="px-4 pb-2">{sticky}</TwView> : null}
      <View
        ref={viewport}
        style={{ flex: 1 }}
        onLayout={(event) => setViewportHeight(event.nativeEvent.layout.height)}
      >
        <TwAnimatedScrollView
          className="flex-1"
          keyboardShouldPersistTaps="handled"
          scrollEnabled={!scrollLocked}
          onScroll={onScroll}
          scrollEventThrottle={16}
          contentContainerClassName={cn('gap-5 px-4', className)}
          snapToOffsets={snapTo != null ? [0, CONTENT_TOP + snapTo] : undefined}
          snapToEnd={snapTo != null ? false : undefined}
          // Settling on the snap point is quick, like a page change.
          decelerationRate={snapTo != null ? 'fast' : undefined}
          contentContainerStyle={{
            paddingTop: CONTENT_TOP,
            paddingBottom:
              insets.bottom + (withBottomNav ? BOTTOM_NAV_SPACE : 24),
            // Room to scroll to snapTo even with little content.
            minHeight:
              snapTo != null && viewportHeight > 0
                ? viewportHeight + CONTENT_TOP + snapTo
                : undefined,
          }}
          refreshControl={
            onRefresh ? (
              // The native gesture, with its spinner hidden: the Finnit mark shows instead.
              <RefreshControl
                refreshing={pulling}
                onRefresh={() => void pullToRefresh()}
                tintColor="transparent"
                colors={['transparent']}
                progressBackgroundColor="transparent"
              />
            ) : undefined
          }
        >
          {subtitle || actions ? (
            <TwView className="gap-3">
              {typeof subtitle === 'string' ? (
                <Text className="px-1 text-sm text-on-surface-variant">
                  {subtitle}
                </Text>
              ) : (
                subtitle
              )}
              {actions ? (
                <TwView className="flex-row flex-wrap items-center gap-3">
                  {actions}
                </TwView>
              ) : null}
            </TwView>
          ) : null}
          {loading ? (
            <TwView className="items-center py-16">
              <LogoSpinner size={40} accessibilityLabel={t('common.loading')} />
            </TwView>
          ) : error ? (
            <EmptyState
              icon={CloudOff}
              title={t('errors.loadFailedTitle')}
              description={t('errors.loadFailedDescription')}
              action={
                onRefresh
                  ? { label: t('common.retry'), onPress: () => void onRefresh() }
                  : undefined
              }
            />
          ) : (
            <ScrollLockContext.Provider value={setScrollLocked}>
              <ScrollEndContext.Provider value={subscribe}>
                <StickyContext.Provider value={stickyScroll}>
                  {/* When anything in here changes size, stuck headings
                    measure again. */}
                  <View
                    onLayout={() => {
                      measurers.current.forEach((measure) => measure());
                    }}
                    style={{ gap: 20 }}
                  >
                    {children}
                  </View>
                </StickyContext.Provider>
              </ScrollEndContext.Provider>
            </ScrollLockContext.Provider>
          )}
        </TwAnimatedScrollView>
        {onRefresh ? (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: PULL_AREA,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <LogoSpinner size={32} spinning={pulling} progress={pull} />
          </View>
        ) : null}
      </View>
    </TwView>
  );
}

/** Resolves once `done()` is true, or after `ms`. */
function waitFor(done: () => boolean, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const until = Date.now() + ms;
    const check = () => {
      if (done() || Date.now() >= until) resolve();
      else setTimeout(check, 100);
    };
    check();
  });
}

/** `promise`'s value, or `fallback` when it takes longer than `ms`. */
function within<T, F>(promise: Promise<T>, ms: number, fallback: F): Promise<T | F> {
  return Promise.race([
    promise.catch(() => fallback),
    new Promise<F>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}
