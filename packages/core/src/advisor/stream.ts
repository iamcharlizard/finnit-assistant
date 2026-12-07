import { isAdvisorBlock } from './blocks';
import type { AdvisorEvent } from './events';

/**
 * Reading the advisor's turn: an incremental Server-Sent Events decoder for
 * the streamed answer (chunks of any size, `\n` or `\r\n` line ends, several
 * frames per chunk, comments and keepalives ignored) and the JSON fallback
 * (`Accept: application/json` returns the same events as an array). Events
 * that aren't valid JSON or don't look like an `AdvisorEvent` are dropped.
 */
export interface EventDecoder {
  /** Feeds a piece of the body; returns the events it completed. */
  push(chunk: string): AdvisorEvent[];
  /** The body ended: returns a last event left without its blank line. */
  end(): AdvisorEvent[];
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === 'string';

/** Loose shape check of one event (data from the network). */
export function isAdvisorEvent(value: unknown): value is AdvisorEvent {
  if (!isObject(value) || !isString(value.type)) return false;
  switch (value.type) {
    case 'turn.start':
      return (
        isString(value.conversationId) &&
        isString(value.userMessageId) &&
        isString(value.messageId)
      );
    case 'tool.start':
      return isString(value.callId) && isString(value.name);
    case 'tool.end':
      return isString(value.callId) && isString(value.name);
    case 'facts':
      return isObject(value.facts);
    case 'block':
      return isAdvisorBlock(value.block);
    case 'action':
      return (
        isAdvisorBlock(value.block) &&
        (value.block as { kind: string }).kind === 'action'
      );
    case 'text.delta':
    case 'text':
      return isString(value.text);
    case 'turn.end':
      return (
        isString(value.messageId) &&
        isString(value.status) &&
        isObject(value.quota)
      );
    case 'error':
      return isString(value.code);
    default:
      return false;
  }
}

/** One frame's data (JSON) as an event, or null. */
export function parseEvent(data: string): AdvisorEvent | null {
  try {
    const parsed: unknown = JSON.parse(data);
    return isAdvisorEvent(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** The JSON fallback's body: the array of events (invalid items dropped). */
export function parseEventArray(json: unknown): AdvisorEvent[] {
  const list =
    isObject(json) && Array.isArray(json.events) ? json.events : json;
  if (!Array.isArray(list)) return [];
  return list.filter(isAdvisorEvent);
}

export function createEventDecoder(): EventDecoder {
  let buffer = '';
  let data: string[] = [];

  const dispatch = (out: AdvisorEvent[]) => {
    if (data.length === 0) return;
    const event = parseEvent(data.join('\n'));
    data = [];
    if (event) out.push(event);
  };

  const line = (text: string, out: AdvisorEvent[]) => {
    if (text === '') return dispatch(out);
    if (text.startsWith(':')) return; // comment / keepalive
    const colon = text.indexOf(':');
    const field = colon === -1 ? text : text.slice(0, colon);
    if (field !== 'data') return; // event, id, retry: not used
    let value = colon === -1 ? '' : text.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    data.push(value);
  };

  return {
    push(chunk) {
      const out: AdvisorEvent[] = [];
      buffer += chunk;
      let start = 0;
      for (let i = 0; i < buffer.length; i++) {
        const ch = buffer[i];
        if (ch !== '\n' && ch !== '\r') continue;
        // A "\r" at the end may be the first half of "\r\n": wait for more.
        if (ch === '\r' && i === buffer.length - 1) break;
        line(buffer.slice(start, i), out);
        if (ch === '\r' && buffer[i + 1] === '\n') i++;
        start = i + 1;
      }
      buffer = buffer.slice(start);
      return out;
    },
    end() {
      const out: AdvisorEvent[] = [];
      const rest = buffer.replace(/\r$/, '');
      buffer = '';
      if (rest) line(rest, out);
      dispatch(out);
      return out;
    },
  };
}
