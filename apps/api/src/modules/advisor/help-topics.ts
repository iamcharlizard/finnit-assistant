/**
 * What the `app_help` tool tells the model about each part of the app (in
 * English; the model answers in the user's language). The apps show the
 * same text translated as `advisor.help.<topic>`. Keep both in step.
 */
import type { AdvisorHelpTopic } from './labels';

export const HELP_TOPIC_TEXT: Record<AdvisorHelpTopic, string> = {
  accounts:
    "Accounts and cards lists your debit, credit, savings, cash and e-wallet accounts. Add them by connecting your bank or by hand, edit their name and design, archive them and choose whether they count toward your total balance. Everyone has a Cash account that can't be deleted. If a balance doesn't match your bank, you can correct it without creating a fake expense.",
  movements:
    'Your expenses, income and transfers are in History. Add one with the + button, also from a receipt photo or a screenshot of your bank\'s app. Tap a transaction to see its details, edit it, change its category, turn it into a transfer or delete it. "To categorize" holds the ones without a category yet.',
  recurring:
    'Payments shows this month\'s scheduled payments and your recurring payments, such as subscriptions, utilities or rent. You can mark a payment as paid or link the expense you paid it with; when your bank syncs, Finnit links the clear matches itself. A recurring payment can be paused or ended, and the "What could you cut?" questionnaire helps you see which ones you could drop.',
  debts:
    'Debts is where you record loans, financing and personal loans with their term, rate and payments. Finnit builds the payment schedule, works out what you owe and shows how your debt goes down. Card purchases in installments also show up as debts linked to the card. Record each payment from the debt or by linking the expense you paid with.',
  cards:
    'For your credit cards, enter the cut-off day and the payment day: Finnit works out what you owe at the cut-off, the payment that avoids interest (including your interest-free installments) and reminds you before the cut-off and the due date. "Pay card" prepares the transfer from your account with the suggested amount, and each period\'s detail shows its transactions, payments and installment purchases.',
  budgets:
    "Budgets set a monthly limit per category. Finnit compares what you've spent so far against that limit and lets you know when you get close or go over.",
  goals:
    'Goals help you save up for something: you set how much and by when, record your contributions, and Finnit tells you how much is left and how much to set aside each month to get there on time.',
  bankSync:
    'Connect your bank from Settings → Banks. Syncfy makes the connection: your credentials go straight to them, never to Finnit. Your transactions and balances update by themselves; Finnit names and categorizes them and detects transfers between your accounts and duplicated transactions. You can pause a bank whenever you want.',
  privacy:
    '"Hide amounts" hides the figures on screen. A privacy PIN protects your private transactions and names: they only show once you unlock it. The advisor never receives your notes, account numbers or your contacts\' names.',
  offline:
    "The phone app works offline: it keeps an encrypted copy of your data and you can record or edit transactions; changes upload by themselves when you're back online. If you changed the same thing on another device, the app asks which version to keep. The advisor does need a connection.",
};
