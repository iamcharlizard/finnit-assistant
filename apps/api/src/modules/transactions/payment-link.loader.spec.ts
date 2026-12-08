import { TransactionPaymentLink } from '../../common/types/models/transaction.model';
import { PaymentLinkLoader, paymentLinkOf } from './payment-link.loader';
import type { PrismaService } from '../../services/prisma.service';

describe('paymentLinkOf', () => {
  it('ranks installments over a loan over a recurring payment', () => {
    expect(
      paymentLinkOf({ purchase: false, loanTypes: [], recurring: false }),
    ).toBeNull();
    expect(
      paymentLinkOf({ purchase: false, loanTypes: [], recurring: true }),
    ).toBe(TransactionPaymentLink.recurring);
    expect(
      paymentLinkOf({
        purchase: false,
        loanTypes: ['personal'],
        recurring: true,
      }),
    ).toBe(TransactionPaymentLink.loan);
    expect(
      paymentLinkOf({
        purchase: false,
        loanTypes: ['institutional', 'card_installments'],
        recurring: false,
      }),
    ).toBe(TransactionPaymentLink.installments);
    expect(
      paymentLinkOf({ purchase: true, loanTypes: [], recurring: false }),
    ).toBe(TransactionPaymentLink.installments);
  });
});

describe('PaymentLinkLoader', () => {
  it('answers a whole list with three queries', async () => {
    const prisma = {
      recurringOccurrence: {
        findMany: jest.fn().mockResolvedValue([
          { transactionId: 'spotify', recurringExpense: { debt: null } },
          {
            transactionId: 'car',
            recurringExpense: { debt: { loanType: 'institutional' } },
          },
        ]),
      },
      debtPayment: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { transactionId: 'msi', debt: { loanType: 'card_installments' } },
          ]),
      },
      debt: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ purchaseTransactionId: 'tv' }]),
      },
    };
    const loader = new PaymentLinkLoader(prisma as unknown as PrismaService);
    const request = {};
    const links = await Promise.all(
      ['spotify', 'car', 'msi', 'tv', 'plain'].map((id) =>
        loader.load(request, id),
      ),
    );
    expect(links).toEqual([
      'recurring',
      'loan',
      'installments',
      'installments',
      null,
    ]);
    expect(prisma.recurringOccurrence.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.debtPayment.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.debt.findMany).toHaveBeenCalledTimes(1);
  });
});
