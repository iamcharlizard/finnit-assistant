import * as React from 'react';

import { cn } from '../../lib/utils';
import { TwView } from '../../lib/tw';
import { Button } from './button';
import { Text } from './text';

/** A row's button: what it does, in words. */
export interface ListGroupAction {
  label: string;
  onPress: () => void;
}

/**
 * A titled group of rows in one bordered card (e.g. the offline sheet's
 * pending changes): the title alone when it has no rows.
 */
export function ListGroup({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <TwView className="gap-2">
      <Text
        weight="medium"
        className="px-1 text-[11px] uppercase tracking-[0.15em] text-on-surface-variant"
      >
        {title}
      </Text>
      {React.Children.count(children) > 0 ? (
        <TwView className="overflow-hidden rounded-[20px] border border-outline bg-surface">
          {children}
        </TwView>
      ) : null}
    </TwView>
  );
}

/** A ListGroup's row: a label, a detail (red when `danger`) and up to two buttons. */
export function ListGroupRow({
  label,
  detail,
  action,
  secondary,
  danger,
}: {
  label: string;
  detail?: string;
  action?: ListGroupAction;
  secondary?: ListGroupAction;
  danger?: boolean;
}) {
  return (
    <TwView className="gap-2 border-b border-outline px-4 py-3 last:border-b-0">
      <Text weight="medium" numberOfLines={1} className="text-sm">
        {label}
      </Text>
      {detail ? (
        <Text
          className={cn(
            'text-xs',
            danger ? 'text-expense' : 'text-on-surface-variant',
          )}
        >
          {detail}
        </Text>
      ) : null}
      {action || secondary ? (
        <TwView className="flex-row gap-2">
          {secondary ? (
            <Button
              size="sm"
              variant="outline"
              label={secondary.label}
              onPress={secondary.onPress}
            />
          ) : null}
          {action ? (
            <Button
              size="sm"
              variant="outline"
              label={action.label}
              onPress={action.onPress}
            />
          ) : null}
        </TwView>
      ) : null}
    </TwView>
  );
}
