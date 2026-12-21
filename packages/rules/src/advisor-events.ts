/**
 * The advisor's turn, as the API streams it (Server-Sent Events from
 * `POST /advisor/conversations/:id/messages`, one `data: <json>` line per
 * event) or returns it whole (`Accept: application/json`: the same events as
 * a JSON array). Shared contract between the API and both apps.
 */
import type { ActionBlock, AdvisorBlock, AdvisorFacts } from './advisor-blocks';

/** What the user sends: text, or the answer to a question block. */
export interface AdvisorSendBody {
  text?: string;
  answer?: { questionId: string; optionIds: string[] };
}

export interface AdvisorQuota {
  dailyLimit: number;
  dailyLeft: number;
  monthlyLimit: number;
  monthlyLeft: number;
  /** ISO instants (midnight Mexico City). */
  dailyResetAt: string;
  monthlyResetAt: string;
}

export type AdvisorErrorCode =
  | 'quota_exceeded'
  | 'feature_disabled'
  | 'consent_required'
  | 'ai_unavailable'
  | 'busy' // a turn is already running in this conversation
  | 'timeout'
  | 'cancelled'
  | 'invalid_request'
  | 'not_found'
  | 'internal';

export type AdvisorEvent =
  | {
      type: 'turn.start';
      conversationId: string;
      userMessageId: string;
      /** The assistant message being written. */
      messageId: string;
      /** Set when the conversation was just created. */
      title?: string;
    }
  /** A tool started / finished (the client shows "Revisando tus deudas…"). */
  | { type: 'tool.start'; callId: string; name: string }
  | { type: 'tool.end'; callId: string; name: string; ok: boolean }
  /** New figures the text may cite (merged into what came before). */
  | { type: 'facts'; facts: AdvisorFacts }
  | { type: 'block'; block: AdvisorBlock }
  | { type: 'action'; block: ActionBlock }
  /** A piece of the answer's text (append). */
  | { type: 'text.delta'; text: string }
  /** The answer's whole text (replaces what the deltas built). */
  | { type: 'text'; text: string }
  | {
      type: 'turn.end';
      messageId: string;
      status: 'complete' | 'error' | 'cancelled';
      quota: AdvisorQuota;
    }
  | {
      type: 'error';
      code: AdvisorErrorCode;
      /** quota_exceeded: which limit and when it resets. */
      period?: 'day' | 'month';
      resetAt?: string;
    };

export type AdvisorEventType = AdvisorEvent['type'];

/** Serializes one event as an SSE frame (API side). */
export function sseFrame(event: AdvisorEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

/** Display names of the API's tools (message keys `advisor.tools.<name>`). */
export const ADVISOR_TOOL_NAMES = [
  'get_financial_health',
  'get_cash_flow',
  'get_spending_by_category',
  'search_movements',
  'get_spending_plan',
  'get_debts_overview',
  'compare_payoff_strategies',
  'get_card_status',
  'list_recurring',
  'get_period_payments',
  'detect_price_increases',
  'get_essentials_questionnaire',
  'ask_user',
  'simulate_affordability',
  'compare_msi_vs_cash',
  'get_emergency_fund',
  'detect_cash_crunch',
  'get_budget_status',
  'get_goals_status',
  'get_exchange_rate',
  'set_income_scenario',
  'app_help',
  'propose_action',
] as const;
export type AdvisorToolName = (typeof ADVISOR_TOOL_NAMES)[number];
