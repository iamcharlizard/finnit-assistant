import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../services/prisma.service';
import { NotFoundError } from '../../common/exceptions/graphql-error.exception';
import {
  OnboardingGuide,
  OnboardingGuideState,
  OnboardingProgress,
} from './dto/onboarding.dto';

const PROGRESS_SELECT = {
  onboardingGuidesSeen: true,
  onboardingGuidesSkipped: true,
  onboardingChecklistHiddenAt: true,
  onboardingWelcomeSeenAt: true,
} as const;

type ProgressRow = {
  onboardingGuidesSeen: string[];
  onboardingGuidesSkipped: string[];
  onboardingChecklistHiddenAt: Date | null;
  onboardingWelcomeSeenAt: Date | null;
};

/** Known guides only, once each, in the catalog's order. */
const guidesOf = (keys: string[]): OnboardingGuide[] =>
  Object.values(OnboardingGuide).filter((g) => keys.includes(g));

export function toProgress(row: ProgressRow): OnboardingProgress {
  return {
    guidesSeen: guidesOf(row.onboardingGuidesSeen),
    guidesSkipped: guidesOf(row.onboardingGuidesSkipped),
    checklistHiddenAt: row.onboardingChecklistHiddenAt ?? undefined,
    welcomeSeenAt: row.onboardingWelcomeSeenAt ?? undefined,
  };
}

/**
 * The user's onboarding progress ("Configura tu cuenta"): guides seen or
 * skipped, the checklist hidden, the welcome slides seen. Every change is
 * idempotent: the arrays change with SQL array operations in one statement,
 * so a repeated or concurrent mark never duplicates a key.
 */
@Injectable()
export class OnboardingService {
  constructor(private readonly prisma: PrismaService) {}

  async progress(userId: string): Promise<OnboardingProgress> {
    const row = await this.prisma.user.findUnique({
      where: { id: userId },
      select: PROGRESS_SELECT,
    });
    if (!row) throw new NotFoundError('User not found');
    return toProgress(row);
  }

  async markGuide(
    userId: string,
    guide: OnboardingGuide,
    state: OnboardingGuideState,
  ): Promise<OnboardingProgress> {
    const key: string = guide;
    if (state === OnboardingGuideState.seen) {
      await this.prisma.$executeRaw`
        UPDATE "User"
        SET "onboardingGuidesSeen" = array_append("onboardingGuidesSeen", ${key})
        WHERE "id" = ${userId} AND NOT (${key} = ANY("onboardingGuidesSeen"))`;
    } else if (state === OnboardingGuideState.skipped) {
      await this.prisma.$executeRaw`
        UPDATE "User"
        SET "onboardingGuidesSkipped" = array_append("onboardingGuidesSkipped", ${key})
        WHERE "id" = ${userId} AND NOT (${key} = ANY("onboardingGuidesSkipped"))`;
    } else {
      await this.prisma.$executeRaw`
        UPDATE "User"
        SET "onboardingGuidesSeen" = array_remove("onboardingGuidesSeen", ${key}),
            "onboardingGuidesSkipped" = array_remove("onboardingGuidesSkipped", ${key})
        WHERE "id" = ${userId}
          AND (${key} = ANY("onboardingGuidesSeen") OR ${key} = ANY("onboardingGuidesSkipped"))`;
    }
    return this.progress(userId);
  }

  /** Hidden keeps the first time it was hidden; shown clears it. */
  async setChecklistHidden(
    userId: string,
    hidden: boolean,
  ): Promise<OnboardingProgress> {
    await this.prisma.user.updateMany({
      where: hidden
        ? { id: userId, onboardingChecklistHiddenAt: null }
        : { id: userId, onboardingChecklistHiddenAt: { not: null } },
      data: { onboardingChecklistHiddenAt: hidden ? new Date() : null },
    });
    return this.progress(userId);
  }

  /** Keeps the first time. */
  async markWelcomeSeen(userId: string): Promise<OnboardingProgress> {
    await this.prisma.user.updateMany({
      where: { id: userId, onboardingWelcomeSeenAt: null },
      data: { onboardingWelcomeSeenAt: new Date() },
    });
    return this.progress(userId);
  }
}
