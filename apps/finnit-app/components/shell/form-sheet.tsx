import * as React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, X } from 'lucide-react-native';

import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable, TwScrollView, TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';
import { useKeyboardHeight } from '@finnit/ui-native/lib/use-keyboard-height';

/** Room between the last field and the footer, so nothing ends under it. */
const BODY_END_SPACE = 32;

interface FormSheetScreenProps {
  title: string;
  /** A line under the title. */
  description?: string;
  /** The button left of the title: closes the sheet or goes a step back. */
  back?: { kind: 'close' | 'back'; label: string; onPress: () => void } | null;
  /** The form's buttons, pinned at the bottom (right above the keyboard while typing). */
  footer?: React.ReactNode;
  /** Extra classes for the fixed header (e.g. more room above it). */
  headerClassName?: string;
  children: React.ReactNode;
}

/**
 * The layout of a router form sheet (`presentation: 'formSheet'`), the
 * web's DialogHeader / DialogBody / DialogFooter: the title (and its close
 * or back button) stays fixed at the top, only the body scrolls, and the
 * footer sits over the body's end on the sheet's own background, so the
 * fields never show behind the buttons. The body leaves room for the
 * footer and the keyboard, so its last field can always scroll above them.
 */
export function FormSheetScreen({
  title,
  description,
  back,
  footer,
  headerClassName,
  children,
}: FormSheetScreenProps) {
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const [footerHeight, setFooterHeight] = React.useState(0);
  // Under the footer: the keyboard while typing, else the home indicator.
  const bottom = keyboard > 0 ? keyboard + 12 : Math.max(16, insets.bottom);

  return (
    // Never flattened: see the ScrollView's wrapper below.
    <TwView collapsable={false} className="flex-1 bg-popover">
      {/* react-native-screens looks for a form sheet's ScrollView along the
        first-child path and, finding it, forces it to the screen's frame
        and moves the fields out of view. This empty first child ends that
        search. (No KeyboardAvoidingView either: inside a sheet it moved the
        whole sheet; the room under the body grows with the keyboard.) */}
      <View collapsable={false} />
      <TwView className={cn('gap-1 px-5 pb-3 pt-6', headerClassName)}>
        <TwView className="flex-row items-center gap-2">
          {back ? (
            <TwPressable
              accessibilityRole="button"
              accessibilityLabel={back.label}
              onPress={back.onPress}
              className="-ml-2 size-11 items-center justify-center rounded-full active:bg-accent"
            >
              <Icon icon={back.kind === 'close' ? X : ArrowLeft} size={22} />
            </TwPressable>
          ) : null}
          <Text
            accessibilityRole="header"
            weight="bold"
            className="flex-1 text-lg"
          >
            {title}
          </Text>
        </TwView>
        {description ? (
          <Text className="text-sm text-on-surface-variant">{description}</Text>
        ) : null}
      </TwView>
      {/* On iOS 26 it also takes any ScrollView among the direct children
        of the screen's SafeAreaView (where this root lands if Fabric
        flattens it) and sets it to the whole sheet's frame, from its top:
        the fields slid up under the title. A view that is never flattened
        keeps the ScrollView out of that search. */}
      <View collapsable={false} style={{ flex: 1 }}>
        <TwScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          className="flex-1"
          contentContainerClassName="gap-4 px-5 pt-1"
          contentContainerStyle={{
            paddingBottom: footer
              ? footerHeight + BODY_END_SPACE
              : bottom + BODY_END_SPACE,
          }}
        >
          {children}
        </TwScrollView>
      </View>
      {footer ? (
        <TwView
          onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height)}
          className="border-t border-outline bg-popover px-5 pt-3"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            paddingBottom: bottom,
          }}
        >
          {footer}
        </TwView>
      ) : null}
    </TwView>
  );
}
