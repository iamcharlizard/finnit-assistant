import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import type { ActionBlock, QuestionBlock } from './blocks';
import type { AdvisorQuota } from './events';
import type { ApiAdvisorMessage } from './request';
import {
  applyEvents,
  clearError,
  emptyThread,
  failSend,
  isBusy,
  replaceBlock,
  startSend,
  threadFromMessages,
} from './turn-state';

const quota: AdvisorQuota = {
  dailyLimit: 30,
  dailyLeft: 29,
  monthlyLimit: 300,
  monthlyLeft: 299,
  dailyResetAt: '2026-12-08T06:00:00.000Z',
  monthlyResetAt: '2027-01-01T06:00:00.000Z',
};

const question: QuestionBlock = {
  id: 'b1',
  kind: 'question',
  questionId: 'shared',
  prompt: {
    key: 'advisor.questions.shared.prompt',
    values: { name: 'Netflix' },
  },
  options: [
    { id: 'yes', label: { key: 'advisor.questions.shared.options.yes' } },
    { id: 'no', label: { key: 'advisor.questions.shared.options.no' } },
  ],
  multi: false,
};

const action: ActionBlock = {
  id: 'b2',
  kind: 'action',
  actionId: 'a1',
  type: 'pause_recurring',
  summary: {
    key: 'advisor.actions.summaries.pause_recurring',
    values: { name: 'Netflix' },
  },
  details: [],
  status: 'proposed',
  expiresAt: '2026-12-08T12:00:00.000Z',
};

describe('advisor turn state', () => {
  it('runs a whole streamed turn', () => {
    let s = startSend(
      emptyThread(),
      { text: ' ¿Cómo voy? ' },
      { localId: 'local-1' },
    );
    assert.equal(s.status, 'sending');
    assert.equal(isBusy(s), true);
    assert.deepEqual(
      s.messages.map((m) => [m.id, m.role, m.text, m.optimistic]),
      [['local-1', 'user', '¿Cómo voy?', true]],
    );

    s = applyEvents(s, [
      {
        type: 'turn.start',
        conversationId: 'c1',
        userMessageId: 'u1',
        messageId: 'm1',
        title: 'Salud',
      },
      { type: 'tool.start', callId: 't1', name: 'get_financial_health' },
      { type: 'tool.start', callId: 't2', name: 'get_debts_overview' },
    ]);
    assert.equal(s.conversationId, 'c1');
    assert.equal(s.title, 'Salud');
    assert.equal(s.status, 'streaming');
    assert.deepEqual(
      s.tools.map((x) => x.name),
      ['get_financial_health', 'get_debts_overview'],
    );
    assert.equal(s.messages[0]!.id, 'u1');
    assert.equal(s.messages[0]!.optimistic, false);

    s = applyEvents(s, [
      {
        type: 'tool.end',
        callId: 't1',
        name: 'get_financial_health',
        ok: true,
      },
      { type: 'facts', facts: { f1: { kind: 'percent', value: 12 } } },
      { type: 'facts', facts: { f2: { kind: 'percent', value: 3 } } },
      { type: 'block', block: question },
      { type: 'text.delta', text: 'Tu ahorro es ' },
      { type: 'text.delta', text: '[[f1]].' },
    ]);
    assert.deepEqual(
      s.tools.map((x) => x.callId),
      ['t2'],
    );
    assert.deepEqual(Object.keys(s.facts), ['f1', 'f2']);
    const answer = s.messages[1]!;
    assert.equal(answer.text, 'Tu ahorro es [[f1]].');
    assert.deepEqual(
      answer.blocks.map((b) => b.id),
      ['b1'],
    );

    s = applyEvents(s, [
      { type: 'text', text: 'Texto final' },
      { type: 'turn.end', messageId: 'm1', status: 'complete', quota },
    ]);
    assert.equal(s.messages[1]!.text, 'Texto final');
    assert.equal(s.messages[1]!.status, 'complete');
    assert.equal(s.status, 'idle');
    assert.deepEqual(s.tools, []);
    assert.deepEqual(s.quota, quota);
    assert.equal(s.activeMessageId, null);
  });

  it('marks a question answered when the answer is sent', () => {
    let s = applyEvents(emptyThread(), [
      {
        type: 'turn.start',
        conversationId: 'c1',
        userMessageId: 'u1',
        messageId: 'm1',
      },
      { type: 'block', block: question },
      { type: 'turn.end', messageId: 'm1', status: 'complete', quota },
    ]);
    s = startSend(
      s,
      { answer: { questionId: 'shared', optionIds: ['no'] } },
      { localId: 'l2' },
    );
    const block = s.messages[0]!.blocks[0] as QuestionBlock;
    assert.deepEqual(block.answered, ['no']);
    assert.deepEqual(s.messages[1]!.answer, {
      questionId: 'shared',
      optionIds: ['no'],
    });
  });

  it('replaces an action card on a new action event or a confirmation', () => {
    let s = applyEvents(emptyThread(), [
      {
        type: 'turn.start',
        conversationId: 'c1',
        userMessageId: 'u1',
        messageId: 'm1',
      },
      { type: 'action', block: action },
      { type: 'turn.end', messageId: 'm1', status: 'complete', quota },
    ]);
    s = replaceBlock(s, { ...action, status: 'confirmed' });
    assert.equal((s.messages[0]!.blocks[0] as ActionBlock).status, 'confirmed');
    assert.equal(s.messages[0]!.blocks.length, 1);
  });

  it('keeps the optimistic message on an error and drops an empty answer', () => {
    let s = startSend(emptyThread('c1'), { text: 'hola' }, { localId: 'l1' });
    s = applyEvents(s, [
      {
        type: 'turn.start',
        conversationId: 'c1',
        userMessageId: 'u1',
        messageId: 'm1',
      },
      { type: 'error', code: 'timeout' },
    ]);
    assert.equal(s.status, 'error');
    assert.deepEqual(s.error, { code: 'timeout' });
    assert.deepEqual(
      s.messages.map((m) => m.id),
      ['u1'],
    );
  });

  it('stays in error when turn.end follows an error', () => {
    let s = startSend(emptyThread('c1'), { text: 'hola' }, { localId: 'l1' });
    s = applyEvents(s, [
      {
        type: 'turn.start',
        conversationId: 'c1',
        userMessageId: 'u1',
        messageId: 'm1',
      },
      { type: 'error', code: 'ai_unavailable' },
      { type: 'turn.end', messageId: 'm1', status: 'error', quota },
    ]);
    assert.equal(s.status, 'error');
    assert.deepEqual(s.error, { code: 'ai_unavailable' });
    assert.equal(s.quota, quota);
    assert.equal(s.activeMessageId, null);
  });

  it('ends a cancelled turn idle, without an error', () => {
    let s = startSend(emptyThread('c1'), { text: 'hola' }, { localId: 'l1' });
    s = applyEvents(s, [
      {
        type: 'turn.start',
        conversationId: 'c1',
        userMessageId: 'u1',
        messageId: 'm1',
      },
      { type: 'turn.end', messageId: 'm1', status: 'cancelled', quota },
    ]);
    assert.equal(s.status, 'idle');
    assert.equal(s.error, null);
  });

  it('fails a send before streaming and clears it', () => {
    let s = startSend(emptyThread('c1'), { text: 'hola' }, { localId: 'l1' });
    s = failSend(s, { code: 'quota_exceeded', period: 'day', resetAt: 'x' });
    assert.equal(s.messages[0]!.status, 'error');
    assert.equal(s.error?.period, 'day');
    s = clearError(s);
    assert.equal(s.status, 'idle');
    assert.deepEqual(s.messages, []);
  });

  it('builds a thread from stored messages', () => {
    const nodes: ApiAdvisorMessage[] = [
      {
        id: 'u2',
        seq: 3,
        role: 'user',
        text: null,
        answer: { questionId: 'shared', optionIds: ['yes'] },
        blocks: null,
        facts: null,
        status: 'complete',
        createdAt: '2026-12-07T10:02:00Z',
      },
      {
        id: 'm1',
        seq: 2,
        role: 'assistant',
        text: 'Hola [[f1]]',
        answer: null,
        blocks: [question, { bad: true } as never],
        facts: { f1: { kind: 'percent', value: 5 } },
        status: 'complete',
        createdAt: '2026-12-07T10:01:00Z',
      },
      {
        id: 'u1',
        seq: 1,
        role: 'user',
        text: 'hola',
        answer: null,
        blocks: null,
        facts: null,
        status: 'complete',
        createdAt: '2026-12-07T10:00:00Z',
      },
    ];
    const s = threadFromMessages(nodes, { id: 'c1', title: 'Chat' });
    assert.deepEqual(
      s.messages.map((m) => m.id),
      ['u1', 'm1', 'u2'],
    );
    assert.equal(s.messages[1]!.blocks.length, 1);
    assert.deepEqual((s.messages[1]!.blocks[0] as QuestionBlock).answered, [
      'yes',
    ]);
    assert.deepEqual(s.facts, { f1: { kind: 'percent', value: 5 } });
    assert.equal(s.title, 'Chat');
    assert.equal(s.status, 'idle');
  });
});
