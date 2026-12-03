import { CreateContactInput } from '../../contacts/dto/contact.dto';
import {
  input,
  required,
  restore,
  type HandlerDeps,
  type Handlers,
} from './shared';

/** People the user deals with (a create may answer with an existing contact). */
export function contactHandlers({ contacts }: HandlerDeps): Handlers {
  return {
    'Contact.restore': restore(async (row, _related, userId, newId, sync) =>
      contacts.create(userId, String(row.name), {
        id: newId,
        clientWrittenAt: sync.clientWrittenAt,
      }),
    ),
    'Contact.create': async (userId, op, sync) =>
      contacts.create(
        userId,
        (await input(CreateContactInput, op.args?.input)).name,
        {
          id: required(op.entityId),
          clientWrittenAt: sync.clientWrittenAt,
        },
      ),
  };
}
