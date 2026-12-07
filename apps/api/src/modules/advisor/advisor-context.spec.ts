import {
  buildHistory,
  HISTORY_MESSAGES,
  OMITTED_RESULT,
  answerText,
  type StoredMessage,
} from './advisor-context';

const toolTurns = (id: string, content: unknown) => [
  {
    role: 'assistant',
    parts: [
      { type: 'text', text: 'Reviso' },
      { type: 'tool_call', id, name: 'get_cash_flow', input: {} },
    ],
  },
  {
    role: 'user',
    parts: [
      { type: 'tool_result', callId: id, name: 'get_cash_flow', content },
    ],
  },
  { role: 'assistant', parts: [{ type: 'text', text: 'Listo' }] },
];

describe('buildHistory', () => {
  it('keeps the last turn verbatim and omits older tool results', () => {
    const history = buildHistory([
      { role: 'user', text: 'uno', answer: null, parts: null },
      {
        role: 'assistant',
        text: 'Listo',
        answer: null,
        parts: toolTurns('tc_1', { a: 1 }),
      },
      { role: 'user', text: 'dos', answer: null, parts: null },
      {
        role: 'assistant',
        text: 'Listo',
        answer: null,
        parts: toolTurns('tc_2', { b: 2 }),
      },
    ]);
    expect(history.map((t) => t.role)).toEqual([
      'user',
      'assistant',
      'user',
      'assistant',
      'user',
      'assistant',
      'user',
      'assistant',
    ]);
    expect(history[2].parts[0]).toMatchObject({
      callId: 'tc_1',
      content: OMITTED_RESULT,
    });
    expect(history[6].parts[0]).toMatchObject({
      callId: 'tc_2',
      content: { b: 2 },
    });
  });

  it('writes answers as text and merges a turn that ended on tool results', () => {
    const asked = [
      {
        role: 'assistant',
        parts: [{ type: 'tool_call', id: 'tc_1', name: 'ask_user', input: {} }],
      },
      {
        role: 'user',
        parts: [
          {
            type: 'tool_result',
            callId: 'tc_1',
            name: 'ask_user',
            content: {},
          },
        ],
      },
    ];
    const history = buildHistory([
      { role: 'user', text: '¿Me alcanza?', answer: null, parts: null },
      { role: 'assistant', text: null, answer: null, parts: asked },
      {
        role: 'user',
        text: null,
        answer: { questionId: 'purchase_kind', optionIds: ['msi'] },
        parts: null,
      },
    ]);
    expect(history).toHaveLength(3);
    expect(history[2].parts).toEqual([
      { type: 'tool_result', callId: 'tc_1', name: 'ask_user', content: {} },
      { type: 'text', text: 'Answer to purchase_kind: msi' },
    ]);
  });

  it('drops tool calls never answered (a cancelled round) and leading assistant messages', () => {
    const history = buildHistory([
      { role: 'assistant', text: 'huérfano', answer: null, parts: null },
      { role: 'user', text: 'hola', answer: null, parts: null },
      {
        role: 'assistant',
        text: null,
        answer: null,
        parts: [
          {
            role: 'assistant',
            parts: [{ type: 'tool_call', id: 'tc_9', name: 'x', input: {} }],
          },
        ],
      },
      { role: 'user', text: 'sigo', answer: null, parts: null },
    ]);
    expect(history).toEqual([
      {
        role: 'user',
        parts: [
          { type: 'text', text: 'hola' },
          { type: 'text', text: 'sigo' },
        ],
      },
    ]);
  });

  it('reads only the last messages', () => {
    const messages: StoredMessage[] = Array.from({ length: 40 }, (_, i) => ({
      role: i % 2 ? ('assistant' as const) : ('user' as const),
      text: `m${i}`,
      answer: null,
      parts: null,
    }));
    const history = buildHistory(messages);
    expect(history).toHaveLength(HISTORY_MESSAGES);
    expect(history[0].parts[0]).toEqual({ type: 'text', text: 'm20' });
  });

  it('ignores malformed answers', () => {
    expect(answerText({ questionId: 1 })).toBeNull();
  });
});
