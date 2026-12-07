import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../../common/types/models/user.model';
import { Debt } from './dto/debt.dto';
import { InstallmentsReversalOptions } from './dto/installments-reversal.dto';
import { InstallmentsReversalService } from './installments-reversal.service';

@Resolver()
@UseGuards(JwtAuthGuard)
export class InstallmentsReversalResolver {
  constructor(private readonly reversals: InstallmentsReversalService) {}

  @Query(() => InstallmentsReversalOptions, {
    description:
      "Purchases a card's credit can be the reversal of, when the bank moved one to installments (paso a meses)",
  })
  async installmentsReversalOptions(
    @CurrentUser() user: User,
    @Args('transactionId', { type: () => ID }) transactionId: string,
  ): Promise<InstallmentsReversalOptions> {
    return this.reversals.options(user.id, transactionId);
  }

  @Mutation(() => Debt, {
    description:
      "Links a card's credit as the bank's reversal of a purchase in installments (and, for a plan without one, its purchase): it stops counting as a card payment, the purchase leaves the totals and each installment links to its charge",
  })
  async linkInstallmentsReversal(
    @CurrentUser() user: User,
    @Args('debtId', { type: () => ID }) debtId: string,
    @Args('transactionId', { type: () => ID }) transactionId: string,
    @Args('purchaseTransactionId', { type: () => ID, nullable: true })
    purchaseTransactionId?: string,
  ): Promise<Debt> {
    return this.reversals.link(
      user.id,
      debtId,
      transactionId,
      purchaseTransactionId,
    );
  }

  @Mutation(() => Debt, {
    description:
      "Unlinks a purchase in installments' reversal: the credit counts as a card payment again (installment links stay)",
  })
  async unlinkInstallmentsReversal(
    @CurrentUser() user: User,
    @Args('debtId', { type: () => ID }) debtId: string,
  ): Promise<Debt> {
    return this.reversals.unlink(user.id, debtId);
  }
}
