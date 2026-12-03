'use client';

import * as React from 'react';

import { cn } from '../../lib/utils';
import { Label } from './label';
import { Switch } from './switch';

/**
 * A setting turned on or off: its label and a short hint on the left, the
 * switch on the right.
 */
function SwitchField({
  id,
  label,
  hint,
  checked,
  onCheckedChange,
  disabled,
  className,
}: {
  /** Ties the label to the switch (a generated one when left out). */
  id?: string;
  label: React.ReactNode;
  hint?: React.ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  const generatedId = React.useId();
  const switchId = id ?? generatedId;
  return (
    <div
      data-slot="switch-field"
      className={cn('flex items-center justify-between gap-3', className)}
    >
      <div className="flex flex-col gap-0.5">
        <Label
          htmlFor={switchId}
          className="normal-case tracking-normal text-sm text-on-background"
        >
          {label}
        </Label>
        {hint ? (
          <p className="text-xs text-on-surface-variant">{hint}</p>
        ) : null}
      </div>
      <Switch
        id={switchId}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
      />
    </div>
  );
}

export { SwitchField };
