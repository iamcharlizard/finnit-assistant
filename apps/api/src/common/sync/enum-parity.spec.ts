import * as Db from '@finnit/database';
import * as Rules from '@finnit/rules/enums';

/**
 * @finnit/rules copies the database enums it uses as plain strings (the
 * apps run it without Prisma): they must keep every value Prisma has.
 */
describe('enums shared with @finnit/rules', () => {
  const rules = Rules as unknown as Record<string, unknown>;
  const db = Db as unknown as Record<string, unknown>;
  const shared = Object.keys(rules).filter(
    (name) => typeof rules[name] === 'object' && rules[name] !== null,
  );

  it('copies at least one enum', () => {
    expect(shared.length).toBeGreaterThan(0);
  });

  it.each(shared)('%s matches the database', (name) => {
    const prisma = db[name] as Record<string, string> | undefined;
    expect(prisma).toBeDefined();
    const copy = rules[name] as Record<string, string>;
    expect(Object.values(copy).sort()).toEqual(Object.values(prisma!).sort());
  });
});
