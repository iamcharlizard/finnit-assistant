import { Field, Float, ID, Int, ObjectType } from '@nestjs/graphql';
import { InstallmentsPlanRef } from '../../../common/types/models/transaction.model';

/**
 * A card purchase moved to installments (paso a meses): the bank returns
 * the whole purchase as a credit and bills it month by month. Linking that
 * credit to its plan keeps it from counting as a payment to the card.
 */

export { InstallmentsPlanRef };

@ObjectType({
  description:
    'A purchase the credit can be the reversal of: a plan on the card, or an expense without a plan yet',
})
export class InstallmentsReversalCandidate {
  @Field({
    description:
      '`plan:<debtId>` for a purchase in installments, `purchase:<transactionId>` for an expense with no plan yet',
  })
  key: string;

  @Field(() => ID, { nullable: true, description: 'Null: no plan yet' })
  debtId?: string | null;

  @Field(() => String, { nullable: true })
  debtName?: string | null;

  @Field(() => ID, {
    nullable: true,
    description: "The purchase's expense on the card, when recorded",
  })
  purchaseTransactionId?: string | null;

  @Field(() => String, { nullable: true })
  purchaseName?: string | null;

  @Field()
  purchaseDate: Date;

  @Field(() => Float, { description: 'The whole purchase' })
  amount: number;

  @Field(() => Int, { nullable: true })
  installmentsTotal?: number | null;

  @Field({
    description:
      'Same amount (to the cent), on the purchase day or within 10 days after it',
  })
  fits: boolean;
}

@ObjectType({
  description:
    "What a card's credit can be the reversal of when a purchase moved to installments",
})
export class InstallmentsReversalOptions {
  @Field(() => ID)
  accountId: string;

  @Field(() => Float, { description: "The credit's amount" })
  amount: number;

  @Field(() => InstallmentsPlanRef, {
    nullable: true,
    description: 'The plan it is linked to now',
  })
  linked?: InstallmentsPlanRef | null;

  @Field(() => String, {
    nullable: true,
    description: 'The candidate to propose: the only one that fits',
  })
  suggestedKey?: string | null;

  @Field(() => [InstallmentsReversalCandidate], {
    description: 'Fitting first, then the most recent',
  })
  candidates: InstallmentsReversalCandidate[];
}
