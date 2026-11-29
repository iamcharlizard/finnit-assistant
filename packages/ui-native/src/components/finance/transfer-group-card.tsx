import type * as React from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronRight,
  CreditCardCheck,
  Trash2,
  type LucideIcon,
} from 'lucide-react-native';

import { cn } from '../../lib/utils';
import { TwPressable, TwView } from '../../lib/tw';
import { Icon } from '../ui/icon';
import { Text } from '../ui/text';

type TransferStatus = 'completed' | 'pending' | 'inProcess' | 'cancelled';

/** One side of the transfer: the money leaving one account or entering the other. */
interface TransferSide {
  id: string;
  /** "Sale de BBVA Débito" / "Entra a Nu". */
  label: string;
  /** The movement's own name, shown when it differs from the label. */
  title?: string | null;
  amount: string;
  income?: boolean;
}

interface TransferGroupCardProps {
  title: string;
  /** "BBVA Débito → Nu". */
  route: string;
  amount: string;
  status: TransferStatus;
  statusLabel: string;
  /** A credit card payment (card icon instead of the arrows). */
  cardPayment?: boolean;
  out: TransferSide;
  in: TransferSide;
  /** Compact mode: no rows for each side, only the route under the title. */
  compact?: boolean;
  onOpenSide: (id: string) => void;
  /** At the end of the header: the transfer's actions (e.g. a "⋮" menu); replaces the delete button. */
  menu?: React.ReactNode;
  onDelete?: () => void;
  deleting?: boolean;
  deleteLabel?: string;
  openSideLabel?: (name: string) => string;
  className?: string;
}

/**
 * Both sides of a transfer as one movement (@finnit/ui's TransferGroupCard):
 * what moved and from which account to which, each side below opening its
 * own detail. In compact mode the sides aren't listed and the card opens
 * the side the money left.
 */
function TransferGroupCard({
  title,
  route,
  amount,
  status,
  statusLabel,
  cardPayment,
  out,
  in: inbound,
  compact = false,
  onOpenSide,
  menu,
  onDelete,
  deleting,
  deleteLabel = 'Delete transfer',
  openSideLabel = (name) => `Open ${name}`,
  className,
}: TransferGroupCardProps) {
  const summary = (
    <>
      <TwView className="size-12 items-center justify-center rounded-chip bg-track">
        <Icon
          icon={cardPayment ? CreditCardCheck : ArrowLeftRight}
          size={22}
          color="--on-surface-variant"
        />
      </TwView>
      <TwView className="min-w-0 flex-1">
        <Text weight="medium" numberOfLines={1} className="text-sm">
          {title}
        </Text>
        <Text
          numberOfLines={1}
          className="mt-0.5 text-xs text-on-surface-variant"
        >
          {route}
        </Text>
      </TwView>
      <TwView className="ml-2 items-end">
        <Text weight="bold" className="text-sm">
          {amount}
        </Text>
        <Text
          className={cn(
            'mt-0.5 text-[11px]',
            status === 'completed' ? 'text-income' : 'text-on-surface-variant',
          )}
        >
          {statusLabel}
        </Text>
      </TwView>
    </>
  );

  return (
    <TwView
      accessibilityLabel={`${title}: ${route}`}
      className={cn(
        'rounded-2xl border border-outline bg-tone-transfer',
        className,
      )}
    >
      <TwView
        className={cn(
          'min-h-11 flex-row items-center gap-3 p-4',
          compact ? 'pr-3' : 'pb-2',
        )}
      >
        {compact ? (
          <TwPressable
            accessibilityRole="button"
            accessibilityLabel={openSideLabel(title)}
            onPress={() => onOpenSide(out.id)}
            className="min-w-0 flex-1 flex-row items-center gap-3 rounded-xl active:opacity-70"
          >
            {summary}
          </TwPressable>
        ) : (
          summary
        )}
        {menu ??
          (onDelete ? (
            <TwPressable
              accessibilityRole="button"
              accessibilityLabel={deleteLabel}
              disabled={deleting}
              hitSlop={6}
              onPress={onDelete}
              className={cn(
                'size-9 items-center justify-center rounded-full active:bg-accent',
                deleting && 'opacity-40',
              )}
            >
              <Icon icon={Trash2} size={16} color="--on-surface-variant" />
            </TwPressable>
          ) : null)}
      </TwView>
      {compact ? null : (
        <TwView className="ml-10 border-l border-outline pb-2 pr-2">
          <SideRow
            icon={ArrowUpRight}
            side={out}
            onOpen={onOpenSide}
            openLabel={openSideLabel}
          />
          <SideRow
            icon={ArrowDownLeft}
            side={inbound}
            onOpen={onOpenSide}
            openLabel={openSideLabel}
          />
        </TwView>
      )}
    </TwView>
  );
}

function SideRow({
  icon,
  side,
  onOpen,
  openLabel,
}: {
  icon: LucideIcon;
  side: TransferSide;
  onOpen: (id: string) => void;
  openLabel: (name: string) => string;
}) {
  return (
    <TwPressable
      accessibilityRole="button"
      accessibilityLabel={openLabel(side.label)}
      onPress={() => onOpen(side.id)}
      className="min-h-11 flex-row items-center gap-2 rounded-xl px-3 active:opacity-70"
    >
      <Icon icon={icon} size={16} color="--on-surface-variant" />
      <TwView className="min-w-0 flex-1">
        <Text numberOfLines={1} className="text-[13px]">
          {side.label}
        </Text>
        {side.title && side.title !== side.label ? (
          <Text
            numberOfLines={1}
            className="text-[11px] text-on-surface-variant"
          >
            {side.title}
          </Text>
        ) : null}
      </TwView>
      <Text
        weight="medium"
        className={cn(
          'text-[13px]',
          side.income ? 'text-income' : 'text-on-surface-variant',
        )}
        style={{ fontVariant: ['tabular-nums'] }}
      >
        {side.amount}
      </Text>
      <Icon icon={ChevronRight} size={16} color="--on-surface-variant" />
    </TwPressable>
  );
}

export {
  TransferGroupCard,
  type TransferGroupCardProps,
  type TransferSide,
  type TransferStatus,
};
