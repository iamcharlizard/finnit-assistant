import { versionedCall } from '../../common/sync/versioning';
import { PrismaService } from '../../services/prisma.service';
import { Resolver, Query, Mutation, Args, ID, Int } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { LoanType } from '@finnit/database';
import { DebtsService } from './debts.service';
import {
  Debt,
  CreateDebtInput,
  UpdateDebtInput,
  CreateDebtPaymentInput,
  DebtConnection,
  DebtsArgs,
  DebtSummary,
  DebtPayoffProjection,
  PayoffStrategyInput,
  DebtPayment,
  AddDebtChargeInput,
  UpdateDebtChargeInput,
  UpdateChargeInstallmentInput,
  SettleChargeInstallmentsInput,
  UpdateLoanInput,
  RecordDebtPaymentInput,
  AcceptSuggestionAsLoanInput,
  LoanPaymentCandidate,
  LoanScheduleItem,
  DebtInsights,
  DebtInsightsArgs,
  LenderPaymentItems,
  LenderPaymentResult,
  LenderReopenOptions,
  RecordLenderPaymentInput,
  ReopenLenderPaymentInput,
  ReopenLenderPaymentResult,
} from './dto/debt.dto';
import { LenderPaymentsService } from './lender-payments.service';
import { LoansService } from './loans.service';
import { ChargeScheduleService } from './charge-schedule.service';
import { LoanTrackingService } from './loan-tracking.service';
import { DebtInsightsService } from './debt-insights.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../../common/types/models/user.model';

@Resolver(() => Debt)
@UseGuards(JwtAuthGuard)
export class DebtsResolver {
  constructor(
    private readonly debtsService: DebtsService,
    private readonly loans: LoansService,
    private readonly tracking: LoanTrackingService,
    private readonly insightsService: DebtInsightsService,
    private readonly prisma: PrismaService,
    private readonly chargeSchedule: ChargeScheduleService,
    private readonly lenderPayments: LenderPaymentsService,
  ) {}

  @Query(() => LenderPaymentItems, {
    description:
      'Everything owed to a lender for one payment: all personal loans of the contact (contactId), or one loan whose lender is only a name (debtId); each loan with its open installments or scheduled payments',
  })
  async lenderPaymentItems(
    @CurrentUser() user: User,
    @Args('contactId', { type: () => ID, nullable: true }) contactId?: string,
    @Args('debtId', { type: () => ID, nullable: true }) debtId?: string,
  ): Promise<LenderPaymentItems> {
    return this.lenderPayments.items(user.id, { contactId, debtId });
  }

  @Mutation(() => LenderPaymentResult, {
    description:
      'Pays a lender from an account: one expense movement split over the chosen items (date order, undated last), what is left to receiverId; nothing chosen = a free payment, oldest first. With transactionId an expense already recorded is the payment (its amount, account and date). Errors: LENDER_PAYMENT_SPLIT (extensions.reason: needsReceiver, receiverOverflow, invalidReceiver, invalidItem; extensions.leftover), DEBT_OVERPAYMENT, NOT_FOUND, VALIDATION_ERROR',
  })
  async recordLenderPayment(
    @CurrentUser() user: User,
    @Args('input') input: RecordLenderPaymentInput,
  ): Promise<LenderPaymentResult> {
    return this.lenderPayments.record(user.id, input);
  }

  @Query(() => LenderReopenOptions, {
    description:
      "Reopening a personal loan's payment (installment id or occurrence id): the money it frees and the person's other open items that can receive it",
  })
  async lenderReopenOptions(
    @CurrentUser() user: User,
    @Args('itemId', { type: () => ID }) itemId: string,
  ): Promise<LenderReopenOptions> {
    return this.lenderPayments.reopenOptions(user.id, itemId);
  }

  @Mutation(() => ReopenLenderPaymentResult, {
    description:
      "Reopens a personal loan's payment (an installment, or a scheduled payment and its date's installments) and moves its money to the person's other open items: itemIds then receiverId, only receiverId, or oldest first when neither. The movement and what is owed in total stay. Errors: LENDER_PAYMENT_SPLIT (extensions.reason: needsReceiver, receiverOverflow, invalidReceiver, invalidItem, nothingToReceive; extensions.leftover), NOT_FOUND, VALIDATION_ERROR",
  })
  async reopenLenderPayment(
    @CurrentUser() user: User,
    @Args('input') input: ReopenLenderPaymentInput,
  ): Promise<ReopenLenderPaymentResult> {
    return this.lenderPayments.reopen(user.id, input);
  }

  @Query(() => DebtInsights, {
    description:
      'Debt by type, payments per month (historical apart), projected balance and what is due soon',
  })
  async debtInsights(
    @CurrentUser() user: User,
    @Args() args: DebtInsightsArgs,
  ): Promise<DebtInsights> {
    return this.insightsService.insights(user.id, args);
  }

  @Query(() => [Debt], {
    description:
      'Purchase financing or personal loans still owed with the same lender (institution ignoring accents and case, or contact): where a new purchase or amount could join',
  })
  async loanMergeCandidates(
    @CurrentUser() user: User,
    @Args('loanType', { type: () => LoanType }) loanType: LoanType,
    @Args('lenderName', { nullable: true }) lenderName?: string,
    @Args('lenderContactId', { type: () => ID, nullable: true })
    lenderContactId?: string,
  ): Promise<Debt[]> {
    return this.loans.mergeCandidates(user.id, {
      loanType,
      lenderName,
      lenderContactId,
    });
  }

  @Query(() => [LoanScheduleItem], {
    description:
      'Every payment of a loan by date: paid (historical included), open and projected until it is paid off',
  })
  async loanSchedule(
    @CurrentUser() user: User,
    @Args('debtId', { type: () => ID }) debtId: string,
  ): Promise<LoanScheduleItem[]> {
    return this.tracking.schedule(user.id, debtId);
  }

  @Query(() => [LoanPaymentCandidate], {
    description:
      'Bank movements that look like open payments of a loan; confirm them with confirmLoanPayment',
  })
  async loanPaymentCandidates(
    @CurrentUser() user: User,
    @Args('debtId', { type: () => ID }) debtId: string,
  ): Promise<LoanPaymentCandidate[]> {
    return this.tracking.paymentCandidates(user.id, debtId);
  }

  @Mutation(() => Debt, {
    description:
      'Links a movement to an open payment of a loan; its merchant becomes the loan pattern for later syncs',
  })
  async confirmLoanPayment(
    @CurrentUser() user: User,
    @Args('occurrenceId', { type: () => ID }) occurrenceId: string,
    @Args('transactionId', { type: () => ID }) transactionId: string,
  ): Promise<Debt> {
    return this.tracking.confirmPayment(user.id, occurrenceId, transactionId);
  }

  @Query(() => DebtConnection)
  async debts(
    @CurrentUser() user: User,
    @Args() args: DebtsArgs,
  ): Promise<DebtConnection> {
    return this.debtsService.findMany(user.id, args);
  }

  @Query(() => Debt)
  async debt(@CurrentUser() user: User, @Args('id') id: string): Promise<Debt> {
    return this.debtsService.findById(id, user.id);
  }

  @Query(() => DebtSummary)
  async debtSummary(@CurrentUser() user: User): Promise<DebtSummary> {
    return this.debtsService.getDebtSummary(user.id);
  }

  @Query(() => [DebtPayoffProjection])
  async payoffStrategy(
    @CurrentUser() user: User,
    @Args('input') input: PayoffStrategyInput,
  ): Promise<DebtPayoffProjection[]> {
    return this.debtsService.calculatePayoffStrategy(user.id, input);
  }

  @Mutation(() => Debt, {
    description:
      'Creates a debt; with a loanType, a loan with its terms, payment schedule and payments already made',
  })
  async createDebt(
    @CurrentUser() user: User,
    @Args('input') input: CreateDebtInput,
  ): Promise<Debt> {
    return input.loanType
      ? this.loans.create(user.id, input)
      : this.debtsService.create(user.id, input);
  }

  @Mutation(() => Debt, {
    description:
      'Turns a recurring suggestion into a loan: its detected charges become paid installments',
  })
  async acceptRecurringSuggestionAsLoan(
    @CurrentUser() user: User,
    @Args('fingerprint', { type: () => ID }) fingerprint: string,
    @Args('input') input: AcceptSuggestionAsLoanInput,
  ): Promise<Debt> {
    return this.loans.acceptSuggestion(user.id, fingerprint, input);
  }

  @Mutation(() => Debt, {
    description:
      'Edits a loan: name, lender, amount, number of payments, date, fees and purpose; recomputes its terms and open payments',
  })
  async updateLoan(
    @CurrentUser() user: User,
    @Args('id', { type: () => ID }) id: string,
    @Args('input') input: UpdateLoanInput,
    @Args('expectedVersion', {
      type: () => Int,
      nullable: true,
      description:
        'The version the client saw; refused with STALE_VERSION when it changed',
    })
    expectedVersion?: number | null,
  ): Promise<Debt> {
    return versionedCall(
      this.prisma,
      'Debt',
      id,
      user.id,
      expectedVersion,
      () => this.loans.update(user.id, id, input),
    );
  }

  @Mutation(() => Debt, {
    description:
      'Adds money to a loan: another personal loan or a financed purchase',
  })
  async addDebtCharge(
    @CurrentUser() user: User,
    @Args('input') input: AddDebtChargeInput,
  ): Promise<Debt> {
    return this.loans.addCharge(user.id, input);
  }

  @Mutation(() => Debt, {
    description:
      'Edits money added to a loan; its installments and deposit follow it',
  })
  async updateDebtCharge(
    @CurrentUser() user: User,
    @Args('id', { type: () => ID }) id: string,
    @Args('input') input: UpdateDebtChargeInput,
    @Args('expectedVersion', {
      type: () => Int,
      nullable: true,
      description:
        'The version the client saw; refused with STALE_VERSION when it changed',
    })
    expectedVersion?: number | null,
  ): Promise<Debt> {
    return versionedCall(
      this.prisma,
      'DebtCharge',
      id,
      user.id,
      expectedVersion,
      () => this.loans.updateCharge(user.id, id, input),
    );
  }

  @Mutation(() => Debt, {
    description:
      "Changes one open installment of a financed purchase: another of the loan's due dates and/or another amount (optionally moving the next ones too)",
  })
  async updateChargeInstallment(
    @CurrentUser() user: User,
    @Args('input') input: UpdateChargeInstallmentInput,
    @Args('expectedVersion', {
      type: () => Int,
      nullable: true,
      description:
        'The version the client saw; refused with STALE_VERSION when it changed',
    })
    expectedVersion?: number | null,
  ): Promise<Debt> {
    return versionedCall(
      this.prisma,
      'DebtChargeInstallment',
      input.id,
      user.id,
      expectedVersion,
      () => this.chargeSchedule.updateInstallment(user.id, input),
    );
  }

  @Mutation(() => Debt, {
    description:
      "When a purchase's installments don't add up to its total: makes the total their sum, or spreads the difference over the open ones",
  })
  async settleChargeInstallments(
    @CurrentUser() user: User,
    @Args('input') input: SettleChargeInstallmentsInput,
    @Args('expectedVersion', {
      type: () => Int,
      nullable: true,
      description:
        "The charge's version the client saw; refused with STALE_VERSION when it changed",
    })
    expectedVersion?: number | null,
  ): Promise<Debt> {
    return versionedCall(
      this.prisma,
      'DebtCharge',
      input.chargeId,
      user.id,
      expectedVersion,
      () => this.chargeSchedule.settle(user.id, input),
    );
  }

  @Mutation(() => Debt)
  async deleteDebtCharge(
    @CurrentUser() user: User,
    @Args('id', { type: () => ID }) id: string,
    @Args('expectedVersion', {
      type: () => Int,
      nullable: true,
      description:
        'The version the client saw; refused with STALE_VERSION when it changed',
    })
    expectedVersion?: number | null,
  ): Promise<Debt> {
    return versionedCall(
      this.prisma,
      'DebtCharge',
      id,
      user.id,
      expectedVersion,
      () => this.loans.deleteCharge(user.id, id),
    );
  }

  @Mutation(() => Debt, {
    description:
      'Pays a debt from an account: creates the expense movement and links it',
  })
  async recordDebtPayment(
    @CurrentUser() user: User,
    @Args('input') input: RecordDebtPaymentInput,
  ): Promise<Debt> {
    return this.loans.recordPayment(user.id, input);
  }

  @Mutation(() => Debt, {
    description:
      'Moves an open scheduled payment of a loan to another day (it keeps its schedule date)',
  })
  async rescheduleLoanPayment(
    @CurrentUser() user: User,
    @Args('occurrenceId', { type: () => ID }) occurrenceId: string,
    @Args('dueDate') dueDate: Date,
  ): Promise<Debt> {
    return this.loans.reschedulePayment(user.id, occurrenceId, dueDate);
  }

  @Mutation(() => Boolean, {
    description: 'Deletes a historical payment (one without a movement)',
  })
  async deleteHistoricalDebtPayment(
    @CurrentUser() user: User,
    @Args('id', { type: () => ID }) id: string,
  ): Promise<boolean> {
    return this.debtsService.deleteHistoricalPayment(id, user.id);
  }

  @Mutation(() => Debt)
  async updateDebt(
    @CurrentUser() user: User,
    @Args('id') id: string,
    @Args('input') input: UpdateDebtInput,
    @Args('expectedVersion', {
      type: () => Int,
      nullable: true,
      description:
        'The version the client saw; refused with STALE_VERSION when it changed',
    })
    expectedVersion?: number | null,
  ): Promise<Debt> {
    return versionedCall(
      this.prisma,
      'Debt',
      id,
      user.id,
      expectedVersion,
      () => this.debtsService.update(id, user.id, input),
    );
  }

  @Mutation(() => Boolean)
  async deleteDebt(
    @CurrentUser() user: User,
    @Args('id') id: string,
    @Args('expectedVersion', {
      type: () => Int,
      nullable: true,
      description:
        'The version the client saw; refused with STALE_VERSION when it changed',
    })
    expectedVersion?: number | null,
  ): Promise<boolean> {
    return versionedCall(
      this.prisma,
      'Debt',
      id,
      user.id,
      expectedVersion,
      () => this.debtsService.delete(id, user.id),
    );
  }

  @Mutation(() => DebtPayment)
  async createDebtPayment(
    @CurrentUser() user: User,
    @Args('input') input: CreateDebtPaymentInput,
  ): Promise<DebtPayment> {
    return this.debtsService.createPayment(user.id, input);
  }
}
