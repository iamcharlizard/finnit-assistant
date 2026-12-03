import { NotificationType } from '@finnit/database';
import { PUSH_GROUPS, isQuietHour, localHour, pushGroupOf } from './push-rules';

describe('pushGroupOf', () => {
  it.each([
    [NotificationType.card_statement, 'cards'],
    [NotificationType.card_due, 'cards'],
    [NotificationType.card_unpaid, 'cards'],
    [NotificationType.debt_due, 'payments'],
    [NotificationType.recurring, 'payments'],
    [NotificationType.budget, 'payments'],
    [NotificationType.bank_sync, 'banks'],
    [NotificationType.balance_mismatch, 'banks'],
    [NotificationType.movement_cancelled, 'banks'],
    [NotificationType.uncategorized, 'movements'],
    [NotificationType.import_ready, 'movements'],
    [NotificationType.summary, 'movements'],
    [NotificationType.support_request, 'support'],
  ])('%s → %s', (type, group) => {
    expect(pushGroupOf(type)).toBe(group);
  });

  it('puts unknown types in movements', () => {
    expect(pushGroupOf('something_new')).toBe('movements');
  });

  it('covers every notification type', () => {
    for (const type of Object.values(NotificationType)) {
      expect(PUSH_GROUPS).toContain(pushGroupOf(type));
    }
  });
});

describe('isQuietHour (Mexico City, UTC-6)', () => {
  it.each([
    ['2026-12-03T14:59:00Z', true], // 08:59
    ['2026-12-03T15:00:00Z', false], // 09:00
    ['2026-12-03T20:00:00Z', false], // 14:00
    ['2026-12-04T03:59:00Z', false], // 21:59
    ['2026-12-04T04:00:00Z', true], // 22:00
    ['2026-12-04T06:00:00Z', true], // 00:00
    ['2026-07-01T14:30:00Z', true], // 08:30 (no DST in Mexico)
  ])('%s → %s', (iso, quiet) => {
    expect(isQuietHour(new Date(iso))).toBe(quiet);
  });

  it('reads midnight as hour 0', () => {
    expect(localHour(new Date('2026-12-04T06:00:00Z'))).toBe(0);
  });
});
