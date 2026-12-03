import * as React from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TwScrollView, TwView } from '@finnit/ui-native/lib/tw';

/** The screen's floating header (status bar aside), left visible above the sheet. */
const APP_HEADER_SPACE = 88;

/**
 * The detail's sheet: a fixed top (the movement's card) over a scrolling
 * body. It fits its content, up to where the screen's header still shows
 * above it (the sheet adds the home indicator's room below).
 */
export function DetailFrame({
  top,
  children,
}: {
  top: React.ReactNode;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const [fixedHeight, setFixedHeight] = React.useState(0);
  const [contentHeight, setContentHeight] = React.useState(0);
  const maxHeight =
    windowHeight - insets.top - APP_HEADER_SPACE - insets.bottom;
  const sheetHeight =
    contentHeight > 0 ? Math.min(maxHeight, contentHeight) : maxHeight;

  return (
    <TwView className="bg-popover" style={{ height: sheetHeight }}>
      {/* react-native-screens looks for a sheet's ScrollView along the
          first-child path and stretches it over the whole sheet: this
          empty first child ends that search. The scroll fills the sheet
          anyway and starts under the fixed top, which covers it. */}
      <View collapsable={false} />
      <TwScrollView
        style={StyleSheet.absoluteFill}
        contentContainerClassName="gap-5 px-5"
        contentContainerStyle={{
          paddingTop: fixedHeight + 20,
          paddingBottom: 24,
        }}
        onContentSizeChange={(_, height) => setContentHeight(height)}
      >
        {children}
      </TwScrollView>
      {/* Fixed: the movement's card (type, name, amount and the X). */}
      <TwView
        onLayout={(event) => setFixedHeight(event.nativeEvent.layout.height)}
        className="bg-popover px-5 pt-6"
        style={{ position: 'absolute', left: 0, right: 0, top: 0 }}
      >
        {top}
      </TwView>
    </TwView>
  );
}
