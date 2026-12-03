import { dayKeyOf, timeOf } from '@finnit/core/finance/dates';

import { SUPPORT_TOPICS, type SupportTopic } from '@/lib/support/form';

/** Admin panel, support requests: GraphQL documents, types and pure helpers. */

export const SUPPORT_STATUSES = ['new', 'in_progress', 'resolved'] as const;
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];
export { SUPPORT_TOPICS, type SupportTopic };

export const SUPPORT_PAGE_SIZE = 50;

export interface SupportRequestNode {
  id: string;
  name: string;
  email: string;
  topic: SupportTopic;
  message: string;
  status: SupportStatus;
  internalNote: string | null;
  userId: string | null;
  locale: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SupportRequestsPage {
  supportRequests: {
    totalCount: number;
    edges: { node: SupportRequestNode }[];
    pageInfo: { endCursor: string | null; hasNextPage: boolean };
  };
}

const FIELDS =
  'id name email topic message status internalNote userId locale createdAt updatedAt';

export const SUPPORT_REQUESTS_QUERY = `query SupportRequests($first: Int, $after: String, $status: SupportRequestStatus, $topic: SupportTopic) {
  supportRequests(first: $first, after: $after, status: $status, topic: $topic) {
    totalCount
    edges { node { ${FIELDS} } }
    pageInfo { endCursor hasNextPage }
  }
}`;

export const UPDATE_SUPPORT_REQUEST_MUTATION = `mutation UpdateSupportRequest($id: ID!, $input: UpdateSupportRequestInput!) {
  updateSupportRequest(id: $id, input: $input) { ${FIELDS} }
}`;

export interface SupportFilters {
  status?: SupportStatus;
  topic?: SupportTopic;
}

type Params = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

function isStatus(value: unknown): value is SupportStatus {
  return (SUPPORT_STATUSES as readonly unknown[]).includes(value);
}

function isTopic(value: unknown): value is SupportTopic {
  return (SUPPORT_TOPICS as readonly unknown[]).includes(value);
}

/** Filters from the URL (`?status=&topic=`); anything unknown is ignored. */
export function parseSupportFilters(params: Params): SupportFilters {
  const status = first(params.status);
  const topic = first(params.topic);
  return {
    ...(isStatus(status) && { status }),
    ...(isTopic(topic) && { topic }),
  };
}

/** The request to open on arrival (`?request=<id>`, from a notification). */
export function requestToOpen(params: Params): string | null {
  const id = first(params.request);
  return id && /^[\w-]{1,64}$/.test(id) ? id : null;
}

/** The list's URL for these filters (keeps none it doesn't know). */
export function supportHref(filters: SupportFilters): string {
  const query = new URLSearchParams();
  if (filters.status) query.set('status', filters.status);
  if (filters.topic) query.set('topic', filters.topic);
  const text = query.toString();
  return text ? `/admin/support?${text}` : '/admin/support';
}

/** "YYYY-MM-DD HH:mm" in Mexico City: sortable and the same on server and client. */
export function receivedAt(createdAt: string): string {
  return `${dayKeyOf(createdAt)} ${timeOf(createdAt) ?? ''}`.trim();
}

/** The first line of the message, shortened for lists. */
export function messagePreview(message: string, max = 90): string {
  const line =
    message
      .split('\n')
      .find((l) => l.trim())
      ?.trim() ?? '';
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}

/** A mailto: link to answer by hand (there is no email service). */
export function replyHref(
  request: Pick<SupportRequestNode, 'email'>,
  subject: string,
): string {
  return `mailto:${request.email}?subject=${encodeURIComponent(subject)}`;
}
