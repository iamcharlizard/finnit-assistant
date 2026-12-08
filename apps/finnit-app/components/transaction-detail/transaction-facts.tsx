import { useRouter } from 'expo-router';

import { appHref } from '@/lib/nav/app-href';
import { useTranslations } from 'use-intl';
import { Link2 } from 'lucide-react-native';

import type { TransactionDetailView } from '@finnit/core/transaction-detail/view';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

interface Fact {
  label: string;
  value: string;
  /** Long values and links take a whole row; the rest go two per row. */
  wide?: boolean;
  href?: string;
  transactionId?: string;
}

/** Account, category, source, status, the transfer's other side, loan or recurring payment and notes. */
export function TransactionFacts({
  view,
  merchant,
  description,
}: {
  view: TransactionDetailView;
  merchant: string;
  description: string;
}) {
  const t = useTranslations('transaction');
  const tf = useTranslations('finance');
  const facts: Fact[] = [
    // A transfer: the account the money left and the one it entered (the
    // other side opens its own detail); anything else: its account.
    ...(view.counterpart
      ? [
          {
            label: t('fields.origin'),
            value: view.counterpart.from,
            transactionId: view.counterpart.side === 'in' ? view.counterpart.transactionId : undefined,
          },
          {
            label: t('fields.destination'),
            value: view.counterpart.to,
            transactionId: view.counterpart.side === 'out' ? view.counterpart.transactionId : undefined,
          },
        ]
      : [{ label: t('fields.account'), value: view.accountLabel }]),
    ...(view.categoryLabel ? [{ label: t('fields.category'), value: view.categoryLabel }] : []),
    { label: t('fields.source'), value: t(`sources.${view.sourceKind}`) },
    {
      label: t('fields.status'),
      value: view.pending ? tf('pending') : view.inProcess ? tf('inProcess') : tf('completed'),
    },
    // "Pago a Oscar" (LoanPaymentsSection) lists the loans when there are any.
    ...(view.loan && !view.loanPayments ? [{ label: t('fields.loan'), value: view.loan.label, href: view.loan.href, wide: true }] : []),
    ...(view.recurring ? [{ label: t('fields.recurring'), value: view.recurring.label, href: view.recurring.href, wide: true }] : []),
    // Pasó a meses already says it (InstallmentsLinkNote).
    ...(view.installmentsPurchase && !view.movedToInstallments
      ? [{ label: t('fields.installmentsPurchase'), value: view.installmentsPurchase.name, href: view.installmentsPurchase.href, wide: true }]
      : []),
    ...(!view.isPrivate && merchant ? [{ label: t('fields.merchant'), value: merchant }] : []),
    ...(!view.isPrivate && description && description !== merchant && !/^Transfer to .+/i.test(description)
      ? [{ label: t('fields.description'), value: description, wide: true }]
      : []),
    ...(!view.isPrivate && view.original && view.original !== merchant
      ? [{ label: t('fields.original'), value: view.original, wide: true }]
      : []),
    ...(view.notes ? [{ label: t('fields.notes'), value: view.notes, wide: true }] : []),
  ];
  return (
    <TwView className="gap-1 rounded-[20px] border border-outline bg-surface p-5">
      <Text weight="medium" className="mb-2 text-[11px] uppercase tracking-[0.15em] text-on-surface-variant">
        {t('detailsTitle')}
      </Text>
      {rows(facts).map((row, index) => (
        <TwView
          key={row.map((fact) => fact.label).join('|')}
          className={cn('flex-row gap-4 py-2.5', index > 0 && 'border-t border-glass-border')}
        >
          {row.map((fact) => (
            <TwView key={fact.label} className="min-w-0 flex-1 gap-0.5">
              <FactValue fact={fact} />
            </TwView>
          ))}
          {/* A short fact alone keeps half the row, lined up with the others. */}
          {row.length === 1 && !row[0]!.wide ? <TwView className="flex-1" /> : null}
        </TwView>
      ))}
    </TwView>
  );
}

/** Short facts two per row, in order; a long one (or a link) takes a row alone. */
function rows(facts: Fact[]): Fact[][] {
  const result: Fact[][] = [];
  let pending: Fact | null = null;
  for (const fact of facts) {
    if (fact.wide) {
      if (pending) result.push([pending]);
      pending = null;
      result.push([fact]);
    } else if (pending) {
      result.push([pending, fact]);
      pending = null;
    } else {
      pending = fact;
    }
  }
  if (pending) result.push([pending]);
  return result;
}

function FactValue({ fact }: { fact: Fact }) {
  const router = useRouter();
  const link = fact.transactionId
    ? // The other side replaces this one in the same sheet.
      () => router.replace({ pathname: '/transaction/[id]', params: { id: fact.transactionId! } })
    : fact.href
      ? // A screen of its own: close the sheet, then go there.
        () => {
          router.back();
          router.push(appHref(fact.href!));
        }
      : null;
  return (
    <>
      <Text className="text-sm text-on-surface-variant">{fact.label}</Text>
      {link ? (
        <TwPressable accessibilityRole="link" onPress={link} className="flex-row items-center gap-1">
          {fact.transactionId ? <Icon icon={Link2} size={14} color="--brand-ink" /> : null}
          <Text weight="medium" className="shrink text-sm text-brand-ink">
            {fact.value}
          </Text>
        </TwPressable>
      ) : (
        <Text weight="medium" className="text-sm">
          {fact.value}
        </Text>
      )}
    </>
  );
}
