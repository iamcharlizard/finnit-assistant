import 'server-only';

import { serverGraphql } from '@/lib/api/server-graphql';
import {
  conversationsPageOf,
  fetchAllMessages,
  type ConversationsPage,
} from '@finnit/core/advisor/api';
import {
  ADVISOR_SCREEN_QUERY,
  ADVISOR_STATUS_FIELDS,
  type AdvisorScreenData,
  type AdvisorStatus,
  type ApiAdvisorMessage,
} from '@finnit/core/advisor/request';
import { hasFeature } from '@finnit/core/features/keys';
import type { GqlRunner } from '@finnit/core/graphql/request';

export interface AdvisorPageData {
  status: AdvisorStatus;
  conversations: ConversationsPage;
  /** The conversation in `?c=`, when it exists. */
  conversation: { id: string; title: string | null } | null;
  messages: ApiAdvisorMessage[];
  /** `?c=` named a conversation that doesn't exist (deleted). */
  missing: boolean;
}

const run: GqlRunner = (query, variables) => serverGraphql(query, variables);

/** Whether the advisor is on for this user on the web (myFeatures + status). */
export async function loadAdvisorGate(): Promise<AdvisorStatus | null> {
  const data = await serverGraphql<{
    myFeatures: string[];
    advisorStatus: AdvisorStatus;
  }>(
    `query AdvisorGate { myFeatures advisorStatus { ${ADVISOR_STATUS_FIELDS} } }`,
  );
  return hasFeature(data.myFeatures, 'advisor') && data.advisorStatus.enabled
    ? data.advisorStatus
    : null;
}

/**
 * The advisor screen: status, the first page of conversations and the
 * messages of `?c=`. null when the feature is off (the page 404s). The
 * conversation list only exists behind the flag, so the gate goes first.
 */
export async function loadAdvisor(
  conversationId: string | null,
): Promise<AdvisorPageData | null> {
  const gate = await loadAdvisorGate();
  if (!gate) return null;

  const [screen, messages] = await Promise.all([
    serverGraphql<AdvisorScreenData>(ADVISOR_SCREEN_QUERY, { first: 30 }),
    conversationId
      ? fetchAllMessages(run, conversationId).catch(() => null)
      : Promise.resolve([] as ApiAdvisorMessage[]),
  ]);
  const conversations = conversationsPageOf(screen.advisorConversations);
  const found = conversationId
    ? (conversations.conversations.find((c) => c.id === conversationId) ??
      null)
    : null;
  const missing = Boolean(conversationId) && messages === null;
  return {
    status: screen.advisorStatus,
    conversations,
    conversation:
      conversationId && !missing
        ? { id: conversationId, title: found?.title ?? null }
        : null,
    messages: messages ?? [],
    missing,
  };
}
