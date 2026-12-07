import type { GqlRunner } from '../graphql/request';
import { isAdvisorBlock, type ActionBlock } from './blocks';
import {
  ACCEPT_ADVISOR_CONSENT_MUTATION,
  ADVISOR_CONVERSATIONS_QUERY,
  ADVISOR_MESSAGES_QUERY,
  ADVISOR_STATUS_QUERY,
  CONFIRM_ADVISOR_ACTION_MUTATION,
  DELETE_ADVISOR_CONVERSATION_MUTATION,
  DELETE_ALL_ADVISOR_CONVERSATIONS_MUTATION,
  REJECT_ADVISOR_ACTION_MUTATION,
  RENAME_ADVISOR_CONVERSATION_MUTATION,
  type AdvisorActionResult,
  type AdvisorStatus,
  type ApiAdvisorConversation,
  type ApiAdvisorMessage,
  type Connection,
} from './request';

/** The advisor's GraphQL runners: each app passes its own `GqlRunner`. */

export async function fetchAdvisorStatus(
  run: GqlRunner,
): Promise<AdvisorStatus> {
  const data = await run<{ advisorStatus: AdvisorStatus }>(
    ADVISOR_STATUS_QUERY,
  );
  return data.advisorStatus;
}

export async function acceptAdvisorConsent(
  run: GqlRunner,
): Promise<AdvisorStatus> {
  const data = await run<{ acceptAdvisorConsent: AdvisorStatus }>(
    ACCEPT_ADVISOR_CONSENT_MUTATION,
  );
  return data.acceptAdvisorConsent;
}

export interface ConversationsPage {
  conversations: ApiAdvisorConversation[];
  endCursor: string | null;
  hasNextPage: boolean;
  totalCount: number;
}

export function conversationsPageOf(
  connection: Connection<ApiAdvisorConversation>,
): ConversationsPage {
  return {
    conversations: connection.edges.map((e) => e.node),
    endCursor: connection.pageInfo.endCursor,
    hasNextPage: connection.pageInfo.hasNextPage,
    totalCount: connection.totalCount,
  };
}

/** Newest first (`lastMessageAt`). */
export async function fetchConversations(
  run: GqlRunner,
  { first = 20, after = null }: { first?: number; after?: string | null } = {},
): Promise<ConversationsPage> {
  const data = await run<{
    advisorConversations: Connection<ApiAdvisorConversation>;
  }>(ADVISOR_CONVERSATIONS_QUERY, { first, after });
  return conversationsPageOf(data.advisorConversations);
}

/** Every message of a conversation, oldest first (follows the pages). */
export async function fetchAllMessages(
  run: GqlRunner,
  conversationId: string,
  {
    pageSize = 100,
    maxPages = 20,
  }: { pageSize?: number; maxPages?: number } = {},
): Promise<ApiAdvisorMessage[]> {
  const out: ApiAdvisorMessage[] = [];
  let after: string | null = null;
  for (let page = 0; page < maxPages; page++) {
    const data: { advisorMessages: Connection<ApiAdvisorMessage> } = await run(
      ADVISOR_MESSAGES_QUERY,
      { conversationId, first: pageSize, after },
    );
    const connection = data.advisorMessages;
    out.push(...connection.edges.map((e) => e.node));
    if (!connection.pageInfo.hasNextPage || !connection.pageInfo.endCursor)
      break;
    after = connection.pageInfo.endCursor;
  }
  return out;
}

export async function renameConversation(
  run: GqlRunner,
  id: string,
  title: string,
): Promise<ApiAdvisorConversation> {
  const data = await run<{ renameAdvisorConversation: ApiAdvisorConversation }>(
    RENAME_ADVISOR_CONVERSATION_MUTATION,
    { id, title: title.trim() },
  );
  return data.renameAdvisorConversation;
}

export async function deleteConversation(
  run: GqlRunner,
  id: string,
): Promise<void> {
  await run(DELETE_ADVISOR_CONVERSATION_MUTATION, { id });
}

/** Returns how many were deleted. */
export async function deleteAllConversations(run: GqlRunner): Promise<number> {
  const data = await run<{ deleteAllAdvisorConversations: number }>(
    DELETE_ALL_ADVISOR_CONVERSATIONS_MUTATION,
  );
  return data.deleteAllAdvisorConversations;
}

function actionResult(result: AdvisorActionResult): AdvisorActionResult {
  const block: unknown = result.block;
  if (!isAdvisorBlock(block) || block.kind !== 'action') {
    throw new Error('Unexpected action block');
  }
  return { ...result, block: block as ActionBlock };
}

/** Runs a proposed action; the returned block replaces the card (`replaceBlock`). */
export async function confirmAdvisorAction(
  run: GqlRunner,
  id: string,
): Promise<AdvisorActionResult> {
  const data = await run<{ confirmAdvisorAction: AdvisorActionResult }>(
    CONFIRM_ADVISOR_ACTION_MUTATION,
    { id },
  );
  return actionResult(data.confirmAdvisorAction);
}

export async function rejectAdvisorAction(
  run: GqlRunner,
  id: string,
): Promise<AdvisorActionResult> {
  const data = await run<{ rejectAdvisorAction: AdvisorActionResult }>(
    REJECT_ADVISOR_ACTION_MUTATION,
    { id },
  );
  return actionResult(data.rejectAdvisorAction);
}
