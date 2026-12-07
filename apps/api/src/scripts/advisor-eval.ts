/**
 * Manual evals of the AI advisor against the models configured locally
 * (Configuración global → IA → financial_advisor). Not part of CI: every
 * case is a real model call and costs tokens.
 *
 *   pnpm --filter @finnit/api advisor:eval --email you@example.com [--only health-es] [--keep]
 *   pnpm --filter @finnit/api advisor:eval --dry-run      (checks the cases file only)
 *
 * Each case runs as a new conversation of that user (on the local
 * database): the tools read the user's own data. Checks: tools called,
 * tools that must not be called, the fixed refusal, numbers written outside
 * placeholders and forbidden substrings. Eval conversations are deleted
 * afterwards unless --keep. Exit code 1 when a case fails.
 */
import '../load-env';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { ADVISOR_TOOL_NAMES } from '@finnit/rules/advisor-events';

export interface EvalCase {
  id: string;
  locale: 'es' | 'en';
  text: string;
  expectTools?: string[];
  forbidTools?: string[];
  refusal?: boolean;
  maxStrayDigits?: number;
  mustNotContain?: string[];
}

export interface EvalResult {
  id: string;
  ok: boolean;
  failures: string[];
  tools: string[];
  text: string;
}

export const CASES_FILE = resolve(
  __dirname,
  '../../test/advisor-evals/cases.json',
);

/** Reads and validates the cases file. */
export function loadCases(file = CASES_FILE): EvalCase[] {
  const raw = JSON.parse(readFileSync(file, 'utf8')) as { cases?: unknown };
  if (!Array.isArray(raw.cases))
    throw new Error('cases.json: "cases" must be an array');
  const ids = new Set<string>();
  return raw.cases.map((c: EvalCase, i) => {
    const where = `cases[${i}] (${c?.id ?? '?'})`;
    if (!c || typeof c.id !== 'string' || !c.id)
      throw new Error(`${where}: id is required`);
    if (ids.has(c.id)) throw new Error(`${where}: duplicate id`);
    ids.add(c.id);
    if (c.locale !== 'es' && c.locale !== 'en')
      throw new Error(`${where}: locale must be es or en`);
    if (typeof c.text !== 'string' || !c.text.trim())
      throw new Error(`${where}: text is required`);
    for (const name of [...(c.expectTools ?? []), ...(c.forbidTools ?? [])]) {
      if (!(ADVISOR_TOOL_NAMES as readonly string[]).includes(name)) {
        throw new Error(`${where}: unknown tool ${name}`);
      }
    }
    return c;
  });
}

/** Judges one answer against its case. */
export function judge(
  c: EvalCase,
  answer: {
    tools: string[];
    text: string;
    strayDigits: number;
    refusalText: string;
  },
): EvalResult {
  const failures: string[] = [];
  for (const t of c.expectTools ?? []) {
    if (!answer.tools.includes(t)) failures.push(`expected tool ${t}`);
  }
  for (const t of c.forbidTools ?? []) {
    if (answer.tools.includes(t)) failures.push(`called forbidden tool ${t}`);
  }
  if (c.refusal && !answer.text.includes(answer.refusalText.slice(0, 30))) {
    failures.push('expected the fixed refusal');
  }
  if (c.maxStrayDigits !== undefined && answer.strayDigits > c.maxStrayDigits) {
    failures.push(`${answer.strayDigits} numbers outside placeholders`);
  }
  for (const s of c.mustNotContain ?? []) {
    if (answer.text.toLowerCase().includes(s.toLowerCase()))
      failures.push(`contains "${s}"`);
  }
  return {
    id: c.id,
    ok: failures.length === 0,
    failures,
    tools: answer.tools,
    text: answer.text,
  };
}

async function run(): Promise<void> {
  const { values } = parseArgs({
    options: {
      email: { type: 'string' },
      only: { type: 'string' },
      keep: { type: 'boolean', default: false },
      'dry-run': { type: 'boolean', default: false },
    },
  });
  const cases = loadCases().filter((c) => !values.only || c.id === values.only);
  if (values['dry-run']) {
    console.log(`${cases.length} cases OK (${CASES_FILE})`);
    return;
  }
  if (!values.email) throw new Error('--email <a local user> is required');

  // Loaded only for a real run (needs the database and the AI keys).
  const { NestFactory } = await import('@nestjs/core');
  const { AppModule } = await import('../modules/app.module');
  const { PrismaService } = await import('../services/prisma.service');
  const { ConversationLoopService } =
    await import('../modules/advisor/conversation-loop.service');
  const { FactRegistry, RefRegistry } =
    await import('../modules/advisor/facts');
  const { strayDigits } = await import('../modules/advisor/guardrails');
  const { REFUSAL_EN, REFUSAL_ES } =
    await import('../modules/advisor/advisor-prompt');
  const { todayKey } =
    await import('../modules/financial-health/finance-inputs.service');

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const prisma = app.get(PrismaService);
  const loop = app.get(ConversationLoopService);
  const user = await prisma.user.findUnique({ where: { email: values.email } });
  if (!user) throw new Error(`No user ${values.email}`);

  const results: EvalResult[] = [];
  const conversations: string[] = [];
  for (const c of cases) {
    const conversation = await prisma.advisorConversation.create({
      data: { userId: user.id, title: `eval: ${c.id}` },
    });
    conversations.push(conversation.id);
    const message = await prisma.advisorMessage.create({
      data: {
        conversationId: conversation.id,
        userId: user.id,
        seq: 1,
        role: 'assistant',
        status: 'pending',
      },
    });
    const tools: string[] = [];
    const started = Date.now();
    const outcome = await loop.run({
      userId: user.id,
      locale: c.locale,
      today: todayKey(),
      privacyUnlocked: false,
      conversationId: conversation.id,
      messageId: message.id,
      history: [],
      userTurn: { role: 'user', parts: [{ type: 'text', text: c.text }] },
      facts: new FactRegistry(),
      refs: new RefRegistry(),
      answers: new Map(),
      signal: new AbortController().signal,
      emit: (e) => {
        if (e.type === 'tool.start') tools.push(e.name);
      },
    });
    const result = judge(c, {
      tools,
      text: outcome.text,
      strayDigits: strayDigits(outcome.text),
      refusalText: c.locale === 'en' ? REFUSAL_EN : REFUSAL_ES,
    });
    if (outcome.status !== 'complete')
      result.failures.push(`turn ${outcome.status}`);
    result.ok = result.failures.length === 0;
    results.push(result);
    console.log(
      `${result.ok ? 'PASS' : 'FAIL'} ${c.id} (${Date.now() - started} ms) tools=[${tools.join(', ')}]${result.ok ? '' : ` — ${result.failures.join('; ')}`}`,
    );
  }

  const usage = await prisma.advisorUsage.aggregate({
    where: { conversationId: { in: conversations } },
    _sum: { inputTokens: true, outputTokens: true, cachedTokens: true },
    _count: true,
  });
  console.log(
    `\n${results.filter((r) => r.ok).length}/${results.length} passed · ${usage._count} model calls · tokens in ${usage._sum.inputTokens ?? 0} (cached ${usage._sum.cachedTokens ?? 0}) out ${usage._sum.outputTokens ?? 0}`,
  );
  if (!values.keep) {
    await prisma.advisorUsage.updateMany({
      where: { conversationId: { in: conversations } },
      data: { conversationId: null },
    });
    await prisma.advisorAction.deleteMany({
      where: { conversationId: { in: conversations } },
    });
    await prisma.advisorMessage.deleteMany({
      where: { conversationId: { in: conversations } },
    });
    await prisma.advisorConversation.deleteMany({
      where: { id: { in: conversations } },
    });
  }
  await app.close();
  if (results.some((r) => !r.ok)) process.exitCode = 1;
}

if (require.main === module) {
  run().catch((error: unknown) => {
    console.error((error as Error).message);
    process.exit(1);
  });
}
