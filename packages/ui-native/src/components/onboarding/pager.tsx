import * as React from 'react';
import {
  FlatList,
  useWindowDimensions,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import { cn } from '../../lib/utils';
import { TwView } from '../../lib/tw';
import { Button } from '../ui/button';

interface PagerProps<T> {
  pages: readonly T[];
  keyOf: (page: T) => string;
  renderPage: (page: T, index: number) => React.ReactNode;
  /** Told whenever the page shown changes (swipe or buttons). */
  onIndexChange?: (index: number) => void;
  /** Read by screen readers on the dots, e.g. "2 de 4". */
  stepLabel: (current: number, total: number) => string;
  backLabel: string;
  nextLabel: string;
  /** In place of back/next on the last page (e.g. "Hacerlo ahora"). */
  lastSlot?: React.ReactNode;
  /** Button size (the welcome slides use `lg`). */
  size?: 'default' | 'lg';
  className?: string;
}

/**
 * Horizontal pages with dots and back/next buttons: the welcome slides and
 * the onboarding guides. Swiping and the buttons move together; the last
 * page shows `lastSlot` instead of the buttons. Pages are as wide as the
 * pager itself (it measures its own width, so it works inside a sheet).
 */
function Pager<T>({
  pages,
  keyOf,
  renderPage,
  onIndexChange,
  stepLabel,
  backLabel,
  nextLabel,
  lastSlot,
  size = 'default',
  className,
}: PagerProps<T>) {
  const window = useWindowDimensions();
  const [width, setWidth] = React.useState(window.width);
  const list = React.useRef<FlatList<T>>(null);
  const [index, setIndex] = React.useState(0);
  const last = index === pages.length - 1;

  const show = (next: number) => {
    setIndex(next);
    onIndexChange?.(next);
  };

  const goTo = (next: number) => {
    list.current?.scrollToIndex({ index: next, animated: true });
    show(next);
  };

  const onScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(event.nativeEvent.contentOffset.x / width);
    if (next !== index) show(next);
  };

  const onLayout = (event: LayoutChangeEvent) => {
    const measured = Math.round(event.nativeEvent.layout.width);
    if (measured > 0 && measured !== width) setWidth(measured);
  };

  return (
    <TwView className={cn('flex-1', className)}>
      <TwView className="flex-1" onLayout={onLayout}>
        <FlatList
          ref={list}
          data={pages}
          keyExtractor={keyOf}
          horizontal
          pagingEnabled
          bounces={false}
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={onScrollEnd}
          // A new width (rotation, the sheet's first layout) keeps the page.
          extraData={width}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          renderItem={({ item, index: i }) => (
            <TwView style={{ width }} className="flex-1">
              {renderPage(item, i)}
            </TwView>
          )}
        />
      </TwView>

      <TwView className="gap-6 px-6 pt-4">
        <TwView
          className="flex-row justify-center gap-2"
          accessibilityLabel={stepLabel(index + 1, pages.length)}
        >
          {pages.map((page, i) => (
            <TwView
              key={keyOf(page)}
              className={
                i === index
                  ? 'h-2 w-6 rounded-full bg-brand-ink'
                  : 'size-2 rounded-full bg-outline'
              }
            />
          ))}
        </TwView>
        {last && lastSlot ? (
          lastSlot
        ) : (
          // Equal halves: react-native-css's flex-1 keeps a content basis,
          // so each button sits in a flex: 1 cell.
          <TwView className="flex-row gap-3">
            {index > 0 ? (
              <TwView style={{ flex: 1 }}>
                <Button
                  variant="outline"
                  size={size}
                  label={backLabel}
                  className="w-full"
                  onPress={() => goTo(index - 1)}
                />
              </TwView>
            ) : null}
            {last ? null : (
              <TwView style={{ flex: 1 }}>
                <Button
                  size={size}
                  label={nextLabel}
                  className="w-full"
                  onPress={() => goTo(index + 1)}
                />
              </TwView>
            )}
          </TwView>
        )}
      </TwView>
    </TwView>
  );
}

export { Pager, type PagerProps };
