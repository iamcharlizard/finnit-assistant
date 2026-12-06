import 'server-only';

import { serverGraphql } from '@/lib/api/server-graphql';
import { getLocalizer } from '@/lib/i18n/server';
import {
  CARD_PERIOD_MOVEMENTS_QUERY,
  buildCardPeriodMovements,
  periodMovementsVariables,
  periodWindow,
  type CardPeriodMovementsResult,
  type CardPeriodMovementsView,
} from '@finnit/core/accounts/card-movements';
import {
  CARD_PERIOD_QUERY,
  toCardPeriodView,
  type CardPeriodResult,
  type CardPeriodView,
} from '@finnit/core/accounts/card-period';
import { accountsHref } from '@finnit/core/accounts/href';
import {
  ACCOUNTS_QUERY,
  type AccountsResult,
} from '@finnit/core/accounts/request';
import { accountLabel } from '@finnit/core/finance/accounts';
import { fullDate, todayKey } from '@finnit/core/finance/dates';

/** One credit card cycle's page, ready to render. */
export interface CardPeriodData {
  accountId: string;
  accountLabel: string;
  /** Back to the card's "Periodos" with this cycle picked. */
  backHref: string;
  period: CardPeriodView;
  movements: CardPeriodMovementsView;
  /** "7 de diciembre de 2026": its cut-off and due date, for the notes. */
  statementDate: string;
  paymentDueDate: string;
  /** The cycle before's due date when its payments fall inside this one. */
  previousDue: string | null;
  creditCardIds: string[];
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A card's cycle by its cut-off day, its movements as its numbers count
 * them and the payments made to it (null: no such card or cycle). The same
 * data the app's cycle screen asks for.
 */
export async function loadCardPeriod(
  accountId: string,
  statementDate: string,
): Promise<CardPeriodData | null> {
  if (!DAY.test(statementDate)) return null;
  const [l, { creditCardPeriod: period }, accounts] = await Promise.all([
    getLocalizer(),
    serverGraphql<CardPeriodResult>(CARD_PERIOD_QUERY, {
      accountId,
      statementDate,
    }),
    serverGraphql<AccountsResult>(ACCOUNTS_QUERY),
  ]);
  const all = accounts.accounts.edges.map((e) => e.node);
  const account = all.find((a) => a.id === accountId);
  if (!period || !account || account.type !== 'credit') return null;

  const window = periodWindow(period, account.creditCardTerms ?? null);
  const data = await serverGraphql<CardPeriodMovementsResult>(
    CARD_PERIOD_MOVEMENTS_QUERY,
    periodMovementsVariables(accountId, window),
  );
  const today = todayKey();
  return {
    accountId,
    accountLabel: accountLabel(account),
    backHref: `${accountsHref({
      account: accountId,
      archived: false,
      focused: true,
      tab: 'movements',
    })}&period=${statementDate}`,
    period: toCardPeriodView(period, today, l),
    movements: buildCardPeriodMovements(data, { accountId, window, today }, l),
    statementDate: fullDate(window.statementDate, l.locale),
    paymentDueDate: fullDate(window.paymentDueDate, l.locale),
    previousDue:
      window.previousDue && window.previousDue >= window.periodStart
        ? fullDate(window.previousDue, l.locale)
        : null,
    creditCardIds: all
      .filter((a) => a.type === 'credit' && !a.archived)
      .map((a) => a.id),
  };
}
