import { NotificationType } from '@finnit/database';

import type { PrismaService } from '../../services/prisma.service';
import { importNoticeTexts, notifyImportRead } from './import-notice';

describe('import notice', () => {
  it('says the file is ready, or that it could not be read, in the user language', () => {
    expect(importNoticeTexts('es', 'receipt', true).title).toBe(
      'Tu ticket está listo',
    );
    expect(importNoticeTexts('en', 'statement', false).title).toBe(
      "We couldn't read your statement",
    );
  });

  it('notifies once a queued upload is read, linking its import', async () => {
    const create = jest.fn().mockResolvedValue({});
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue({ locale: 'es' }) },
      notification: { create },
    } as unknown as PrismaService;
    await notifyImportRead(
      prisma,
      'u1',
      'screenshot',
      'shot-1',
      'needs_review',
    );
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'u1',
        type: NotificationType.import_ready,
        title: 'Tu captura está lista',
        relatedEntityId: 'shot-1',
        relatedEntityType: 'screenshot',
      }) as unknown,
    });
    await notifyImportRead(prisma, 'u1', 'screenshot', 'shot-1', 'processing');
    expect(create).toHaveBeenCalledTimes(1);
  });
});
