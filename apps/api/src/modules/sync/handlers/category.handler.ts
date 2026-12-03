import {
  CreateCategoryInput,
  UpdateCategoryInput,
} from '../../categories/dto/category.dto';
import {
  input,
  optionalId,
  required,
  restore,
  type HandlerDeps,
  type Handlers,
} from './shared';

/** The user's categories and which global ones they hide. */
export function categoryHandlers({ categories }: HandlerDeps): Handlers {
  return {
    'Category.restore': restore(async (row, _related, userId, newId, sync) =>
      categories.create(
        userId,
        await input(CreateCategoryInput, {
          parentId: row.parentId ?? undefined,
          name: row.name,
          kind: row.kind ?? undefined,
          icon: row.icon ?? null,
          color: row.color ?? null,
          sortOrder: row.sortOrder ?? undefined,
          excludeFromTotals: Boolean(row.excludeFromTotals),
        }),
        { id: newId, clientWrittenAt: sync.clientWrittenAt },
      ),
    ),
    'Category.create': async (userId, op, sync) =>
      categories.create(
        userId,
        await input(CreateCategoryInput, op.args?.input),
        {
          id: required(op.entityId),
          clientWrittenAt: sync.clientWrittenAt,
        },
      ),
    'Category.update': async (userId, op, sync) =>
      categories.update(
        required(op.entityId),
        userId,
        await input(UpdateCategoryInput, op.args?.input),
        sync,
      ),
    'Category.delete': (userId, op, sync) =>
      categories.delete(
        required(op.entityId),
        userId,
        optionalId(op.args?.moveToId) ?? null,
        sync,
      ),
    'Category.hide': (userId, op) =>
      categories.hide(userId, required(op.entityId)),
    'Category.show': (userId, op) =>
      categories.show(userId, required(op.entityId)),
  };
}
