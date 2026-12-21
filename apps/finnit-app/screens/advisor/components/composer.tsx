import * as React from 'react';
import { useTranslations } from 'use-intl';
import { ArrowUp, Square } from 'lucide-react-native';

import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable, TwTextInput, TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';
import { useToken } from '@finnit/ui-native/theme/theme-root';

const MAX_LENGTH = 2000;

/**
 * The message box pinned under the chat: grows with the text up to a few
 * lines; the round button sends, or stops the answer being written. A
 * line under it says why it can't send (offline, no messages left) or how
 * many are left, then the disclaimer.
 */
export function Composer({
  value,
  onChangeText,
  onSend,
  onStop,
  busy,
  disabled,
  hint,
  inputRef,
}: {
  value: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  onStop: () => void;
  /** A turn is on its way: the button stops it. */
  busy: boolean;
  /** Can't send now (offline, quota). */
  disabled: boolean;
  /** "Te quedan 3 mensajes hoy", or why it's disabled. */
  hint: string | null;
  inputRef?: React.Ref<React.ComponentRef<typeof TwTextInput>>;
}) {
  const t = useTranslations('advisor');
  const placeholder = useToken('--on-surface-variant');
  const canSend = !busy && !disabled && value.trim().length > 0;

  return (
    <TwView className="gap-1.5 border-t border-outline px-4 pt-2.5">
      <TwView className="flex-row items-end gap-2 rounded-3xl border border-outline bg-surface py-1.5 pl-4 pr-1.5">
        <TwTextInput
          ref={inputRef}
          value={value}
          onChangeText={onChangeText}
          placeholder={t('composerPlaceholder')}
          placeholderTextColor={placeholder}
          accessibilityLabel={t('composerPlaceholder')}
          editable={!disabled}
          multiline
          maxLength={MAX_LENGTH}
          className="font-ubuntu max-h-36 min-h-10 flex-1 py-2 text-base text-on-background"
        />
        <TwPressable
          accessibilityRole="button"
          accessibilityLabel={busy ? t('stop') : t('send')}
          accessibilityState={{ disabled: !busy && !canSend }}
          disabled={!busy && !canSend}
          onPress={busy ? onStop : onSend}
          className={cn(
            'size-9 items-center justify-center rounded-full',
            busy || canSend ? 'bg-primary' : 'bg-track',
          )}
        >
          <Icon
            icon={busy ? Square : ArrowUp}
            size={busy ? 14 : 18}
            color={busy || canSend ? '--primary-foreground' : '--on-surface-variant'}
          />
        </TwPressable>
      </TwView>
      <Text accessibilityLiveRegion="polite" className="px-2 text-center text-[11px] text-on-surface-variant">
        {hint ? `${hint} · ${t('disclaimer')}` : t('disclaimer')}
      </Text>
    </TwView>
  );
}
