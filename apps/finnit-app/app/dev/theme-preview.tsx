import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { APP_THEMES, isAppTheme } from '@finnit/core/theme/app-theme';
import { TwScrollView, TwView } from '@finnit/ui-native/lib/tw';
import { ThemeRoot } from '@finnit/ui-native/theme/theme-root';

import { PreviewBasics } from '@/components/dev/preview-basics';
import { PreviewBottomBar } from '@/components/dev/preview-bottom-bar';
import { PreviewAdvisor } from '@/components/dev/preview-advisor';
import { PreviewFinance } from '@/components/dev/preview-finance';

/**
 * Development only: the shared components in the four palettes at once
 * (light or dark follows the simulator). Open finnitapp://dev/theme-preview,
 * or ?theme=glass for one palette; ?bar=1 adds the bottom bar on top.
 */
export default function ThemePreview() {
  const insets = useSafeAreaInsets();
  const { theme: only, bar } = useLocalSearchParams<{
    theme?: string;
    bar?: string;
  }>();
  const themes = isAppTheme(only) ? [only] : APP_THEMES;
  const [amount, setAmount] = useState('1250000.5');
  const [period, setPeriod] = useState<'month' | 'year'>('month');
  if (!__DEV__) return null;
  return (
    <View style={{ flex: 1 }}>
      <TwScrollView
        contentContainerStyle={{
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        }}
      >
        {themes.map((theme) => (
          <TwView
            key={theme}
            style={{ minHeight: isAppTheme(only) ? 900 : 640 }}
          >
            <ThemeRoot theme={theme}>
              <TwView className="gap-3 p-4">
                <PreviewBasics
                  theme={theme}
                  amount={amount}
                  setAmount={setAmount}
                  period={period}
                  setPeriod={setPeriod}
                />
                <PreviewFinance />
                <PreviewAdvisor />
              </TwView>
            </ThemeRoot>
          </TwView>
        ))}
      </TwScrollView>
      {bar ? <PreviewBottomBar /> : null}
    </View>
  );
}
