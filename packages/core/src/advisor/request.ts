import type { ActionBlock, AdvisorBlock, AdvisorFacts } from './blocks';

/**
 * The advisor's GraphQL operations and their response types (the chat's
 * messages themselves go through REST + SSE, see stream-request.ts).
 * Shared by the web (loaders, `gql`) and the mobile app (urql). None of
 * these may be cached for offline use: they are online only.
 */

export const ADVISOR_STATUS_FIELDS =
  'enabled consented aiAvailable dailyLimit dailyLeft monthlyLimit monthlyLeft dailyResetAt monthlyResetAt';

export const ADVISOR_CONVERSATION_FIELDS = 'id title lastMessageAt createdAt';

export const ADVISOR_MESSAGE_FIELDS =
  'id seq role text answer blocks facts status createdAt';

export const ADVISOR_STATUS_QUERY = `query AdvisorStatus { advisorStatus { ${ADVISOR_STATUS_FIELDS} } }`;

export const ACCEPT_ADVISOR_CONSENT_MUTATION = `mutation AcceptAdvisorConsent { acceptAdvisorConsent { ${ADVISOR_STATUS_FIELDS} } }`;

export const ADVISOR_CONVERSATIONS_QUERY = `query AdvisorConversations($first: Int, $after: String) {
  advisorConversations(first: $first, after: $after) {
    edges { cursor node { ${ADVISOR_CONVERSATION_FIELDS} } }
    pageInfo { endCursor hasNextPage }
    totalCount
  }
}`;

export const ADVISOR_MESSAGES_QUERY = `query AdvisorMessages($conversationId: ID!, $first: Int, $after: String) {
  advisorMessages(conversationId: $conversationId, first: $first, after: $after) {
    edges { cursor node { ${ADVISOR_MESSAGE_FIELDS} } }
    pageInfo { endCursor hasNextPage }
    totalCount
  }
}`;

/** The chat screen's first request: status, the conversation list and (optional) one conversation. */
export const ADVISOR_SCREEN_QUERY = `query AdvisorScreen($first: Int) {
  advisorStatus { ${ADVISOR_STATUS_FIELDS} }
  advisorConversations(first: $first) {
    edges { cursor node { ${ADVISOR_CONVERSATION_FIELDS} } }
    pageInfo { endCursor hasNextPage }
    totalCount
  }
}`;

export const RENAME_ADVISOR_CONVERSATION_MUTATION = `mutation RenameAdvisorConversation($id: ID!, $title: String!) { renameAdvisorConversation(id: $id, title: $title) { ${ADVISOR_CONVERSATION_FIELDS} } }`;

export const DELETE_ADVISOR_CONVERSATION_MUTATION = `mutation DeleteAdvisorConversation($id: ID!) { deleteAdvisorConversation(id: $id) }`;

export const DELETE_ALL_ADVISOR_CONVERSATIONS_MUTATION = `mutation DeleteAllAdvisorConversations { deleteAllAdvisorConversations }`;

export const CONFIRM_ADVISOR_ACTION_MUTATION = `mutation ConfirmAdvisorAction($id: ID!) { confirmAdvisorAction(id: $id) { id status block } }`;

export const REJECT_ADVISOR_ACTION_MUTATION = `mutation RejectAdvisorAction($id: ID!) { rejectAdvisorAction(id: $id) { id status block } }`;

/** Root fields the mobile app's offline exchange must never serve from cache. */
export const ADVISOR_ROOT_FIELDS = [
  'advisorStatus',
  'acceptAdvisorConsent',
  'advisorConversations',
  'advisorMessages',
  'renameAdvisorConversation',
  'deleteAdvisorConversation',
  'deleteAllAdvisorConversations',
  'confirmAdvisorAction',
  'rejectAdvisorAction',
] as const;

export interface AdvisorStatus {
  /** The `advisor` feature flag is on for this user and client. */
  enabled: boolean;
  consented: boolean;
  /** The admin enabled the AI feature and a provider is configured. */
  aiAvailable: boolean;
  dailyLimit: number;
  dailyLeft: number;
  monthlyLimit: number;
  monthlyLeft: number;
  /** ISO instants. */
  dailyResetAt: string;
  monthlyResetAt: string;
}

export interface ApiAdvisorConversation {
  id: string;
  title: string | null;
  lastMessageAt: string;
  createdAt: string;
}

export type AdvisorMessageRole = 'user' | 'assistant';
export type AdvisorMessageStatus =
  | 'pending'
  | 'complete'
  | 'error'
  | 'cancelled';

export interface AdvisorAnswer {
  questionId: string;
  optionIds: string[];
}

export interface ApiAdvisorMessage {
  id: string;
  seq: number;
  role: AdvisorMessageRole;
  text: string | null;
  answer: AdvisorAnswer | null;
  blocks: AdvisorBlock[] | null;
  facts: AdvisorFacts | null;
  status: AdvisorMessageStatus;
  createdAt: string;
}

export interface Connection<T> {
  edges: { cursor: string; node: T }[];
  pageInfo: { endCursor: string | null; hasNextPage: boolean };
  totalCount: number;
}

export interface AdvisorActionResult {
  id: string;
  status: string;
  block: ActionBlock;
}

export interface AdvisorScreenData {
  advisorStatus: AdvisorStatus;
  advisorConversations: Connection<ApiAdvisorConversation>;
}
