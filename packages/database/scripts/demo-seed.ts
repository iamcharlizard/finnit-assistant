/**
 * Demo seed: one realistic user for App Store screenshots and demos.
 *
 *   DATABASE_URL=postgresql://finnit_user:finnit_password@localhost:5432/finnit_demo \
 *   API_URL=http://localhost:3005 \
 *   S3_ENDPOINT=http://localhost:9090 S3_BUCKET=finnit-files-local \
 *   pnpm --filter @finnit/database exec tsx scripts/demo-seed.ts
 *
 * Who: Ana López <demo@finnit.app>, password `Finnit2026!`, locale es, role user.
 * What: ~3 months (2026-09-01 → today) of Mexican personal finances: BBVA debit,
 * Nu savings, the default cash account "Efectivo", a Banamex Oro credit card
 * (cut-off 20, due 10) with its statements paid by transfer, salary twice a
 * month, groceries, restaurants, Uber, gas, subscriptions, rent and utilities,
 * automatic names (aliases), transfers, two purchases in MSI on the card, a
 * bank loan and a personal loan, recurring payments (paid and upcoming in
 * December), budgets for November and December, two savings goals, and one
 * receipt already read by the AI (needs_review, photo in demo-assets/) for the
 * "new entry from receipt" screen.
 *
 * How: the user and the receipt are written with Prisma; everything with
 * domain rules (balances, transfers, loan schedules, card installments,
 * recurring occurrences, card cycles) goes through the API's GraphQL
 * mutations, so the data is exactly what the API itself would store. That
 * means the API must be running against the SAME database (API_URL, default
 * http://localhost:3005); the seed checks that the signed-in user is the one
 * it created. Opening-balance adjustments are back-dated to 2026-08-31.
 *
 * Safety: refuses to run unless the DATABASE_URL database name ends with
 * `_demo`. Idempotent: it deletes only the demo user and its data, then
 * creates them again. The receipt has a fixed id (RECEIPT_ID) so deep links
 * stay stable; the other ids the screenshot flow needs are written to
 * apps/finnit-app/e2e/demo.env (Maestro `-e` variables).
 */
import { createHash, pbkdf2Sync, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/client';

const DEMO_EMAIL = 'demo@finnit.app';
const DEMO_PASSWORD = 'Finnit2026!';
const DEMO_NAME = 'Ana López';
export const RECEIPT_ID = 'd3e0f1a2-0000-4000-8000-000000000001';

const TODAY = process.env.DEMO_TODAY ?? '2026-12-03';
const START = '2026-09-01';
const OPENING_DAY = '2026-08-31';

const API_URL = (process.env.API_URL ?? 'http://localhost:3005').replace(/\/$/, '');
const DATABASE_URL = process.env.DATABASE_URL ?? '';

// ---------------------------------------------------------------------------
// Guards and helpers
// ---------------------------------------------------------------------------

function databaseName(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
  } catch {
    return '';
  }
}

if (!databaseName(DATABASE_URL).endsWith('_demo')) {
  console.error(
    `Refusing to run: the DATABASE_URL database ("${databaseName(DATABASE_URL)}") must end with "_demo".`,
  );
  process.exit(1);
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: DATABASE_URL }),
});

/** Same format as apps/api/src/common/utils/password.util.ts (PBKDF2 `salt:hash`). */
function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = pbkdf2Sync(password, salt, 10000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
}

/** Deterministic pseudo-random numbers (mulberry32): same data every run. */
function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = rng(20261203);
const between = (min: number, max: number) => Math.round((min + random() * (max - min)) * 100) / 100;
const pick = <T>(items: T[]): T => items[Math.floor(random() * items.length)];

/** Days as YYYY-MM-DD strings (UTC arithmetic, no time zones). */
const day = (s: string) => new Date(`${s}T00:00:00.000Z`);
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (s: string, n: number) => ymd(new Date(day(s).getTime() + n * 86_400_000));
const weekday = (s: string) => day(s).getUTCDay(); // 0 = Sunday
/** Midday UTC: the same calendar day in America/Mexico_City. */
const at = (s: string) => `${s}T12:00:00.000Z`;
function* daysBetween(from: string, to: string) {
  for (let d = from; d <= to; d = addDays(d, 1)) yield d;
}
const lastDayOfMonth = (y: number, m: number) => ymd(new Date(Date.UTC(y, m, 0)));
/** Payday on a weekend moves to the Friday before. */
const businessDayBefore = (s: string) => {
  const w = weekday(s);
  return w === 6 ? addDays(s, -1) : w === 0 ? addDays(s, -2) : s;
};

// ---------------------------------------------------------------------------
// GraphQL client
// ---------------------------------------------------------------------------

let token = '';
async function gql<T = any>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(`${API_URL}/graphql`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-locale': 'es',
      ...(token && { authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify({ query, variables }),
  });
  const body = (await res.json()) as { data?: T; errors?: { message: string }[] };
  if (body.errors?.length) {
    throw new Error(`${body.errors.map((e) => e.message).join('; ')}\n  in: ${query.slice(0, 120)}\n  vars: ${JSON.stringify(variables)}`);
  }
  return body.data as T;
}

// ---------------------------------------------------------------------------
// 1. Wipe and create the user (Prisma)
// ---------------------------------------------------------------------------

async function wipe() {
  const user = await prisma.user.findUnique({ where: { email: DEMO_EMAIL }, select: { id: true } });
  if (!user) return;
  const userId = user.id;
  await prisma.$transaction(async (tx) => {
    // Rows that block deletes (onDelete: Restrict) go first.
    await tx.transfer.deleteMany({ where: { fromTxn: { userId } } });
    await tx.debtPayment.deleteMany({ where: { debt: { userId } } });
    await tx.debt.deleteMany({ where: { userId } });
    await tx.recurringExpense.deleteMany({ where: { userId } });
    await tx.receiptImport.deleteMany({ where: { userId } });
    await tx.screenshotImport.deleteMany({ where: { userId } });
    await tx.statementImport.deleteMany({ where: { userId } });
    await tx.goal.deleteMany({ where: { userId } });
    await tx.budget.deleteMany({ where: { userId } });
    await tx.account.updateMany({ where: { userId }, data: { bankDifferenceTransactionId: null } });
    await tx.transaction.deleteMany({ where: { userId } });
    await tx.account.deleteMany({ where: { userId } });
    // Own categories would become global on the user's delete (SetNull).
    await tx.category.deleteMany({ where: { userId } });
    await tx.user.delete({ where: { id: userId } });
  });
  console.log('Removed the previous demo user and its data');
}

async function createUser() {
  const globals = await prisma.category.count({ where: { userId: null } });
  if (globals === 0) {
    throw new Error('The global category catalog is empty: start the API against this database once first.');
  }
  return prisma.user.create({
    data: {
      email: DEMO_EMAIL,
      name: DEMO_NAME,
      passwordHash: hashPassword(DEMO_PASSWORD),
      locale: 'es',
      role: 'user',
    },
  });
}

// ---------------------------------------------------------------------------
// 2. Data through the API
// ---------------------------------------------------------------------------

type Ids = Record<string, string>;

/** Puts the receipt photo in the API's bucket (skipped without S3_ENDPOINT / S3_BUCKET). */
async function uploadReceiptPhoto(key: string, body: Buffer) {
  const endpoint = process.env.S3_ENDPOINT;
  const bucket = process.env.S3_BUCKET;
  if (!endpoint || !bucket) {
    console.warn('S3_ENDPOINT / S3_BUCKET not set: the receipt has no stored photo');
    return;
  }
  // The API's S3 client (this package doesn't depend on the AWS SDK).
  const require = createRequire(join(__dirname, '../../../apps/api/package.json'));
  const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
  const client = new S3Client({
    region: process.env.AWS_REGION ?? 'us-east-1',
    endpoint,
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? 'local',
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? 'local',
    },
  });
  await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: 'image/jpeg' }));
  console.log(`Receipt photo uploaded to s3://${bucket}/${key}`);
}

async function main() {
  await wipe();
  const user = await createUser();
  console.log(`Created ${DEMO_EMAIL} (${user.id})`);

  const signIn = await gql<{ signIn: { accessToken: string; user: { id: string } } }>(
    `mutation($input: SignInInput!) { signIn(input: $input) { accessToken user { id } } }`,
    { input: { email: DEMO_EMAIL, password: DEMO_PASSWORD } },
  );
  if (signIn.signIn.user.id !== user.id) {
    throw new Error(`The API at ${API_URL} is not using this database (signed-in user ${signIn.signIn.user.id}).`);
  }
  token = signIn.signIn.accessToken;

  // --- Categories (global catalog, by key) -------------------------------
  const categories = await prisma.category.findMany({ where: { userId: null }, select: { id: true, key: true } });
  const byKey = new Map(categories.map((c) => [c.key, c.id]));
  const cat = (key: string): string => {
    const id = byKey.get(`categories.${key}`) ?? byKey.get(`categories.${key.split('.')[0]}`);
    if (!id) throw new Error(`Category ${key} not found`);
    return id;
  };

  // --- Accounts ------------------------------------------------------------
  const createAccount = async (input: Record<string, unknown>) =>
    (await gql<{ createAccount: { id: string } }>(
      `mutation($input: CreateAccountInput!) { createAccount(input: $input) { id } }`,
      { input: { currency: 'MXN', ...input } },
    )).createAccount.id;

  const acc: Ids = {};
  acc.bbva = await createAccount({
    name: 'BBVA Débito',
    type: 'debit',
    initialBalance: 18_540.35,
    metadata: { bank: 'BBVA', last4: '4821' },
  });
  acc.nu = await createAccount({
    name: 'Nu Cuenta',
    type: 'savings',
    initialBalance: 31_200,
    metadata: { bank: 'Nu', last4: '7310', interestRate: 14.5 },
  });
  acc.card = await createAccount({
    name: 'Banamex Oro',
    type: 'credit',
    initialBalance: 0,
    metadata: { bank: 'Banamex', last4: '1094', creditLimit: 150_000 },
  });
  await gql(
    `mutation($id: ID!, $input: CreditCardTermsInput!) { setCreditCardTerms(accountId: $id, input: $input) { id } }`,
    { id: acc.card, input: { statementDay: 20, paymentDueDay: 10, interestRateAnnual: 44.9 } },
  );
  // "Efectivo" exists since the sign-in (ensureDefaultCashAccount); give it an opening balance.
  const cash = await prisma.account.findFirstOrThrow({ where: { userId: user.id, isDefaultCash: true } });
  acc.cash = cash.id;
  await prisma.$transaction([
    prisma.transaction.create({
      data: {
        userId: user.id,
        accountId: cash.id,
        type: 'adjustment',
        amount: 1_350,
        balanceEffect: 1_350,
        currency: 'MXN',
        txnDate: day(OPENING_DAY),
        description: 'Saldo inicial',
        source: 'manual',
      },
    }),
    prisma.account.update({ where: { id: cash.id }, data: { balanceCurrent: { increment: 1_350 } } }),
  ]);
  // Opening balances were dated today by the API: move them before the data starts.
  await prisma.transaction.updateMany({
    where: { userId: user.id, type: 'adjustment' },
    data: { txnDate: day(OPENING_DAY) },
  });
  console.log('Accounts created');

  // --- Automatic names (before the movements, so they apply) -------------
  const aliases: [string, string, string][] = [
    ['UBER', 'Uber', 'transportation.rideshare'],
    ['AMZN', 'Amazon', 'shopping.general'],
    ['WAL MART', 'Walmart', 'food.groceries'],
    ['OXXO', 'Oxxo', 'food.coffee_snacks'],
  ];
  const ALIAS_PATTERNS = aliases.map(([pattern]) => pattern);
  for (const [pattern, displayName, key] of aliases) {
    await gql(`mutation($input: MerchantAliasInput!) { createMerchantAlias(input: $input) { id } }`, {
      input: { matchType: 'contains', pattern, displayName, categoryId: cat(key) },
    });
  }

  // --- Movements -----------------------------------------------------------
  const txn = async (
    date: string,
    accountId: string,
    type: 'income' | 'expense',
    amount: number,
    description: string,
    categoryKey: string,
    merchantName?: string,
  ) =>
    (await gql<{ createTransaction: { id: string } }>(
      `mutation($input: CreateTransactionInput!) { createTransaction(input: $input) { id } }`,
      {
        input: {
          accountId,
          type,
          amount,
          currency: 'MXN',
          txnDate: at(date),
          description,
          // Bank text only where an automatic name turns it into a clean one;
          // elsewhere the readable name, as a user would see after renaming.
          merchantName: merchantName && ALIAS_PATTERNS.some((p) => merchantName.includes(p)) ? merchantName : description,
          categoryId: cat(categoryKey),
        },
      },
    )).createTransaction.id;

  const transfer = (date: string, from: string, to: string, amount: number, description: string) =>
    gql(`mutation($input: CreateTransferInput!) { createTransfer(input: $input) { id } }`, {
      input: { fromAccountId: from, toAccountId: to, amount, description, txnDate: at(date) },
    });

  let count = 0;
  // Salary: the 15th and the last day of the month (Friday before on weekends).
  for (const [y, m] of [[2026, 9], [2026, 10], [2026, 11]] as const) {
    const mm = String(m).padStart(2, '0');
    for (const payday of [`${y}-${mm}-15`, lastDayOfMonth(y, m)]) {
      await txn(businessDayBefore(payday), acc.bbva, 'income', 26_800, 'Nómina Grupo Altavista', 'income.salary', 'SPEI NOMINA GRUPO ALTAVISTA SA');
      count++;
    }
  }
  await txn('2026-10-22', acc.nu, 'income', 8_500, 'Diseño de sitio web — Estudio Norte', 'income.freelance', 'SPEI ESTUDIO NORTE');
  await txn('2026-11-27', acc.nu, 'income', 5_000, 'Ilustraciones — Café Origen', 'income.freelance', 'SPEI CAFE ORIGEN');
  await txn('2026-12-02', acc.nu, 'income', 12_000, 'Anticipo app — Kubo Studio', 'income.freelance', 'SPEI KUBO STUDIO SA DE CV');
  count += 3;

  // Day-to-day spending, every day from START to TODAY.
  const groceries = [
    ['Walmart', 'WAL MART SUPERCENTER UNIVERSIDAD'],
    ['Soriana', 'SORIANA HIPER COYOACAN'],
    ['La Comer', 'LA COMER PEDREGAL'],
    ['Costco', 'COSTCO COYOACAN'],
  ];
  const restaurants = [
    ['Tacos El Güero', 'TACOS EL GUERO'],
    ['Sanborns', 'SANBORNS PERISUR'],
    ['La Casa de Toño', 'LA CASA DE TONO'],
    ['El Cardenal', 'REST EL CARDENAL'],
    ['Pizzas Lupita', 'PIZZAS LUPITA'],
  ];
  for (const d of daysBetween(START, TODAY)) {
    const w = weekday(d);
    if (w === 6 || (w === 3 && random() < 0.3)) {
      const [name, raw] = pick(groceries);
      await txn(d, random() < 0.6 ? acc.card : acc.bbva, 'expense', between(780, 2_200), name, 'food.groceries', raw);
      count++;
    }
    if (random() < 0.22) {
      const [name, raw] = pick(restaurants);
      const account = random() < 0.25 ? acc.cash : random() < 0.6 ? acc.card : acc.bbva;
      await txn(d, account, 'expense', between(180, 920), name, 'food.restaurants', raw);
      count++;
    }
    if (w >= 1 && w <= 5 && random() < 0.35) {
      await txn(d, acc.card, 'expense', between(39, 98), 'Starbucks', 'food.coffee_snacks', 'STARBUCKS MIGUEL ANGEL');
      count++;
    }
    if (random() < 0.35) {
      await txn(d, acc.card, 'expense', between(62, 235), 'UBER *TRIP', 'transportation.rideshare', 'UBER *TRIP HELP.UBER.COM');
      count++;
    }
    if (random() < 0.12) {
      await txn(d, acc.cash, 'expense', between(25, 140), 'OXXO', 'food.coffee_snacks', 'OXXO COPILCO');
      count++;
    }
    if (random() < 0.08) {
      await txn(d, acc.card, 'expense', between(180, 650), 'Rappi', 'food.delivery', 'RAPPI MX');
      count++;
    }
  }
  // Gas every ~10 days.
  for (let d = '2026-09-04'; d <= TODAY; d = addDays(d, 10)) {
    await txn(d, acc.card, 'expense', between(720, 980), pick(['Pemex', 'Shell']), 'transportation.gas', 'GASOLINERIA SERV COYOACAN');
    count++;
  }
  // A few one-off purchases.
  const oneOffs: [string, string, number, string, string, string][] = [
    ['2026-09-09', acc.card, 1_249, 'AMZN MKTP MX', 'shopping.general', 'AMZN MKTP MX*2K4L9'],
    ['2026-09-26', acc.card, 2_890, 'Liverpool', 'shopping.clothing', 'LIVERPOOL PERISUR'],
    ['2026-10-03', acc.bbva, 685, 'Farmacias Guadalajara', 'health.pharmacy', 'FARM GUADALAJARA'],
    ['2026-10-11', acc.card, 540, 'Cinépolis', 'entertainment.movies', 'CINEPOLIS PERISUR'],
    ['2026-10-19', acc.card, 879, 'AMZN MKTP MX', 'shopping.general', 'AMZN MKTP MX*7H2Q1'],
    ['2026-10-25', acc.bbva, 1_200, 'Consulta Dr. Herrera', 'health.doctor', 'CONSULTORIO HERRERA'],
    ['2026-11-07', acc.card, 3_450, 'Palacio de Hierro', 'shopping.clothing', 'PALACIO DE HIERRO'],
    ['2026-11-14', acc.card, 620, 'Cinépolis', 'entertainment.movies', 'CINEPOLIS PERISUR'],
    ['2026-11-21', acc.card, 1_599, 'AMZN MKTP MX', 'shopping.general', 'AMZN MKTP MX*9P3D2'],
    ['2026-11-29', acc.cash, 350, 'Estética Bella', 'personal_care.hair', 'ESTETICA BELLA'],
    // Early November like early December, so Inicio's month-to-date comparison stays small.
    ['2026-11-02', acc.card, 459, 'Farmacia San Pablo', 'health.pharmacy', 'FARMACIA SAN PABLO'],
    ['2026-11-03', acc.bbva, 420, 'El Cardenal', 'food.restaurants', 'REST EL CARDENAL'],
  ];
  for (const [d, a, amount, description, key, raw] of oneOffs) {
    await txn(d, a, 'expense', amount, description, key, raw);
    count++;
  }

  // Transfers between own accounts: savings to Nu, cash withdrawals.
  for (const d of ['2026-09-16', '2026-10-16', '2026-11-16']) {
    await transfer(d, acc.bbva, acc.nu, 4_000, 'Ahorro quincenal');
  }
  for (const d of ['2026-09-05', '2026-10-09', '2026-11-06', '2026-12-02']) {
    await transfer(d, acc.bbva, acc.cash, 1_500, 'Retiro cajero BBVA');
  }
  console.log(`${count} movements and 7 transfers created`);

  // --- Recurring payments (paid through November, December partly) ------
  const recurring: {
    name: string;
    kind: string;
    frequency: string;
    startDate: string;
    amount: number;
    accountId: string;
    categoryKey: string;
    merchantPattern: string;
    raw: string;
    variable?: boolean;
    trackingMode?: string;
  }[] = [
    { name: 'Renta depto', kind: 'housing', frequency: 'monthly', startDate: '2026-09-01', amount: 12_500, accountId: acc.bbva, categoryKey: 'housing.rent', merchantPattern: 'RENTA', raw: 'SPEI RENTA DEPTO NARVARTE', trackingMode: 'manual' },
    { name: 'Netflix', kind: 'subscription', frequency: 'monthly', startDate: '2026-09-02', amount: 299, accountId: acc.card, categoryKey: 'subscriptions', merchantPattern: 'NETFLIX', raw: 'NETFLIX.COM' },
    { name: 'Smart Fit', kind: 'membership', frequency: 'monthly', startDate: '2026-09-05', amount: 599, accountId: acc.bbva, categoryKey: 'health.fitness', merchantPattern: 'SMART FIT', raw: 'SMART FIT MX' },
    { name: 'Spotify', kind: 'subscription', frequency: 'monthly', startDate: '2026-09-08', amount: 129, accountId: acc.card, categoryKey: 'subscriptions', merchantPattern: 'SPOTIFY', raw: 'SPOTIFY P2F4A1' },
    { name: 'Telmex Infinitum', kind: 'utility', frequency: 'monthly', startDate: '2026-09-12', amount: 589, accountId: acc.bbva, categoryKey: 'bills.internet', merchantPattern: 'TELMEX', raw: 'TELMEX PAGO EN LINEA' },
    { name: 'Telcel', kind: 'utility', frequency: 'monthly', startDate: '2026-09-22', amount: 469, accountId: acc.card, categoryKey: 'bills.phone', merchantPattern: 'TELCEL', raw: 'TELCEL PLAN 469' },
    { name: 'CFE Luz', kind: 'utility', frequency: 'bimonthly', startDate: '2026-10-18', amount: 740, accountId: acc.nu, categoryKey: 'bills.electricity', merchantPattern: 'CFE', raw: 'CFE SUMINISTRADOR', variable: true, trackingMode: 'manual' },
  ];
  const recurringIds: Ids = {};
  for (const r of recurring) {
    const created = await gql<{ createRecurringExpense: { id: string } }>(
      `mutation($input: CreateRecurringExpenseInput!) { createRecurringExpense(input: $input) { id } }`,
      {
        input: {
          name: r.name,
          kind: r.kind,
          trackingMode: r.trackingMode ?? 'automatic',
          frequency: r.frequency,
          startDate: at(r.startDate),
          amount: r.amount,
          isVariableAmount: r.variable ?? false,
          accountId: r.accountId,
          categoryId: cat(r.categoryKey),
          merchantPattern: r.merchantPattern,
        },
      },
    );
    const id = created.createRecurringExpense.id;
    recurringIds[r.name] = id;
    // Pay every occurrence due up to today.
    const step = r.frequency === 'bimonthly' ? 2 : 1;
    for (let i = 0; ; i += step) {
      const due = new Date(day(r.startDate));
      due.setUTCMonth(due.getUTCMonth() + i);
      const dueDay = ymd(due);
      if (dueDay > TODAY) break;
      const amount = r.variable ? between(r.amount * 0.85, r.amount * 1.2) : r.amount;
      const paidOn = r.name === 'Renta depto' ? addDays(dueDay, -1) : dueDay;
      const id2 = await txn(paidOn, r.accountId, 'expense', amount, r.name, r.categoryKey, r.raw);
      await gql(
        `mutation($t: ID!, $r: ID!, $m: String) { linkRecurringPayment(transactionId: $t, recurringExpenseId: $r, month: $m) }`,
        { t: id2, r: id, m: dueDay.slice(0, 7) },
      );
    }
  }
  console.log('Recurring payments created');

  // --- Purchases in MSI on the card --------------------------------------
  const phonePurchase = await txn('2026-09-14', acc.card, 'expense', 21_999, 'Apple Store', 'shopping.electronics', 'APPLE STORE ANTARA');
  const phone = await gql<{ createDebt: { id: string } }>(
    `mutation($input: CreateDebtInput!) { createDebt(input: $input) { id } }`,
    {
      input: {
        kind: 'loan',
        loanType: 'card_installments',
        name: 'iPhone 16',
        description: 'iPhone 16 128 GB — Apple Store Antara',
        principal: 21_999,
        installmentsTotal: 12,
        startDate: at('2026-09-14'),
        linkedAccountId: acc.card,
        purchaseTransactionId: phonePurchase,
        purposeCategoryId: cat('shopping.electronics'),
      },
    },
  );
  const fridgePurchase = await txn('2026-10-28', acc.card, 'expense', 13_794, 'Liverpool', 'shopping.general', 'LIVERPOOL INSURGENTES');
  await gql(`mutation($input: CreateDebtInput!) { createDebt(input: $input) { id } }`, {
    input: {
      kind: 'loan',
      loanType: 'card_installments',
      name: 'Refrigerador LG',
      description: 'Refrigerador LG 25 pies — Liverpool',
      principal: 13_794,
      installmentsTotal: 6,
      startDate: at('2026-10-28'),
      linkedAccountId: acc.card,
      purchaseTransactionId: fridgePurchase,
      purposeCategoryId: cat('housing.furniture'),
    },
  });
  console.log('MSI purchases created');

  // --- Bank loan: 2 payments before September, then paid monthly ---------
  const loan = await gql<{ createDebt: { id: string } }>(
    `mutation($input: CreateDebtInput!) { createDebt(input: $input) { id } }`,
    {
      input: {
        kind: 'loan',
        loanType: 'institutional',
        name: 'Préstamo BBVA',
        description: 'Préstamo para enganche del auto',
        lenderName: 'BBVA',
        principal: 60_000,
        interestMode: 'rate',
        interestRateAnnual: 26.5,
        includesVat: true,
        paymentFrequency: 'monthly',
        installmentsTotal: 24,
        startDate: at('2026-06-15'),
        firstPaymentDate: at('2026-07-15'),
        installmentsPaid: 2,
        destination: 'deposit',
        depositAddsToBalance: false,
        paymentAccountId: acc.bbva,
        trackingMode: 'manual',
        merchantPattern: 'PAGO PRESTAMO',
      },
    },
  );
  const loanId = loan.createDebt.id;
  const schedule = await gql<{ loanSchedule: { occurrenceId: string | null; dueDate: string; amount: number; status: string }[] }>(
    `query($id: ID!) { loanSchedule(debtId: $id) { occurrenceId dueDate amount status } }`,
    { id: loanId },
  );
  for (const item of schedule.loanSchedule) {
    const due = item.dueDate.slice(0, 10);
    if (item.status !== 'upcoming' || !item.occurrenceId || due > TODAY) continue;
    await gql(`mutation($input: RecordDebtPaymentInput!) { recordDebtPayment(input: $input) { id } }`, {
      input: { debtId: loanId, accountId: acc.bbva, amount: item.amount, date: at(addDays(due, -1)), occurrenceId: item.occurrenceId },
    });
  }

  // --- Personal loan from a friend: flexible payments ---------------------
  const friend = await gql<{ createDebt: { id: string } }>(
    `mutation($input: CreateDebtInput!) { createDebt(input: $input) { id } }`,
    {
      input: {
        kind: 'loan',
        loanType: 'personal',
        name: 'Préstamo de Jorge',
        description: 'Para el depósito del depa',
        lenderName: 'Jorge Ramírez',
        lendingMethod: 'transfer',
        principal: 8_000,
        startDate: at('2026-08-20'),
        destination: 'deposit',
        depositAddsToBalance: false,
      },
    },
  );
  for (const [d, amount] of [['2026-09-30', 1_500], ['2026-10-31', 1_500], ['2026-11-30', 2_000]] as const) {
    await gql(`mutation($input: RecordDebtPaymentInput!) { recordDebtPayment(input: $input) { id } }`, {
      input: { debtId: friend.createDebt.id, accountId: acc.bbva, amount, date: at(d), occurrenceIds: [] },
    });
  }
  console.log('Loans created');

  // --- Card statements: pay each closed cycle due before today -----------
  // A cycle's no-interest payment includes what earlier cycles left unpaid,
  // so pay the oldest one, ask again, and repeat.
  let paidCycles = 0;
  for (let round = 0; round < 6; round++) {
    const periods = await gql<{
      creditCardPeriods: { edges: { node: { statementDate: string; paymentDueDate: string; remaining: number } }[] };
    }>(
      `query($id: ID!) { creditCardPeriods(accountId: $id, first: 6) { edges { node { statementDate paymentDueDate remaining } } } }`,
      { id: acc.card },
    );
    const next = periods.creditCardPeriods.edges
      .map((e) => e.node)
      .filter((p) => p.paymentDueDate.slice(0, 10) < TODAY && p.remaining > 0)
      .sort((a, b) => a.statementDate.localeCompare(b.statementDate))[0];
    if (!next) break;
    const amount = Math.round(next.remaining * 100) / 100;
    await transfer(addDays(next.paymentDueDate.slice(0, 10), -2), acc.bbva, acc.card, amount, 'Pago tarjeta Banamex Oro');
    paidCycles++;
  }
  console.log(`Paid ${paidCycles} card statement(s)`);

  // --- Budgets (November and December) -----------------------------------
  for (const month of [11, 12]) {
    await gql(`mutation($input: CreateBudgetInput!) { createBudget(input: $input) { id } }`, {
      input: {
        year: 2026,
        month,
        currency: 'MXN',
        amountTotal: 26_000,
        categories: [
          { categoryId: cat('food.groceries'), capAmount: 6_500 },
          { categoryId: cat('food.restaurants'), capAmount: 3_000 },
          { categoryId: cat('transportation.rideshare'), capAmount: 1_500 },
          { categoryId: cat('transportation.gas'), capAmount: 2_800 },
          { categoryId: cat('entertainment'), capAmount: 1_200 },
          { categoryId: cat('shopping'), capAmount: 3_500 },
        ],
      },
    });
  }

  // --- Savings goals ---------------------------------------------------------
  const goals: [string, number, string, [string, number][]][] = [
    ['Fondo de emergencia', 60_000, '2027-06-30', [['2026-09-01', 15_000], ['2026-09-16', 4_000], ['2026-10-16', 4_000], ['2026-11-16', 4_000]]],
    ['Viaje a Oaxaca', 18_000, '2027-04-01', [['2026-10-01', 2_500], ['2026-11-01', 2_500], ['2026-12-01', 2_500]]],
  ];
  for (const [name, targetAmount, dueDate, contributions] of goals) {
    const goal = await gql<{ createGoal: { id: string } }>(
      `mutation($input: CreateGoalInput!) { createGoal(input: $input) { id } }`,
      { input: { name, targetAmount, dueDate: at(dueDate), currency: 'MXN' } },
    );
    for (const [d, amount] of contributions) {
      await gql(`mutation($input: CreateGoalContributionInput!) { addGoalContribution(input: $input) { id } }`, {
        input: { goalId: goal.createGoal.id, amount, date: at(d) },
      });
    }
  }
  console.log('Budgets and goals created');

  // --- A receipt already read by the AI (Prisma: no OCR/AI call needed) ---
  // The photo is scripts/demo-assets/receipt.jpg (a generic store, drawn from
  // receipt.svg). It's uploaded to the API's bucket when S3_ENDPOINT and
  // S3_BUCKET are set (local S3 mock), so confirming the receipt can attach it.
  // Low confidence: the app marks the fields the AI filled for review.
  const photo = readFileSync(join(__dirname, 'demo-assets/receipt.jpg'));
  const fileKey = `users/${user.id}/receipts/${RECEIPT_ID}.jpg`;
  await uploadReceiptPhoto(fileKey, photo);
  await prisma.receiptImport.create({
    data: {
      id: RECEIPT_ID,
      userId: user.id,
      status: 'needs_review',
      fileKey,
      fileName: 'ticket-super-la-huerta.jpg',
      fileHash: createHash('sha256').update(photo).digest('hex'),
      mimeType: 'image/jpeg',
      fileSize: photo.length,
      route: 'ai',
      confidence: 'low',
      total: 1_284.5,
      subtotal: 1_107.33,
      tax: 177.17,
      currency: 'MXN',
      date: day(TODAY),
      merchantName: 'Súper La Huerta',
      merchantTaxId: 'CLH150612RT3',
      cardLast4: '1094',
      suggestedAccountId: acc.card,
      suggestedCategoryId: cat('food.groceries'),
      ocrText:
        'SUPER LA HUERTA\nRFC CLH150612RT3\n03/12/2026 13:42\nSUBTOTAL 1,107.33\nIVA 16% 177.17\nTOTAL $1,284.50\nTARJETA CREDITO ****1094',
    },
  });

  // --- Ids for the screenshot flow ----------------------------------------
  const env = {
    RECEIPT_ID,
    CARD_ID: acc.card,
    BBVA_ID: acc.bbva,
    LOAN_ID: loanId,
    PHONE_MSI_ID: phone.createDebt.id,
    NETFLIX_EXPENSE_ID: recurringIds['Netflix'],
  };
  const envFile = join(__dirname, '../../../apps/finnit-app/e2e/demo.env');
  writeFileSync(envFile, Object.entries(env).map(([k, v]) => `${k}=${v}`).join('\n') + '\n');

  const balances = await prisma.account.findMany({ where: { userId: user.id }, select: { name: true, balanceCurrent: true } });
  console.log('\nBalances:');
  for (const b of balances) console.log(`  ${b.name.padEnd(14)} ${Number(b.balanceCurrent).toFixed(2)}`);
  console.log(`\nIds written to ${envFile}:`);
  console.log(env);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
