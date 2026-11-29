import * as React from 'react';
import { Platform, type TextInputProps } from 'react-native';

import { cn } from '../../lib/utils';
import { TwTextInput } from '../../lib/tw';
import { useToken } from '../../theme/theme-root';
import { Field, fieldBoxClass } from './field';

interface TextareaProps extends Omit<TextInputProps, 'multiline'> {
  label?: string;
  error?: string;
  className?: string;
  disabled?: boolean;
  /** Height before it grows with the text (default 96, the web's min-h-24). */
  minHeight?: number;
  ref?: React.ComponentProps<typeof TwTextInput>['ref'];
}

/** @finnit/ui's Textarea: several lines, the same padding on every side, growing with the text. */
function Textarea({
  label,
  error,
  className,
  disabled,
  minHeight = 96,
  onFocus,
  onBlur,
  ref,
  style,
  ...props
}: TextareaProps) {
  const [focused, setFocused] = React.useState(false);
  const placeholder = useToken('--on-surface-variant');
  return (
    <Field label={label} error={error}>
      <TwTextInput
        ref={ref}
        multiline
        accessibilityLabel={label}
        accessibilityHint={error}
        editable={!disabled}
        placeholderTextColor={placeholder}
        textAlignVertical="top"
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        className={cn(
          fieldBoxClass({ focused, error, disabled }),
          'px-4 font-ubuntu text-base text-on-background',
          className,
        )}
        style={[
          {
            minHeight,
            // iOS adds its own inset to multiline inputs: set it so the
            // padding is 16 on every side, as on the web.
            paddingTop: Platform.OS === 'ios' ? 14 : 16,
            paddingBottom: 16,
            lineHeight: 22,
          },
          style,
        ]}
        {...props}
      />
    </Field>
  );
}

export { Textarea, type TextareaProps };
