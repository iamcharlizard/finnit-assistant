import { HttpException } from '@nestjs/common';
import { AdvisorController, wantsJson } from './advisor.controller';
import { TurnError } from './advisor-turns.service';

interface FakeResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
  chunks: string[];
  writableEnded: boolean;
  destroyed: boolean;
  status: jest.Mock;
  setHeader: jest.Mock;
  json: jest.Mock;
  flushHeaders: jest.Mock;
  write: jest.Mock;
  end: jest.Mock;
}

function res(): FakeResponse {
  const r = {
    statusCode: 0,
    headers: {},
    body: undefined,
    chunks: [],
    writableEnded: false,
    destroyed: false,
  } as unknown as FakeResponse;
  r.status = jest.fn((code: number) => {
    r.statusCode = code;
    return r;
  });
  r.setHeader = jest.fn((k: string, v: string) => {
    r.headers[k.toLowerCase()] = v;
    return r;
  });
  r.json = jest.fn((b: unknown) => {
    r.body = b;
    return r;
  });
  r.flushHeaders = jest.fn();
  r.write = jest.fn((c: string) => {
    r.chunks.push(c);
    return true;
  });
  r.end = jest.fn(() => {
    r.writableEnded = true;
  });
  return r;
}

const req = (accept?: string) =>
  ({
    user: { id: 'u1', advisorConsentAt: new Date() },
    headers: { accept },
  }) as never;

describe('AdvisorController', () => {
  it('tells JSON from streaming by the Accept header', () => {
    expect(wantsJson('application/json')).toBe(true);
    expect(wantsJson('text/event-stream')).toBe(false);
    expect(wantsJson(undefined)).toBe(false);
  });

  it('answers pre-stream refusals as JSON with their status', async () => {
    const turns = {
      prepare: jest.fn().mockRejectedValue(
        new TurnError(429, {
          error: 'quota_exceeded',
          period: 'month',
          resetAt: 'x',
        }),
      ),
    };
    const privacy = { isUnlocked: jest.fn().mockResolvedValue(false) };
    const controller = new AdvisorController(turns as never, privacy as never);
    const r = res();
    await controller.send(req(), r as never, 'c1', { text: 'hola' });
    expect(r.statusCode).toBe(429);
    expect(r.body).toEqual({
      error: 'quota_exceeded',
      period: 'month',
      resetAt: 'x',
    });
  });

  it('streams each event as an SSE frame and passes the privacy unlock', async () => {
    const turns = {
      prepare: jest.fn().mockResolvedValue({ conversationId: 'c1' }),
      run: jest.fn(async (_t, emit: (e: unknown) => void) => {
        emit({ type: 'text', text: 'hola' });
        await Promise.resolve();
      }),
    };
    const privacy = { isUnlocked: jest.fn().mockResolvedValue(true) };
    const controller = new AdvisorController(turns as never, privacy as never);
    const r = res();
    await controller.send(req('text/event-stream'), r as never, 'c1', {
      text: 'hola',
    });
    expect(turns.prepare.mock.calls[0][0]).toMatchObject({
      privacyUnlocked: true,
      conversationId: 'c1',
    });
    expect(r.headers['content-type']).toContain('text/event-stream');
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.headers['x-accel-buffering']).toBe('no');
    expect(r.chunks).toEqual(['data: {"type":"text","text":"hola"}\n\n']);
    expect(r.end).toHaveBeenCalled();
  });

  it('returns the events as an array for Accept: application/json', async () => {
    const turns = {
      prepare: jest.fn().mockResolvedValue({}),
      run: jest.fn((_t, emit: (e: unknown) => void) => {
        emit({ type: 'text', text: 'hola' });
        return Promise.resolve();
      }),
    };
    const controller = new AdvisorController(
      turns as never,
      { isUnlocked: jest.fn() } as never,
    );
    const r = res();
    await controller.send(req('application/json'), r as never, 'new', {
      text: 'hola',
    });
    expect(r.body).toEqual([{ type: 'text', text: 'hola' }]);
  });

  it('cancel maps not found to 404', async () => {
    const turns = {
      cancel: jest
        .fn()
        .mockRejectedValue(new TurnError(404, { error: 'not_found' })),
    };
    const controller = new AdvisorController(turns as never, {} as never);
    await expect(controller.cancel(req(), 'c1')).rejects.toBeInstanceOf(
      HttpException,
    );
  });
});
