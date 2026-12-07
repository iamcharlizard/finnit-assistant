import { Field, Float, ID, Int, ObjectType } from '@nestjs/graphql';
import { LenderItemKind } from '../../debts/dto/debt.dto';

/**
 * What a movement is linked to, for the movement's detail screen. Each is
 * resolved with its own query per movement: ask for them on `transaction(id)`,
 * not on lists.
 */
@ObjectType({ description: 'The other side of a transfer' })
export class TransferCounterpart {
  @Field(() => ID)
  transferId: string;

  @Field({
    description:
      'Made by turning an expense/income into a transfer: it can be undone',
  })
  converted: boolean;

  @Field(() => ID)
  transactionId: string;

  @Field(() => ID)
  accountId: string;

  @Field({ description: "The account's nickname, else its name" })
  accountName: string;

  @Field({ description: '"out" when this movement is the source side' })
  direction: string;

  @Field({
    description:
      'Deleting the transfer keeps the other side as an expense/income (it came from the bank or was converted); false: it is deleted too',
  })
  keptOnDelete: boolean;
}

@ObjectType({ description: 'The recurring payment a movement paid' })
export class TransactionRecurringPayment {
  @Field(() => ID)
  occurrenceId: string;

  @Field(() => ID)
  recurringExpenseId: string;

  @Field()
  name: string;

  @Field()
  dueDate: Date;
}

@ObjectType({
  description:
    "What a movement's loan payment put on one item: an installment of a debt, or a scheduled payment",
})
export class TransactionLoanPaymentItem {
  @Field(() => ID, {
    description: 'The installment id (<chargeId>#<n>) or the occurrence id',
  })
  id: string;

  @Field(() => LenderItemKind)
  kind: LenderItemKind;

  @Field({
    nullable: true,
    description:
      "What it is for: the debt's description (installments; null for a loan's first amount without one)",
  })
  description?: string;

  @Field(() => Int, {
    description: 'Installment number (0: scheduled payment)',
  })
  number: number;

  @Field(() => Int, { description: 'Of how many (0: scheduled payment)' })
  of: number;

  @Field({ nullable: true, description: 'Null: without a deadline' })
  dueDate?: Date;

  @Field(() => Float, { description: 'What this movement put on it' })
  amount: number;
}

@ObjectType({ description: 'The loan payment a movement pays' })
export class TransactionLoanPayment {
  @Field(() => ID)
  debtId: string;

  @Field()
  debtName: string;

  @Field({
    nullable: true,
    description: "The lender's name (the contact's, else the loan's)",
  })
  lenderName?: string;

  @Field(() => Float, {
    nullable: true,
    description: 'What this movement paid on the loan',
  })
  amount?: number;

  @Field(() => [TransactionLoanPaymentItem], {
    nullable: true,
    description:
      'What it paid on each installment or scheduled payment, in date order (undated last); empty for a payment on the balance only',
  })
  items?: TransactionLoanPaymentItem[];

  @Field(() => ID, {
    nullable: true,
    description: 'Its scheduled payment (null for loans without a schedule)',
  })
  occurrenceId?: string;

  @Field({ nullable: true, description: 'Due date of that scheduled payment' })
  dueDate?: Date;
}
