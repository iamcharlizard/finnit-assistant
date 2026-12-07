/**
 * Reads a `text/event-stream` body and yields each event's `data` (the
 * `data:` lines of one event joined with newlines). `[DONE]` markers and
 * comments are skipped.
 */
export async function* readSse(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += done
        ? decoder.decode()
        : decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n?/g, '\n');
      let end: number;
      while ((end = buffer.indexOf('\n\n')) >= 0) {
        const data = eventData(buffer.slice(0, end));
        buffer = buffer.slice(end + 2);
        if (data !== null) yield data;
      }
      if (done) break;
    }
    const data = eventData(buffer);
    if (data !== null) yield data;
  } finally {
    reader.releaseLock();
  }
}

function eventData(event: string): string | null {
  const lines = event
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).replace(/^ /, ''));
  if (lines.length === 0) return null;
  const data = lines.join('\n');
  return data === '[DONE]' ? null : data;
}

/** Parses one SSE `data` payload as JSON; null when it isn't JSON. */
export function parseSseJson<T>(data: string): T | null {
  try {
    return JSON.parse(data) as T;
  } catch {
    return null;
  }
}
