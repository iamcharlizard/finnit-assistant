import { Image } from 'expo-image';
import { useTranslations } from 'use-intl';
import type { TwofaField as TwofaFieldDefinition } from '@finnit/bank-connect';

import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Input } from '@finnit/ui-native/components/ui/input';
import { Text } from '@finnit/ui-native/components/ui/text';
import { cn } from '@finnit/ui-native/lib/utils';

/** Syncfy's images are data: URIs; tolerate bare base64 too. */
function imageUri(base64OrUri: string): string {
  return base64OrUri.startsWith('data:') ? base64OrUri : `data:image/png;base64,${base64OrUri}`;
}

/**
 * One thing the bank asks for: a code (maybe with a captcha image), a
 * choice among images or labels, or an action outside Finnit (QR).
 * Bank images sit on white: they're drawn for a light page.
 */
export function TwofaField({
  field,
  value,
  error,
  onChange,
}: {
  field: TwofaFieldDefinition;
  value: string | number | undefined;
  error?: string;
  onChange: (value: string | number) => void;
}) {
  const t = useTranslations('bankConnect.twofa');
  const errorText = error ? (
    <Text accessibilityRole="alert" className="text-sm text-expense">
      {error}
    </Text>
  ) : null;

  if (field.type === 'options' || field.type === 'textOptions') {
    const images = field.type === 'options';
    return (
      <TwView className="gap-3" accessibilityRole="radiogroup" accessibilityLabel={field.label}>
        <Text weight="medium" className="text-sm">
          {field.label}
        </Text>
        <TwView className={cn('gap-2', images && 'flex-row flex-wrap')}>
          {(field.options ?? []).map((option) => {
            const selected = value !== undefined && String(option.value) === String(value);
            const label = option.label ?? t('option', { value: String(option.value) });
            return (
              <TwPressable
                key={String(option.value)}
                onPress={() => onChange(option.value)}
                accessibilityRole="radio"
                accessibilityLabel={label}
                accessibilityState={{ checked: selected }}
                className={cn(
                  'min-h-12 items-center justify-center rounded-xl border p-2 active:opacity-70',
                  images && 'size-24',
                  selected ? 'border-accent-neon bg-accent-neon-10' : 'border-outline bg-track',
                )}
              >
                {images && option.imgBase64File ? (
                  <Image
                    source={{ uri: imageUri(option.imgBase64File) }}
                    style={{ width: 72, height: 72 }}
                    contentFit="contain"
                    accessibilityLabel={label}
                  />
                ) : (
                  <Text className={cn('text-sm', !selected && 'text-on-surface-variant')}>
                    {option.label ?? String(option.value)}
                  </Text>
                )}
              </TwPressable>
            );
          })}
        </TwView>
        {errorText}
      </TwView>
    );
  }

  if (field.type === 'externalAction') {
    return (
      <TwView className="items-center gap-3">
        <Text className="text-center">{field.label}</Text>
        {field.imgBase64File ? (
          <Image
            source={{ uri: imageUri(field.imgBase64File) }}
            style={{ width: 224, height: 224, borderRadius: 12, backgroundColor: '#ffffff' }}
            contentFit="contain"
            accessibilityLabel={t('qr')}
          />
        ) : null}
      </TwView>
    );
  }

  // 'text': type a code; a captcha image may come with it.
  return (
    <TwView className="gap-3">
      {field.imgBase64File ? (
        <Image
          source={{ uri: imageUri(field.imgBase64File) }}
          style={{ width: '100%', height: 80, borderRadius: 8, backgroundColor: '#ffffff' }}
          contentFit="contain"
          accessibilityLabel={t('captcha')}
        />
      ) : null}
      <Input
        label={field.label}
        error={error}
        value={value === undefined ? '' : String(value)}
        onChangeText={onChange}
        autoCorrect={false}
        autoCapitalize="none"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        keyboardType={/token|codigo|código|otp/i.test(field.label) ? 'number-pad' : 'default'}
        autoFocus
      />
    </TwView>
  );
}
