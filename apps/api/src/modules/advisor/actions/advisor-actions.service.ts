import { Injectable, Logger } from '@nestjs/common';
import { AdvisorActionStatus, CategoryKind, Prisma } from '@finnit/database';
import {
  ADVISOR_ACTION_TYPES,
  type ActionBlock,
  type AdvisorActionType,
  type AdvisorBlock,
} from '@finnit/rules/advisor-blocks';
import { addMonthsTo, cents } from '@finnit/rules/advisor-math';
import { monthlyEquivalent } from '@finnit/rules/schedule';
import { PrismaService } from '../../../services/prisma.service';
import {
  DeletedRowError,
  NotFoundError,
  StaleVersionError,
} from '../../../common/exceptions/graphql-error.exception';
import { versionedCall } from '../../../common/sync/versioning';
import { visibleCategoryWhere } from '../../categories/category-scope';
import { loadCategoryI18n } from '../../categories/category-names';
import { RecurringExpensesService } from '../../recurring-expenses/recurring-expenses.service';
import { RecurringEssentialsService } from '../../recurring-expenses/essentials/recurring-essentials.service';
import { ESSENTIAL_QUESTIONS } from '../../recurring-expenses/essentials/recurring-essentials';
import { BudgetsService } from '../../budgets/budgets.service';
import { GoalsService } from '../../goals/goals.service';
import {
  SAVINGS_TARGET_MAX,
  SAVINGS_TARGET_MIN,
  SpendingPlanService,
} from '../../financial-health/spending-plan.service';
import { ToolInputError } from '../facts';
import { safeName } from '../guardrails';
import {
  ADVISOR_ACTION_DETAIL_KEYS,
  ADVISOR_ACTION_SUMMARY_KEYS,
  ADVISOR_VALUE_KEYS,
} from '../labels';
import { essentialKeyOf } from '../questions';
import {
  count,
  day,
  dayOf,
  key,
  money,
  percent,
  text,
  textValue,
} from '../tools/common';
import {
  oneOf,
  optionalDay,
  optionalString,
  requiredNumber,
  requiredString,
} from '../tools/input';
import type { ToolContext } from '../tools/tool.types';

/** How long a proposal can be confirmed. */
export const ACTION_TTL_MS = 24 * 60 * 60 * 1000;

/** What a confirmed action runs with (validated, real ids). */
export type ActionPayload =
  | { type: 'pause_recurring' | 'resume_recurring'; recurringId: string }
  | { type: 'end_recurring'; recurringId: string; endDate: string }
  | {
      type: 'create_budget';
      categoryId: string;
      capAmount: number;
      year: number;
      month: number;
      currency: string;
      budgetId: string | null;
    }
  | { type: 'add_goal_contribution'; goalId: string; amount: number }
  | {
      type: 'save_essentials_answers';
      answers: { question: string; answer: string }[];
    }
  /** null: back to the suggested rate. */
  | { type: 'set_savings_target'; targetPct: number | null };

export interface ActionDecision {
  id: string;
  status: AdvisorActionStatus;
  block: ActionBlock;
}

interface Proposal {
  payload: ActionPayload;
  summary: ActionBlock['summary'];
  details: ActionBlock['details'];
  targetId: string | null;
  targetVersion: number | null;
}

type Failure = 'stale' | 'not_found' | 'invalid';

/**
 * Changes the advisor proposes and the user confirms: a strict validator
 * per type, ownership, the card's text built here (never by the model),
 * the target row's version kept so a confirmation never overwrites a newer
 * edit, and an atomic claim so a double tap runs it once.
 */
@Injectable()
export class AdvisorActionsService {
  private readonly logger = new Logger(AdvisorActionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly recurring: RecurringExpensesService,
    private readonly essentials: RecurringEssentialsService,
    private readonly budgets: BudgetsService,
    private readonly goals: GoalsService,
    private readonly plans: SpendingPlanService,
  ) {}

  /** Validates a proposal from the model, stores it and returns its card. */
  async propose(
    ctx: ToolContext,
    input: Record<string, unknown>,
    currency: string,
    now = new Date(),
  ): Promise<ActionBlock> {
    const type = oneOf(input, 'type', ADVISOR_ACTION_TYPES);
    const proposal = await this.validate(ctx, type, input, currency);
    const expiresAt = new Date(now.getTime() + ACTION_TTL_MS);
    const blockId = ctx.facts.blockId();
    const row = await this.prisma.advisorAction.create({
      data: {
        userId: ctx.userId,
        conversationId: ctx.conversationId,
        messageId: ctx.messageId,
        type,
        payload: proposal.payload,
        preview: {},
        targetId: proposal.targetId,
        targetVersion: proposal.targetVersion,
        expiresAt,
      },
    });
    const block: ActionBlock = {
      id: blockId,
      kind: 'action',
      actionId: row.id,
      type,
      summary: proposal.summary,
      details: proposal.details,
      status: 'proposed',
      expiresAt: expiresAt.toISOString(),
    };
    await this.prisma.advisorAction.update({
      where: { id: row.id },
      data: { preview: block as unknown as Prisma.InputJsonValue },
    });
    return block;
  }

  private async validate(
    ctx: ToolContext,
    type: AdvisorActionType,
    input: Record<string, unknown>,
    currency: string,
  ): Promise<Proposal> {
    switch (type) {
      case 'pause_recurring':
      case 'resume_recurring':
      case 'end_recurring':
        return this.recurringProposal(ctx, type, input);
      case 'create_budget':
        return this.budgetProposal(ctx, input, currency);
      case 'add_goal_contribution':
        return this.goalProposal(ctx, input);
      case 'save_essentials_answers':
        return this.essentialsProposal(ctx);
      case 'set_savings_target':
        return this.savingsTargetProposal(ctx, input);
    }
  }

  private async recurringProposal(
    ctx: ToolContext,
    type: 'pause_recurring' | 'resume_recurring' | 'end_recurring',
    input: Record<string, unknown>,
  ): Promise<Proposal> {
    const id = ctx.refs.resolve(requiredString(input, 'recurringRef'), 'r');
    const row = await this.prisma.recurringExpense.findFirst({
      where: { id, userId: ctx.userId },
      select: {
        id: true,
        name: true,
        active: true,
        version: true,
        amount: true,
        frequency: true,
        interval: true,
        currency: true,
        debtId: true,
        startDate: true,
        nextDueDate: true,
      },
    });
    if (!row)
      throw new ToolInputError('That recurring expense no longer exists');
    if (row.debtId) {
      throw new ToolInputError(
        'Loan payments are changed from the debt, not here',
      );
    }
    if (type === 'pause_recurring' && !row.active) {
      throw new ToolInputError('It is already paused');
    }
    if (type === 'resume_recurring' && row.active) {
      throw new ToolInputError('It is already active');
    }
    const monthly = cents(
      monthlyEquivalent(Number(row.amount), row.frequency, row.interval),
    );
    const name = safeName(row.name, '—');
    const details: ActionBlock['details'] = [
      {
        label: key(ADVISOR_ACTION_DETAIL_KEYS.name),
        value: textValue(text(name)),
      },
    ];
    let payload: ActionPayload;
    if (type === 'end_recurring') {
      const endDate = optionalDay(input, 'endDate') ?? ctx.today;
      if (endDate < ctx.today)
        throw new ToolInputError('endDate must be today or later');
      if (endDate < dayOf(row.startDate)) {
        throw new ToolInputError('endDate must be after its start date');
      }
      payload = { type, recurringId: row.id, endDate };
      details.push({
        label: key(ADVISOR_ACTION_DETAIL_KEYS.endDate),
        value: day(endDate),
      });
    } else {
      payload = { type, recurringId: row.id };
    }
    if (type !== 'resume_recurring') {
      details.push(
        {
          label: key(ADVISOR_ACTION_DETAIL_KEYS.monthlySaving),
          value: money(monthly, row.currency),
        },
        {
          label: key(ADVISOR_ACTION_DETAIL_KEYS.yearlySaving),
          value: money(monthly * 12, row.currency),
        },
      );
    } else {
      details.push({
        label: key(ADVISOR_ACTION_DETAIL_KEYS.amount),
        value: money(Number(row.amount), row.currency),
      });
    }
    return {
      payload,
      summary: key(ADVISOR_ACTION_SUMMARY_KEYS[type], { name }),
      details,
      targetId: row.id,
      targetVersion: row.version,
    };
  }

  private async budgetProposal(
    ctx: ToolContext,
    input: Record<string, unknown>,
    currency: string,
  ): Promise<Proposal> {
    const categoryId = ctx.refs.resolve(
      requiredString(input, 'categoryRef'),
      'k',
    );
    const capAmount = cents(
      requiredNumber(input, 'amount', { min: 1, max: 100_000_000 }),
    );
    const monthKey = optionalString(input, 'month') ?? ctx.today.slice(0, 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) {
      throw new ToolInputError('month must be YYYY-MM');
    }
    const current = ctx.today.slice(0, 7);
    if (monthKey < current || monthKey > addMonthsTo(current, 12)) {
      throw new ToolInputError(
        'month must be this month or one of the next 12',
      );
    }
    const category = await this.prisma.category.findFirst({
      where: {
        id: categoryId,
        kind: CategoryKind.expense,
        ...visibleCategoryWhere(ctx.userId),
      },
      select: { id: true },
    });
    if (!category) throw new ToolInputError('That category is not available');
    const [year, month] = monthKey.split('-').map(Number);
    const budget = await this.prisma.budget.findFirst({
      where: { userId: ctx.userId, year, month },
      select: { id: true, version: true, currency: true },
    });
    const names = await loadCategoryI18n(this.prisma, [categoryId], ctx.locale);
    const name = safeName(names.get(categoryId)?.name, '—');
    const cur = budget?.currency ?? currency;
    return {
      payload: {
        type: 'create_budget',
        categoryId,
        capAmount,
        year,
        month,
        currency: cur,
        budgetId: budget?.id ?? null,
      },
      summary: key(ADVISOR_ACTION_SUMMARY_KEYS.create_budget, {
        category: name,
      }),
      details: [
        {
          label: key(ADVISOR_ACTION_DETAIL_KEYS.category),
          value: textValue(text(name)),
        },
        {
          label: key(ADVISOR_ACTION_DETAIL_KEYS.amount),
          value: money(capAmount, cur),
        },
        { label: key(ADVISOR_ACTION_DETAIL_KEYS.period), value: day(monthKey) },
      ],
      targetId: budget?.id ?? null,
      targetVersion: budget?.version ?? null,
    };
  }

  private async goalProposal(
    ctx: ToolContext,
    input: Record<string, unknown>,
  ): Promise<Proposal> {
    const goalId = ctx.refs.resolve(requiredString(input, 'goalRef'), 'g');
    const amount = cents(
      requiredNumber(input, 'amount', { min: 0.01, max: 100_000_000 }),
    );
    const goal = await this.prisma.goal.findFirst({
      where: { id: goalId, userId: ctx.userId },
      select: {
        id: true,
        name: true,
        version: true,
        currency: true,
        targetAmount: true,
        currentAmount: true,
      },
    });
    if (!goal) throw new ToolInputError('That goal no longer exists');
    if (Number(goal.currentAmount) >= Number(goal.targetAmount)) {
      throw new ToolInputError('That goal is already reached');
    }
    const name = safeName(goal.name, '—');
    return {
      payload: { type: 'add_goal_contribution', goalId, amount },
      summary: key(ADVISOR_ACTION_SUMMARY_KEYS.add_goal_contribution, {
        goal: name,
      }),
      details: [
        {
          label: key(ADVISOR_ACTION_DETAIL_KEYS.goal),
          value: textValue(text(name)),
        },
        {
          label: key(ADVISOR_ACTION_DETAIL_KEYS.amount),
          value: money(amount, goal.currency),
        },
      ],
      targetId: goal.id,
      targetVersion: goal.version,
    };
  }

  private async essentialsProposal(ctx: ToolContext): Promise<Proposal> {
    const profile = await this.essentials.profile(ctx.userId);
    const merged: Record<string, string> = {};
    for (const a of profile?.answers ?? []) merged[a.question] = a.answer;
    for (const [questionId, options] of ctx.answers) {
      const k = essentialKeyOf(questionId);
      if (k && options[0]) merged[k] = options[0];
    }
    const keys = Object.keys(ESSENTIAL_QUESTIONS);
    const missing = keys.filter((k) => !merged[k]);
    if (missing.length) {
      throw new ToolInputError(
        `Ask these first with ask_user: ${missing.map((k) => `essentials.${k}`).join(', ')}`,
      );
    }
    return {
      payload: {
        type: 'save_essentials_answers',
        answers: keys.map((k) => ({ question: k, answer: merged[k] })),
      },
      summary: key(ADVISOR_ACTION_SUMMARY_KEYS.save_essentials_answers),
      details: [
        {
          label: key(ADVISOR_ACTION_DETAIL_KEYS.answers),
          value: count(keys.length),
        },
      ],
      // The profile is saved whole (and its expenses classified again).
      targetId: null,
      targetVersion: null,
    };
  }

  private async savingsTargetProposal(
    ctx: ToolContext,
    input: Record<string, unknown>,
  ): Promise<Proposal> {
    const clear = input.clearTarget === true;
    const raw = input.targetPct;
    if (!clear && (raw === undefined || raw === null)) {
      throw new ToolInputError(
        'Give targetPct (whole %, 1-80) or clearTarget: true',
      );
    }
    let targetPct: number | null = null;
    if (!clear) {
      const pct = typeof raw === 'string' ? Number(raw) : raw;
      if (
        typeof pct !== 'number' ||
        !Number.isInteger(pct) ||
        pct < SAVINGS_TARGET_MIN ||
        pct > SAVINGS_TARGET_MAX
      ) {
        throw new ToolInputError(
          `targetPct must be a whole number from ${SAVINGS_TARGET_MIN} to ${SAVINGS_TARGET_MAX}`,
        );
      }
      targetPct = pct;
    }
    const current = await this.plans.savingsTarget(ctx.userId);
    if (current === targetPct) {
      throw new ToolInputError(
        targetPct === null
          ? 'There is no savings target to clear'
          : 'That is already the savings target',
      );
    }
    const none = textValue(key(ADVISOR_VALUE_KEYS.none));
    return {
      payload: { type: 'set_savings_target', targetPct },
      summary:
        targetPct === null
          ? key(ADVISOR_ACTION_SUMMARY_KEYS.clear_savings_target)
          : key(ADVISOR_ACTION_SUMMARY_KEYS.set_savings_target, {
              pct: targetPct,
            }),
      details: [
        {
          label: key(ADVISOR_ACTION_DETAIL_KEYS.previousTarget),
          value: current === null ? none : percent(current),
        },
        {
          label: key(ADVISOR_ACTION_DETAIL_KEYS.savingsTarget),
          value: targetPct === null ? none : percent(targetPct),
        },
      ],
      targetId: null,
      targetVersion: null,
    };
  }

  async confirm(
    userId: string,
    id: string,
    now = new Date(),
  ): Promise<ActionDecision> {
    const claimed = await this.prisma.advisorAction.updateMany({
      where: {
        id,
        userId,
        status: AdvisorActionStatus.proposed,
        expiresAt: { gt: now },
      },
      data: { status: AdvisorActionStatus.confirmed, decidedAt: now },
    });
    const row = await this.owned(userId, id);
    if (claimed.count === 0) return this.settled(row, now);

    let status: AdvisorActionStatus = AdvisorActionStatus.confirmed;
    let failure: Failure | undefined;
    let result: Prisma.InputJsonValue = { ok: true };
    try {
      await this.execute(
        userId,
        row.payload as unknown as ActionPayload,
        row.targetVersion,
        now,
      );
    } catch (error) {
      status = AdvisorActionStatus.failed;
      failure = failureOf(error);
      result = { ok: false, failure, message: (error as Error).message };
      if (failure === 'invalid') {
        this.logger.warn(
          `Advisor action ${id} failed: ${(error as Error).message}`,
        );
      }
    }
    const block = {
      ...(row.preview as unknown as ActionBlock),
      status,
      ...(failure ? { failure } : {}),
    };
    await this.store(row, status, block, result);
    return { id, status, block };
  }

  async reject(
    userId: string,
    id: string,
    now = new Date(),
  ): Promise<ActionDecision> {
    const claimed = await this.prisma.advisorAction.updateMany({
      where: {
        id,
        userId,
        status: AdvisorActionStatus.proposed,
        expiresAt: { gt: now },
      },
      data: { status: AdvisorActionStatus.rejected, decidedAt: now },
    });
    const row = await this.owned(userId, id);
    if (claimed.count === 0) return this.settled(row, now);
    const block = {
      ...(row.preview as unknown as ActionBlock),
      status: 'rejected' as const,
    };
    await this.store(row, AdvisorActionStatus.rejected, block, null);
    return { id, status: AdvisorActionStatus.rejected, block };
  }

  private async owned(userId: string, id: string) {
    const row = await this.prisma.advisorAction.findFirst({
      where: { id, userId },
    });
    if (!row) throw new NotFoundError('Action not found');
    return row;
  }

  /** Already decided (or expired): its current card, without running anything. */
  private async settled(
    row: Awaited<ReturnType<AdvisorActionsService['owned']>>,
    now: Date,
  ): Promise<ActionDecision> {
    let status = row.status;
    if (status === AdvisorActionStatus.proposed && row.expiresAt <= now) {
      await this.prisma.advisorAction.updateMany({
        where: { id: row.id, status: AdvisorActionStatus.proposed },
        data: { status: AdvisorActionStatus.expired, decidedAt: now },
      });
      status = AdvisorActionStatus.expired;
      const block = { ...(row.preview as unknown as ActionBlock), status };
      await this.store(row, status, block, null, false);
      return { id: row.id, status, block };
    }
    const preview = row.preview as unknown as ActionBlock;
    const result = row.result as { failure?: Failure } | null;
    return {
      id: row.id,
      status,
      block: {
        ...preview,
        status,
        ...(result?.failure ? { failure: result.failure } : {}),
      },
    };
  }

  /** Saves the decision and updates the card inside its message. */
  private async store(
    row: { id: string; messageId: string | null },
    status: AdvisorActionStatus,
    block: ActionBlock,
    result: Prisma.InputJsonValue | null,
    setStatus = true,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.advisorAction.update({
        where: { id: row.id },
        data: {
          ...(setStatus ? { status } : {}),
          preview: block as unknown as Prisma.InputJsonValue,
          ...(result !== null ? { result } : {}),
        },
      });
      if (!row.messageId) return;
      const message = await tx.advisorMessage.findUnique({
        where: { id: row.messageId },
        select: { blocks: true },
      });
      if (!Array.isArray(message?.blocks)) return;
      const blocks = (message.blocks as unknown as AdvisorBlock[]).map((b) =>
        b.kind === 'action' && b.actionId === row.id ? block : b,
      );
      await tx.advisorMessage.update({
        where: { id: row.messageId },
        data: { blocks: blocks as unknown as Prisma.InputJsonValue },
      });
    });
  }

  private async execute(
    userId: string,
    payload: ActionPayload,
    version: number | null,
    now: Date,
  ): Promise<void> {
    switch (payload.type) {
      case 'pause_recurring':
      case 'resume_recurring':
        await versionedCall(
          this.prisma,
          'RecurringExpense',
          payload.recurringId,
          userId,
          version,
          () =>
            this.recurring.update(payload.recurringId, userId, {
              active: payload.type === 'resume_recurring',
            }),
        );
        return;
      case 'end_recurring':
        await versionedCall(
          this.prisma,
          'RecurringExpense',
          payload.recurringId,
          userId,
          version,
          () =>
            this.recurring.update(payload.recurringId, userId, {
              endDate: new Date(`${payload.endDate}T00:00:00.000Z`),
            }),
        );
        return;
      case 'create_budget': {
        if (!payload.budgetId) {
          await this.budgets.create(userId, {
            year: payload.year,
            month: payload.month,
            currency: payload.currency,
            categories: [
              { categoryId: payload.categoryId, capAmount: payload.capAmount },
            ],
          });
          return;
        }
        const budgetId = payload.budgetId;
        await versionedCall(
          this.prisma,
          'Budget',
          budgetId,
          userId,
          version,
          async () => {
            const budget = await this.budgets.findById(budgetId, userId);
            const caps = (budget.categories ?? [])
              .filter((c) => c.categoryId !== payload.categoryId)
              .map((c) => ({
                categoryId: c.categoryId,
                capAmount: Number(c.capAmount),
              }));
            caps.push({
              categoryId: payload.categoryId,
              capAmount: payload.capAmount,
            });
            return this.budgets.update(budgetId, userId, { categories: caps });
          },
        );
        return;
      }
      case 'add_goal_contribution':
        await versionedCall(
          this.prisma,
          'Goal',
          payload.goalId,
          userId,
          version,
          () =>
            this.goals.addContribution(userId, {
              goalId: payload.goalId,
              amount: payload.amount,
              date: now,
            }),
        );
        return;
      case 'save_essentials_answers':
        await this.essentials.saveProfile(userId, payload.answers);
        return;
      case 'set_savings_target':
        await this.plans.setSavingsTarget(userId, payload.targetPct);
        return;
    }
  }
}

function failureOf(error: unknown): Failure {
  if (error instanceof StaleVersionError || error instanceof DeletedRowError)
    return 'stale';
  if (error instanceof NotFoundError) return 'not_found';
  return 'invalid';
}
