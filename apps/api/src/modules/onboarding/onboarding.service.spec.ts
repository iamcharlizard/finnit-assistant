import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { PrismaService } from '../../services/prisma.service';
import { NotFoundError } from '../../common/exceptions/graphql-error.exception';
import { OnboardingService } from './onboarding.service';
import { OnboardingGuide, OnboardingGuideState } from './dto/onboarding.dto';

const sqlOf = (call: unknown[]) =>
  (call[0] as TemplateStringsArray).join('?').replace(/\s+/g, ' ');

describe('OnboardingService', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let service: OnboardingService;
  const row = {
    onboardingGuidesSeen: ['debts', 'accounts', 'old-guide'],
    onboardingGuidesSkipped: ['recurring'],
    onboardingChecklistHiddenAt: null,
    onboardingWelcomeSeenAt: new Date('2026-12-01T10:00:00Z'),
  };

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    service = new OnboardingService(prisma);
    prisma.user.findUnique.mockResolvedValue(row as never);
  });

  it('reads the progress: known guides only, in the catalog order', async () => {
    await expect(service.progress('u1')).resolves.toEqual({
      guidesSeen: [OnboardingGuide.accounts, OnboardingGuide.debts],
      guidesSkipped: [OnboardingGuide.recurring],
      checklistHiddenAt: undefined,
      welcomeSeenAt: row.onboardingWelcomeSeenAt,
    });
    expect(prisma.user.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'u1' } }),
    );
  });

  it('fails for an unknown user', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(service.progress('u1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('marks a guide seen once: appends only when missing', async () => {
    await service.markGuide(
      'u1',
      OnboardingGuide.settings,
      OnboardingGuideState.seen,
    );
    const call = prisma.$executeRaw.mock.calls[0] as unknown[];
    expect(sqlOf(call)).toContain(
      'SET "onboardingGuidesSeen" = array_append("onboardingGuidesSeen", ?)',
    );
    expect(sqlOf(call)).toContain('NOT (? = ANY("onboardingGuidesSeen"))');
    expect(call.slice(1)).toEqual(['settings', 'u1', 'settings']);
    expect(prisma.user.findUnique).toHaveBeenCalled();
  });

  it('marks a guide skipped without touching the seen ones', async () => {
    await service.markGuide(
      'u1',
      OnboardingGuide.debts,
      OnboardingGuideState.skipped,
    );
    const sql = sqlOf(prisma.$executeRaw.mock.calls[0] as unknown[]);
    expect(sql).toContain('"onboardingGuidesSkipped" = array_append');
    expect(sql).not.toContain('"onboardingGuidesSeen" =');
  });

  it('reset removes the guide from both lists', async () => {
    await service.markGuide(
      'u1',
      OnboardingGuide.debts,
      OnboardingGuideState.reset,
    );
    const sql = sqlOf(prisma.$executeRaw.mock.calls[0] as unknown[]);
    expect(sql).toContain(
      '"onboardingGuidesSeen" = array_remove("onboardingGuidesSeen", ?)',
    );
    expect(sql).toContain(
      '"onboardingGuidesSkipped" = array_remove("onboardingGuidesSkipped", ?)',
    );
  });

  it('hides the checklist keeping the first time, and shows it again', async () => {
    await service.setChecklistHidden('u1', true);
    expect(prisma.user.updateMany).toHaveBeenLastCalledWith({
      where: { id: 'u1', onboardingChecklistHiddenAt: null },
      data: { onboardingChecklistHiddenAt: expect.any(Date) },
    });
    await service.setChecklistHidden('u1', false);
    expect(prisma.user.updateMany).toHaveBeenLastCalledWith({
      where: { id: 'u1', onboardingChecklistHiddenAt: { not: null } },
      data: { onboardingChecklistHiddenAt: null },
    });
  });

  it('marks the welcome seen only the first time', async () => {
    const progress = await service.markWelcomeSeen('u1');
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'u1', onboardingWelcomeSeenAt: null },
      data: { onboardingWelcomeSeenAt: expect.any(Date) },
    });
    expect(progress.welcomeSeenAt).toBe(row.onboardingWelcomeSeenAt);
  });
});
