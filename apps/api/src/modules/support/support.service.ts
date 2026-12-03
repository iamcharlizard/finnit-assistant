import { Injectable, Logger } from '@nestjs/common';
import {
  NotificationType,
  Prisma,
  SupportTopic,
  UserRole,
  type SupportRequest as SupportRow,
} from '@finnit/database';
import { PrismaService } from '../../services/prisma.service';
import {
  NotFoundError,
  ValidationError,
} from '../../common/exceptions/graphql-error.exception';
import { KeysetPage } from '../../common/utils/keyset-pagination.util';
import { isAppLocale } from '../translation/locale';
import {
  CreateSupportRequestInput,
  CreateSupportRequestResult,
  SUPPORT_EMAIL_MAX,
  SUPPORT_MESSAGE_MAX,
  SUPPORT_NAME_MAX,
  SUPPORT_NOTE_MAX,
  SupportRequest,
  SupportRequestConnection,
  SupportRequestsArgs,
  UpdateSupportRequestInput,
} from './dto/support.dto';
import { SUPPORT_ENTITY, supportNoticeTexts } from './support-notice';

// Deliberately simple: one @, something before it and a dotted domain.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOPICS = new Set<string>(Object.values(SupportTopic));

function toModel(row: SupportRow): SupportRequest {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    topic: row.topic,
    message: row.message,
    status: row.status,
    internalNote: row.internalNote ?? undefined,
    userId: row.userId ?? undefined,
    locale: row.locale ?? undefined,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Collapses runs of spaces in a one-line field. */
function oneLine(value: string | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

@Injectable()
export class SupportService {
  private readonly logger = new Logger(SupportService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Stores a message from the public support page and tells every admin.
   * The answer is the same whoever writes (it never says whether the email
   * belongs to a user).
   */
  async create(
    input: CreateSupportRequestInput,
  ): Promise<CreateSupportRequestResult> {
    const name = oneLine(input.name);
    const email = input.email?.trim().toLowerCase() ?? '';
    const message = (input.message ?? '').trim();
    if (!name || name.length > SUPPORT_NAME_MAX) {
      throw new ValidationError('Enter your name');
    }
    if (email.length > SUPPORT_EMAIL_MAX || !EMAIL.test(email)) {
      throw new ValidationError('Enter a valid email');
    }
    if (!TOPICS.has(input.topic)) {
      throw new ValidationError('Choose a topic');
    }
    if (!message || message.length > SUPPORT_MESSAGE_MAX) {
      throw new ValidationError(
        `Write a message of up to ${SUPPORT_MESSAGE_MAX} characters`,
      );
    }
    const locale =
      input.locale && isAppLocale(input.locale) ? input.locale : null;

    const user = await this.prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id: true },
    });
    const row = await this.prisma.supportRequest.create({
      data: {
        name,
        email,
        topic: input.topic,
        message,
        locale,
        userId: user?.id ?? null,
      },
    });
    await this.notifyAdmins(row);
    return { ok: true };
  }

  /**
   * One in-app notification per active admin, in their language. A failure
   * here never loses the request (it's already stored and listed).
   */
  private async notifyAdmins(row: SupportRow): Promise<void> {
    try {
      const admins = await this.prisma.user.findMany({
        where: {
          role: UserRole.admin,
          disabledAt: null,
          deletionRequestedAt: null,
        },
        select: { id: true, locale: true },
      });
      if (admins.length === 0) return;
      const now = new Date();
      await this.prisma.notification.createMany({
        data: admins.map((admin) => ({
          userId: admin.id,
          type: NotificationType.support_request,
          ...supportNoticeTexts(admin.locale, row),
          status: 'sent' as const,
          sentAt: now,
          relatedEntityId: row.id,
          relatedEntityType: SUPPORT_ENTITY,
        })),
      });
    } catch (error) {
      this.logger.error(
        `Could not notify admins of support request ${row.id}: ${String(error)}`,
      );
    }
  }

  /** Admin panel: newest first, optionally by status and topic. */
  async list(args: SupportRequestsArgs): Promise<SupportRequestConnection> {
    const where: Prisma.SupportRequestWhereInput = {
      ...(args.status && { status: args.status }),
      ...(args.topic && { topic: args.topic }),
    };
    const page = new KeysetPage(args, 50);
    const [rows, totalCount] = await Promise.all([
      this.prisma.supportRequest.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...page.query,
      }),
      this.prisma.supportRequest.count({ where }),
    ]);
    return page.toConnection(rows, totalCount, toModel);
  }

  /** Admin panel: moves a request along and keeps the admins' note. */
  async update(
    id: string,
    input: UpdateSupportRequestInput,
  ): Promise<SupportRequest> {
    const data: Prisma.SupportRequestUpdateInput = {};
    if (input.status) data.status = input.status;
    if (input.internalNote !== undefined && input.internalNote !== null) {
      const note = input.internalNote.trim();
      if (note.length > SUPPORT_NOTE_MAX) {
        throw new ValidationError(
          `Keep the note under ${SUPPORT_NOTE_MAX} characters`,
        );
      }
      data.internalNote = note || null;
    }
    const existing = await this.prisma.supportRequest.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) throw new NotFoundError('Support request not found');
    const row = await this.prisma.supportRequest.update({
      where: { id },
      data,
    });
    return toModel(row);
  }
}
