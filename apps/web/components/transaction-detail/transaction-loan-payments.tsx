'use client';

import Link from 'next/link';

import type { TransactionLoanPaymentsView } from '@finnit/core/transaction-detail/view';

/**
 * What a movement paid on each loan ("Pago a Oscar"): every loan with
 * what it got, and the installments or payments it covered ("Lavadora
 * 02/06 · $458.33"), each linking to the loan.
 */
export function TransactionLoanPayments({
  payments,
}: {
  payments: TransactionLoanPaymentsView;
}) {
  return (
    <ul className="flex flex-col gap-2 sm:items-end">
      {payments.loans.map((loan) => (
        <li key={loan.debtId} className="flex flex-col gap-0.5 sm:items-end">
          <span className="flex flex-wrap items-baseline gap-x-2 sm:justify-end">
            <Link
              href={loan.href}
              className="text-brand-ink underline-offset-4 hover:underline"
            >
              {loan.name}
            </Link>
            {loan.amountLabel ? (
              <span className="tabular-nums">{loan.amountLabel}</span>
            ) : null}
          </span>
          {loan.rows.length > 0 ? (
            <ul className="flex flex-col gap-0.5 sm:items-end">
              {loan.rows.map((row) => (
                <li key={row.id}>
                  <Link
                    href={row.href}
                    className="text-xs font-normal text-on-surface-variant tabular-nums underline-offset-4 hover:underline"
                  >
                    {row.label}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
