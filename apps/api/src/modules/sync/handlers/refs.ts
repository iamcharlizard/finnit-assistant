import { NotFoundError } from '../../../common/exceptions/graphql-error.exception';
import type { PrismaService } from '../../../services/prisma.service';
import type { RecurringExpensesService } from '../../recurring-expenses/recurring-expenses.service';
import { toDateOnly } from '../../recurring-expenses/schedule.util';
import { VIRTUAL_ID, type SyncOp } from '../sync-op';
import { text } from './shared';

type OccurrenceDeps = {
  prisma: PrismaService;
  recurring: RecurringExpensesService;
};

/** Whether a doubtful recurring match still waits for an answer. */
export async function pendingMatch(
  prisma: PrismaService,
  userId: string,
  id: string,
): Promise<boolean> {
  const match = await prisma.recurringMatchSuggestion.findFirst({
    where: { id, userId },
    select: { status: true },
  });
  return match?.status === 'pending';
}

/**
 * The server's id of the scheduled payment a change is about. The device
 * names payments the server hadn't generated with a virtual id
 * (`v~<expense>~<day>`): it is found (generated first if needed) by its
 * expense and the date the schedule gives it.
 */
export async function occurrenceId(
  deps: OccurrenceDeps,
  userId: string,
  op: SyncOp,
): Promise<string> {
  const args = op.args ?? {};
  const id = text(args.occurrenceId ?? op.entityId ?? '');
  // A virtual id names its expense and day itself: those win over args.
  return occurrenceRef(deps, userId, id);
}

/**
 * A contact the device created offline may have matched one already on
 * the server (same name): its id then is the server's.
 */
export async function contactRef(
  prisma: PrismaService,
  userId: string,
  id: string | null | undefined,
): Promise<string | undefined> {
  if (!id) return id ?? undefined;
  const contact = await prisma.contact.findFirst({
    where: { id, userId },
    select: { id: true },
  });
  if (contact) return id;
  const created = await prisma.syncOperation.findFirst({
    where: { userId, entity: 'Contact', entityId: id, kind: 'create' },
    select: { result: true },
  });
  const realId = (created?.result as { realId?: unknown } | null)?.realId;
  return typeof realId === 'string' ? realId : id;
}

/** An occurrence id inside an input, virtual or not. */
export function occurrenceRef(
  deps: OccurrenceDeps,
  userId: string,
  id: string,
): Promise<string> {
  if (!id.startsWith(VIRTUAL_ID)) return Promise.resolve(id);
  const [expenseId, day] = id.slice(VIRTUAL_ID.length).split('~');
  return occurrenceByKey(deps, userId, expenseId ?? '', `${day}T00:00:00.000Z`);
}

async function occurrenceByKey(
  { prisma, recurring }: OccurrenceDeps,
  userId: string,
  expenseId: string,
  scheduleDate: string,
): Promise<string> {
  const date = toDateOnly(new Date(scheduleDate));
  const expense = await prisma.recurringExpense.findFirst({
    where: { id: expenseId, userId },
  });
  if (!expense || Number.isNaN(date.getTime())) {
    throw new NotFoundError('Recurring payment not found');
  }
  await recurring.syncOccurrences(expense, date, date);
  const found = await prisma.recurringOccurrence.findFirst({
    where: {
      recurringExpenseId: expense.id,
      OR: [{ originalDueDate: date }, { dueDate: date, originalDueDate: null }],
    },
    select: { id: true },
  });
  if (!found) throw new NotFoundError('Recurring payment not found');
  return found.id;
}
