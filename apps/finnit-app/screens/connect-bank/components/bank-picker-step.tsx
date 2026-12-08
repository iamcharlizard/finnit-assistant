import * as React from 'react';
import { ChevronRight, Globe, Landmark, Search } from 'lucide-react-native';
import { useTranslations } from 'use-intl';
import { isNativeSupported, type Site } from '@finnit/bank-connect';

import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Input } from '@finnit/ui-native/components/ui/input';
import { Text } from '@finnit/ui-native/components/ui/text';
import { BodyMd } from '@finnit/ui-native/components/ui/typography';

import { StepHeading } from './step-heading';

/** Search Syncfy's catalog; banks the app can't log in to say so. */
export function BankPickerStep({
  search,
  onSelect,
}: {
  search: (query: string) => Site[];
  onSelect: (site: Site) => void;
}) {
  const t = useTranslations('bankConnect');
  const [query, setQuery] = React.useState('');
  const banks = search(query);

  return (
    <TwView className="gap-5">
      <StepHeading title={t('picker.title')} />
      <Input
        label={t('picker.search')}
        icon={Search}
        placeholder={t('picker.searchPlaceholder')}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        autoCapitalize="none"
        autoComplete="off"
        returnKeyType="search"
      />
      {banks.length === 0 ? (
        <BodyMd className="py-6 text-center text-on-surface-variant">{t('picker.noResults', { query })}</BodyMd>
      ) : (
        <TwView className="gap-2">
          {banks.map((site) => {
            const webOnly = !isNativeSupported(site);
            return (
              <TwPressable
                key={site.id_site}
                onPress={() => onSelect(site)}
                accessibilityRole="button"
                accessibilityLabel={webOnly ? `${site.name}, ${t('app.webOnlyHint')}` : site.name}
                className="min-h-14 flex-row items-center gap-3 rounded-xl bg-track px-4 py-3 active:opacity-70"
              >
                <Icon icon={webOnly ? Globe : Landmark} size={20} color={webOnly ? '--on-surface-variant' : '--brand-ink'} />
                <TwView className="flex-1">
                  <Text weight="medium" className="text-sm">
                    {site.name}
                  </Text>
                  {webOnly ? <Text className="text-xs text-on-surface-variant">{t('app.webOnlyHint')}</Text> : null}
                </TwView>
                <Icon icon={ChevronRight} size={16} color="--on-surface-variant" />
              </TwPressable>
            );
          })}
        </TwView>
      )}
    </TwView>
  );
}
