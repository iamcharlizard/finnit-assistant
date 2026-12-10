import * as React from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  FadeInDown,
  FadeInUp,
  FadeOutDown,
  FadeOutUp,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Info,
  TriangleAlert,
  X,
  type LucideIcon,
} from 'lucide-react-native';

import { TwPressable, TwView } from '../../lib/tw';
import { useElevation, useToken } from '../../theme/theme-root';
import { Button } from './button';
import { Icon } from './icon';
import { Text } from './text';

export type ToastKind = 'success' | 'error' | 'warning' | 'info';
export type ToastPosition = 'top' | 'bottom';

interface ToastAction {
  label: string;
  onPress: () => void;
}

interface ToastOptions {
  /** More detail under the title: folded to two lines, the chevron opens it (and stops the countdown for good). */
  description?: string;
  /** Up to two buttons; pressing one closes the toast. The first one stands out. */
  actions?: ToastAction[];
  /** Milliseconds until it closes by itself; null: it stays until closed. */
  duration?: number | null;
  /** Another icon instead of the kind's (e.g. a download for an app update). */
  icon?: LucideIcon;
  /** Showing a toast with the same id replaces it (e.g. one per pending update). */
  id?: string;
  /** Called when it goes away, closed or timed out. */
  onDismiss?: () => void;
  /** The X's accessibility label. */
  closeLabel?: string;
  /** The chevron's accessibility labels. */
  expandLabel?: string;
  collapseLabel?: string;
}

interface ToastItem extends ToastOptions {
  key: string;
  kind: ToastKind;
  title: string;
}

const DURATION: Record<ToastKind, number> = {
  success: 4000,
  info: 4500,
  warning: 6000,
  error: 6000,
};

const KIND: Record<ToastKind, { icon: LucideIcon; color: `--${string}` }> = {
  success: { icon: CircleCheck, color: '--income' },
  error: { icon: CircleAlert, color: '--expense' },
  warning: { icon: TriangleAlert, color: '--chart-4' },
  info: { icon: Info, color: '--brand' },
};

/** At most this many at once; a new one pushes the oldest out. */
const MAX_SHOWN = 3;

const listeners = new Set<(items: ToastItem[]) => void>();
const positionListeners = new Set<(position: ToastPosition) => void>();
let items: ToastItem[] = [];
let position: ToastPosition = 'top';
let nextKey = 1;

function emit() {
  listeners.forEach((listener) => listener(items));
}

function dismiss(key: string) {
  const found = items.find((i) => i.key === key || i.id === key);
  if (!found) return;
  items = items.filter((i) => i !== found);
  emit();
  found.onDismiss?.();
}

function show(kind: ToastKind, title: string, options: ToastOptions = {}): string {
  const key = options.id ?? `toast-${nextKey++}`;
  const item: ToastItem = { ...options, key, kind, title };
  const rest = items.filter((i) => i.key !== key);
  items = [...rest.slice(-(MAX_SHOWN - 1)), item];
  emit();
  AccessibilityInfo.announceForAccessibility(options.description ? `${title}. ${options.description}` : title);
  return key;
}

/**
 * Confirmations, warnings and errors, like the web's `toast` (sonner):
 * `toast.success('Guardado')`, or with `{ description, actions, duration }`.
 * Each returns its id, for `toast.dismiss(id)`.
 */
export const toast = {
  success: (title: string, options?: ToastOptions) => show('success', title, options),
  error: (title: string, options?: ToastOptions) => show('error', title, options),
  warning: (title: string, options?: ToastOptions) => show('warning', title, options),
  info: (title: string, options?: ToastOptions) => show('info', title, options),
  dismiss,
};

/** Where toasts appear on this device (the user's choice, Configuración → Apariencia). */
export function setToastPosition(next: ToastPosition) {
  position = next;
  positionListeners.forEach((listener) => listener(next));
}

interface ToasterLabels {
  close: string;
  expand: string;
  collapse: string;
}

const DEFAULT_LABELS: ToasterLabels = { close: 'Close', expand: 'Show more', collapse: 'Show less' };

function ToastCard({ item, labels }: { item: ToastItem; labels: ToasterLabels }) {
  const elevation = useElevation();
  const { icon: kindIcon, color } = KIND[item.kind];
  const barColor = useToken(color);
  const duration = item.duration === undefined ? DURATION[item.kind] : item.duration;
  const [expanded, setExpanded] = React.useState(false);
  // Opening the description stops the countdown for good (the user is
  // reading it); then only the X closes it.
  const [stopped, setStopped] = React.useState(false);
  const counting = duration !== null && !stopped;
  const progress = useSharedValue(1);

  // The countdown: the bar empties while the timer runs, then it goes.
  React.useEffect(() => {
    if (!counting) {
      cancelAnimation(progress);
      return;
    }
    progress.value = withTiming(0, { duration, easing: Easing.linear });
    const timer = setTimeout(() => dismiss(item.key), duration);
    return () => {
      clearTimeout(timer);
      cancelAnimation(progress);
    };
  }, [counting, duration, item.key, progress]);

  const barStyle = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));
  const actions = item.actions?.slice(0, 2) ?? [];

  return (
    <TwView
      accessibilityRole="alert"
      className="overflow-hidden rounded-2xl border border-outline bg-popover"
      style={elevation}
    >
      <TwView className="gap-2 py-3 pl-4 pr-2">
        <TwView className="flex-row items-start gap-3">
          <TwView className="pt-0.5">
            <Icon icon={item.icon ?? kindIcon} size={20} color={color} />
          </TwView>
          <TwView className="min-w-0 flex-1 gap-0.5 pt-0.5">
            <Text weight="bold" className="text-[15px] text-popover-foreground">
              {item.title}
            </Text>
            {item.description ? (
              <Text numberOfLines={expanded ? undefined : 2} className="text-sm text-on-surface-variant">
                {item.description}
              </Text>
            ) : null}
          </TwView>
          {item.description ? (
            <TwPressable
              accessibilityRole="button"
              accessibilityLabel={expanded ? (item.collapseLabel ?? labels.collapse) : (item.expandLabel ?? labels.expand)}
              accessibilityState={{ expanded }}
              onPress={() => {
                setStopped(true);
                setExpanded((open) => !open);
              }}
              hitSlop={6}
              className="size-8 items-center justify-center rounded-full active:bg-accent"
            >
              <View style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }}>
                <Icon icon={ChevronDown} size={18} color="--on-surface-variant" />
              </View>
            </TwPressable>
          ) : null}
          <TwPressable
            accessibilityRole="button"
            accessibilityLabel={item.closeLabel ?? labels.close}
            onPress={() => dismiss(item.key)}
            hitSlop={6}
            className="size-8 items-center justify-center rounded-full active:bg-accent"
          >
            <Icon icon={X} size={18} color="--on-surface-variant" />
          </TwPressable>
        </TwView>
        {actions.length > 0 ? (
          <TwView className="flex-row flex-wrap gap-2 pl-8">
            {actions.map((action, index) => (
              <Button
                key={action.label}
                size="sm"
                variant={index === 0 ? 'outline' : 'ghost'}
                label={action.label}
                onPress={() => {
                  dismiss(item.key);
                  action.onPress();
                }}
              />
            ))}
          </TwView>
        ) : null}
      </TwView>
      {counting ? (
        // How long it stays: empties toward the left, no track or border.
        <Animated.View style={[styles.bar, { backgroundColor: barColor }, barStyle]} />
      ) : null}
    </TwView>
  );
}

/** Where toasts appear (top by default, or bottom above the bar); render it once at the root. */
export function Toaster({
  bottomOffset = 96,
  labels = DEFAULT_LABELS,
}: {
  /** Room kept free at the bottom (the tab bar). */
  bottomOffset?: number;
  /** The X's and the chevron's accessibility labels. */
  labels?: ToasterLabels;
}) {
  const [current, setCurrent] = React.useState<ToastItem[]>(items);
  const [where, setWhere] = React.useState<ToastPosition>(position);
  const insets = useSafeAreaInsets();
  React.useEffect(() => {
    listeners.add(setCurrent);
    positionListeners.add(setWhere);
    setCurrent(items);
    setWhere(position);
    return () => {
      listeners.delete(setCurrent);
      positionListeners.delete(setWhere);
    };
  }, []);
  const top = where === 'top';
  // Newest nearest the edge it comes from.
  const shown = top ? current : [...current].reverse();
  return (
    <View
      pointerEvents="box-none"
      style={[
        StyleSheet.absoluteFill,
        top
          ? { paddingTop: insets.top + 8, justifyContent: 'flex-start' }
          : { paddingBottom: insets.bottom + bottomOffset, justifyContent: 'flex-end' },
      ]}
    >
      {shown.map((item) => (
        <Animated.View
          key={item.key}
          entering={top ? FadeInUp : FadeInDown}
          exiting={top ? FadeOutUp : FadeOutDown}
          layout={LinearTransition}
          style={styles.item}
        >
          <ToastCard item={item} labels={labels} />
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  item: { marginHorizontal: 16, marginBottom: 8 },
  bar: { height: 3, alignSelf: 'flex-start' },
});
