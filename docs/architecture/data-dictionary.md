# 📘 Data Dictionary – Finnit Assistant (MVP)

**Conventions**
- `uuid`: unique identifier (UUID v4).
- `numeric`: uses recommended precision `numeric(18,2)` for amounts.
- `timestamptz`: timestamp with timezone (UTC).
- `date`: date without time.
- `jsonb`: validated JSON.
- Currency: **ISO-4217** code (e.g., `MXN`, `USD`).
- Suggested Enums (or `CHECK`):
  - `account.type`: `cash|debit|credit|savings|ewallet`
  - `transaction.type`: `income|expense|transfer|adjustment`
  - `transaction.source`: `manual|imported|ocr|sms`
  - `notification.type`: `budget|debt_due|recurring|summary`
  - `notification.status`: `scheduled|sent|read|dismissed`
  - `bank_connection.provider`: `belvo|paybook|other`
  - `bank_connection.status`: `active|revoked|error`
  - `reconciliation_item.item_type`: `balance|transaction`
  - `reconciliation_item.state`: `confirmed|corrected|ignored`
  - `debt.kind`: `loan|card|other`
  - `recurring_rule.frequency`: `daily|weekly|monthly|custom`

---

## Table: `user`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | User identifier | PK
name | text | ✔ | Display name | —
email | text | ✔ | Unique access email | UK, email format
password_hash | text | ✔ | Password hash | Argon2/BCrypt recommended
created_at | timestamptz | ✔ | Creation date | Set by server
updated_at | timestamptz | ✔ | Last update | Set by server
advisor_consent_at | timestamptz | — | When the user accepted how the AI advisor uses their data | Null = not yet; the advisor refuses messages (`consent_required`)
advisor_daily_messages | int | — | The user's own advisor messages per day | Null = `global_settings` default; 0 = blocked
advisor_monthly_messages | int | — | The user's own advisor messages per month | Null = default; 0 = blocked
onboarding_guides_seen | text[] | ✔ | "Configura tu cuenta" guides the user opened (`accounts`, `movements`, `recurring`, `debts`, `categories`, `settings`, `advisor`) | Default `{}`; each key once (`markOnboardingGuide`)
onboarding_guides_skipped | text[] | ✔ | Guides whose checklist step the user skipped ("No tengo deudas", "Lo haré después") | Default `{}`; `reset` removes a key from both lists
onboarding_checklist_hidden_at | timestamptz | — | When the user hid the checklist on Inicio | Null = shown; keeps the first time (`setOnboardingChecklistHidden`)
onboarding_welcome_seen_at | timestamptz | — | When the user first saw the welcome slides, on any device | Null = not yet; backfilled with `created_at` for existing users (`markOnboardingWelcomeSeen`)

---

## Table: `account`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Account identifier | PK
user_id | uuid | ✔ | Owner | FK→user.id
type | text | ✔ | Account type | Enum `cash|debit|credit|savings|ewallet`
name | text | ✔ | Visible account name | Customizable
currency | text | ✔ | Base currency of the account | ISO-4217
balance_current | numeric | ✔ | Current balance cached | Recalculable
metadata | jsonb | — | Metadata (bank, color, last4, icon) | Free
archived | boolean | ✔ | Archived indicator | Hidden in UI
created_at | timestamptz | ✔ | Creation | —
updated_at | timestamptz | ✔ | Update | —

---

## Table: `credit_card_terms`
Field | Type | Req | Description | Notes
---|---|---|---|---
account_id | uuid | ✔ | Credit card account | PK+FK→account.id
statement_day | int2 | ✔ | Statement day (1–28) | —
payment_due_day | int2 | ✔ | Payment due day (1–28) | —
interest_rate_annual | numeric | — | Estimated annual interest rate | %
min_payment_rule | text | — | Minimum payment rule | `fixed|percent|provider`
grace_period_days | int2 | — | Grace period days | —
updated_at | timestamptz | ✔ | Update | —

---

## Table: `category`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Category identifier | PK
user_id | uuid | — | Owner (null if default) | FK→user.id, allows global
parent_id | uuid | — | Parent category | FK→category.id
name | text | ✔ | Category name | —
is_default | boolean | ✔ | Default category marker | Read-only for system
sort_order | int2 | — | Suggested order | UI
created_at | timestamptz | ✔ | Creation | —

Every user gets the starter list (`default-categories.ts`), including **Loans & Debts** (`categories.debts`) with *Loan Payments* and *Installment Payments*: the default category of loan, purchase-financing and MSI payments.

---

## Table: `transaction`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Transaction identifier | PK
user_id | uuid | ✔ | Owner | FK→user.id
account_id | uuid | ✔ | Affected account | FK→account.id
category_id | uuid | — | Assigned category | FK→category.id
type | text | ✔ | Transaction type | Enum `income|expense|transfer|adjustment`
amount | numeric | ✔ | Positive amount | Implicit sign by `type`
currency | text | ✔ | Transaction currency | ISO-4217
txn_date | date | ✔ | Effective date | —
description | text | — | Free description | —
merchant_name | text | — | Merchant name | For auto-categorization
is_pending | boolean | ✔ | Pending marker | Imported
is_recurring_instance | boolean | ✔ | Comes from recurring rule | Not confirmed until validated
transfer_id | uuid | — | Relation to transfer | FK→transfer.id
source | text | ✔ | Capture source | `manual|imported|ocr|sms`
external_id | text | — | Provider transaction ID | UK by provider
created_at | timestamptz | ✔ | Creation | —
updated_at | timestamptz | ✔ | Update | —

---

## Table: `transfer`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Transfer identifier | PK
from_txn_id | uuid | ✔ | Outgoing transaction | UK+FK→transaction.id
to_txn_id | uuid | ✔ | Incoming transaction | UK+FK→transaction.id
amount | numeric | ✔ | Transferred amount | Must match both sides
created_at | timestamptz | ✔ | Creation | —

---

## Table: `attachment`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Attachment identifier | PK
transaction_id | uuid | ✔ | Associated transaction | FK→transaction.id
file_url | text | ✔ | Location (S3) | URL/Key
file_type | text | ✔ | MIME type | e.g., `image/jpeg`
file_size | int4 | — | Size in bytes | Validations
extra | jsonb | — | Metadata (CEP, OCR, etc.) | Free
uploaded_at | timestamptz | ✔ | Upload date | —

---

## Table: `recurring_rule`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Rule identifier | PK
user_id | uuid | ✔ | Owner | FK→user.id
default_account_id | uuid | — | Default account | FK→account.id
default_category_id | uuid | — | Default category | FK→category.id
frequency | text | ✔ | Base frequency | `daily|weekly|monthly|custom`
interval | int2 | ✔ | Every N units | —
byday | text | — | Days (MO,TU,...) | iCal-like
start_date | date | ✔ | Start date | —
end_date | date | — | End date | Optional
amount | numeric | ✔ | Suggested amount | —
merchant_name | text | — | Typical merchant | For matching
auto_confirm | boolean | ✔ | Auto-post on match | Careful
next_occurrence | timestamptz | — | Next occurrence | Cache
template_overrides | jsonb | — | Overrides (transaction fields) | —
created_at | timestamptz | ✔ | Creation | —
updated_at | timestamptz | ✔ | Update | —

---

## Table: `budget`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Budget identifier | PK
user_id | uuid | ✔ | Owner | FK→user.id
year | int2 | ✔ | Year | —
month | int2 | ✔ | Month (1–12) | —
currency | text | ✔ | Budget currency | ISO-4217
amount_total | numeric | — | Global monthly limit | Optional
created_at | timestamptz | ✔ | Creation | —

---

## Table: `budget_category`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Identifier | PK
budget_id | uuid | ✔ | Parent budget | FK→budget.id
category_id | uuid | ✔ | Top category | FK→category.id
cap_amount | numeric | ✔ | Category limit | —

---

## Table: `goal`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Goal identifier | PK
user_id | uuid | ✔ | Owner | FK→user.id
name | text | ✔ | Goal name | —
target_amount | numeric | ✔ | Target amount | —
due_date | date | — | Due date | Optional
current_amount | numeric | ✔ | Progress cache | Recalculated by contributions
currency | text | ✔ | Currency | ISO-4217
created_at | timestamptz | ✔ | Creation | —

---

## Table: `goal_contribution`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Identifier | PK
goal_id | uuid | ✔ | Associated goal | FK→goal.id
transaction_id | uuid | — | Supporting transaction | FK→transaction.id
amount | numeric | ✔ | Contribution amount | —
date | date | ✔ | Contribution date | —

---

## Table: `debt`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Debt identifier | PK
user_id | uuid | ✔ | Owner | FK→user.id
name | text | ✔ | Name (e.g., “Auto BBVA”) | —
description | text | — | What the first amount was (first purchase, what it was lent for) | Loans; labels its installments like a charge's description
kind | text | ✔ | Debt type | `loan|card|other`
principal | numeric | ✔ | Principal pending | —
interest_rate_annual | numeric | — | Annual interest rate | %
min_payment_amount | numeric | — | Minimum payment | Can derive from rule
start_date | date | — | Credit start date | —
due_date | date | — | Due date/payment date | Card: payment date
linked_account_id | uuid | — | Linked account | FK→account.id
loan_type | enum | — | Loan type (kind = loan) | `institutional|personal|purchase_financing`
status | enum | ✔ | Debt status | `active|paid_off` (set from the balance)
lender_name | text | — | Who lent the money | —
payment_frequency | enum | — | Payment frequency | `RecurringFrequency`
installments_total | smallint | — | Number of payments | Purchase financing: of the initial purchase
installment_amount | numeric | — | Amount of each payment | —
total_to_repay | numeric | — | Principal + interest of the initial amount | Null = principal
interest_mode | enum | — | Which value gave the terms | `rate|total_amount|installment_amount`
includes_vat | boolean | ✔ | 16% VAT on interest | Default false
opening_fee | numeric | — | Opening fee (comisión por apertura), VAT included | Institutional loans; deposit = principal − fee; not an expense
periodic_fee | numeric | — | Fixed fee with every payment (administración, seguro), VAT included | Institutional loans by rate; added to each installment and to total_to_repay, not to interest
destination | enum | — | Where the money went | `deposit|purchase`
disbursement_transaction_id | uuid | — | Deposit of the money into an account | FK→transaction.id, unique
purchase_transaction_id | uuid | — | Card purchases in installments: the card's charge of the whole purchase, when recorded | FK→transaction.id (set null), unique
reversal_transaction_id | uuid | — | Card purchases in installments (`card_installments`): the bank's credit that reversed the whole purchase when it moved to installments ("paso a meses") | FK→transaction.id (set null), unique; not a card payment; the linked purchase (`purchase_transaction_id`) leaves the totals while its installments count
card_balance_from | date | — | Card purchases in installments without a purchase charge or reversal, on a card no bank updates: the day what was left joined the card's balance | Null = not in it (or never asked); set by `CreateDebtInput.cardBalance` / `setCardPlanBalance` (`included`, or `add` with an adjustment "MSI pending balance"); from then the card bills its installments at its cut-offs like a linked purchase
purpose_category_id | uuid | — | What the borrowed money was for | FK→category.id (set null); informative only, the expense is the payments
lender_contact_id | uuid | — | Personal loans: who lent it | FK→contact.id (set null); lender_name keeps the name
lending_method | enum | — | Personal loans: how the initial amount was lent | `cash|transfer|credit_card|debit_card|other`
created_at | timestamptz | ✔ | Creation | —
updated_at | timestamptz | ✔ | Last change | —

Balance = (total_to_repay ?? principal) + Σ debt_charge.total_to_repay − Σ debt_payment.amount.

---

## Table: `contact`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Identifier | PK
user_id | uuid | ✔ | Owner | FK→user.id (cascade)
name | text | ✔ | Person's name | Unique per user (case-insensitive in the API)
created_at | timestamptz | ✔ | Creation | —
updated_at | timestamptz | ✔ | Last change | —

People the user deals with; for now, who lent them money (personal loans). Payment details may come later.

---

## Table: `debt_charge`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Identifier | PK
debt_id | uuid | ✔ | Debt it adds to | FK→debt.id (cascade)
date | date | ✔ | Date of the loan or purchase | —
description | text | — | What it was for | —
principal | numeric | ✔ | Amount borrowed | —
total_to_repay | numeric | ✔ | Principal + interest | —
installments | smallint | — | Payments of this charge | Required for purchase financing
installments_paid | smallint | ✔ | Of those, paid before it was registered | Default 0; each is a historical `debt_payment` with `charge_id`
first_payment_date | date | — | When its first installment is due | Null = the loan's first due date after `date`; may skip due dates (next quincena)
interest_mode | enum | — | How its interest was given | `rate|total_amount|installment_amount`; null without installments
interest_rate_annual | numeric(9,4) | — | Annual rate (rate mode) | —
includes_vat | boolean | ✔ | 16% VAT on interest (rate mode) | Default false
destination | enum | ✔ | Where the money went | `deposit|purchase`
transaction_id | uuid | — | Deposit into an account | FK→transaction.id, unique
purpose_category_id | uuid | — | What this money was for | FK→category.id (set null); informative only
lending_method | enum | — | Personal loans: how it was lent | `cash|transfer|credit_card|debit_card|other`
payment_day | smallint | — | Personal loans at months: the lender card's payment day | CHECK 1–31 (clamped to the month's end); installments fall on it every month from `first_payment_date`'s month. A single deadline is `installments` = 1 + `first_payment_date`, without payment day

---

## Table: `debt_payment`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Identifier | PK
debt_id | uuid | ✔ | Paid debt | FK→debt.id
transaction_id | uuid | — | Payment transaction | FK→transaction.id; null for historical payments. UK (`transaction_id`, `debt_id`): one movement may pay several loans of the same lender, one row each
is_historical | boolean | ✔ | Made before the debt was registered | Outside income/expense totals
amount | numeric | ✔ | Payment amount | —
date | date | ✔ | Payment date | —
charge_id | uuid | — | Charge whose installment this historical payment is | FK→debt_charge.id (set null); rewritten from `installments_paid`

---

## Table: `debt_charge_installment`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | text | ✔ | Identifier | PK, deterministic `<charge_id>#<number>`
charge_id | uuid | ✔ | Charge it belongs to | FK→debt_charge.id (cascade)
number | smallint | ✔ | Installment number | 1…N
due_date | date | — | When it is due | Null = a personal loan's amount without a deadline
amount | numeric | ✔ | Installment amount | —
paid_amount | numeric | ✔ | What payments put on it (personal loans) | Default 0; the whole amount when paid before the charge was registered
edited_at | timestamptz | — | The user changed its date or amount | —

---

## Table: `debt_payment_allocation`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Identifier | PK
payment_id | uuid | ✔ | Debt payment split | FK→debt_payment.id (cascade)
occurrence_id | uuid | — | Scheduled payment it goes to | FK→recurring_occurrence.id (cascade); loans with an agreed payment
installment_id | text | — | Charge installment it goes to | FK→debt_charge_installment.id (cascade); personal loans' debts
amount | numeric | ✔ | Part of the payment | CHECK: exactly one of `occurrence_id` / `installment_id`; UK (`payment_id`, `occurrence_id`) and (`payment_id`, `installment_id`)

---

## Table: `notification`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Identifier | PK
user_id | uuid | ✔ | Receptor | FK→user.id
type | text | ✔ | Notification type | `budget|debt_due|recurring|summary`
title | text | ✔ | Short title | —
message | text | ✔ | Message | —
status | text | ✔ | Status | `scheduled|sent|read|dismissed`
scheduled_at | timestamptz | — | Scheduled for | —
sent_at | timestamptz | — | Send date | —
related_entity_id | uuid | — | Related entity | Polymorphic
related_entity_type | text | — | Related entity type | Logical name

---

## Table: `bank_connection`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Identifier | PK
user_id | uuid | ✔ | Owner | FK→user.id
provider | text | ✔ | Provider | `belvo|paybook|other`
provider_item_id | text | ✔ | Provider item ID | UK
status | text | ✔ | Connection status | `active|revoked|error`
created_at | timestamptz | ✔ | Creation | —
updated_at | timestamptz | ✔ | Update | —

---

## Table: `linked_account`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Identifier | PK
bank_connection_id | uuid | ✔ | Source connection | FK→bank_connection.id
account_id | uuid | ✔ | Local account | FK→account.id
provider_account_id | text | ✔ | Provider account ID | UK
mask | text | — | Mask (last 4) | —
official_name | text | — | Official bank name | —
type | text | — | Reported by provider | —
currency | text | — | Reported currency | ISO-4217

---

## Table: `imported_transaction`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Identifier | PK
linked_account_id | uuid | ✔ | Linked account | FK→linked_account.id
provider_txn_id | text | ✔ | Provider transaction ID | UK
amount | numeric | ✔ | Reported amount | —
currency | text | ✔ | Currency | ISO-4217
date | date | ✔ | Operation date | —
merchant | text | — | Reported merchant | —
raw | jsonb | — | Original payload | Debug/mapping
matched_transaction_id | uuid | — | Local matched transaction | FK→transaction.id
imported_at | timestamptz | ✔ | Import date | —

---

## Table: `reconciliation_session`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Identifier | PK
user_id | uuid | ✔ | Owner | FK→user.id
started_at | timestamptz | ✔ | Start date | —
ended_at | timestamptz | — | End date | —
status | text | ✔ | Status | `open|closed`

---

## Table: `reconciliation_item`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Identifier | PK
session_id | uuid | ✔ | Associated session | FK→reconciliation_session.id
account_id | uuid | ✔ | Reviewed account | FK→account.id
item_type | text | ✔ | Item type | `balance|transaction`
reference_id | uuid | ✔ | Reference (txn/snapshot) | Polymorphic
state | text | ✔ | Result | `confirmed|corrected|ignored`
details | jsonb | — | Correction details | Before/after

---

## Table: `tag`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Identifier | PK
user_id | uuid | ✔ | Owner | FK→user.id
name | text | ✔ | Unique tag name | UK by user
created_at | timestamptz | ✔ | Creation | —

---

## Table: `transaction_tag`
Field | Type | Req | Description | Notes
---|---|---|---|---
transaction_id | uuid | ✔ | Tagged transaction | FK→transaction.id
tag_id | uuid | ✔ | Applied tag | FK→tag.id

---

## Table: `user_session`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Session identifier | PK; travels in the access and refresh tokens as `sid`
user_id | uuid | ✔ | Signed-in user | FK→user.id (cascade)
client | varchar(10) | ✔ | Where it signed in | `web|ios|android|unknown`, from the `x-finnit-client` header
device_name | varchar(100) | — | The phone's name | `x-finnit-device`
user_agent | varchar(300) | — | Browser or app user agent | The web forwards the browser's in `x-finnit-user-agent` (trusted with `FINNIT_BFF_SECRET`)
ip | varchar(64) | — | Last IP seen | —
app_version | varchar(40) | — | App version and build | `x-finnit-app-version`
token_version | int | ✔ | `user.token_version` when it started | Default 0; a bump (user disabled, password changed) ends the session
created_at | timestamptz | ✔ | Sign-in | —
last_seen_at | timestamptz | ✔ | Last sign-in or token refresh | —
expires_at | timestamptz | ✔ | When it ends without a refresh | 7 days after the last refresh (sliding)
revoked_at | timestamptz | — | When it was ended | `signOut`, `revokeSession`, or a `token_version` bump

Index `(user_id, revoked_at)`. Not synced to devices. Ending a session deletes its push devices.

---

## Table: `api_key`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Identifier | PK
user_id | uuid | ✔ | Owner | FK→user.id (cascade)
name | varchar(60) | ✔ | Name the user gave it | —
prefix | varchar(20) | ✔ | Start of the secret, to recognize it | e.g. `fk_live_a1B2`
key_hash | text | ✔ | sha256 of the secret | UK; the secret itself is never stored (shown once)
scopes | text[] | ✔ | What it may call | `me:read`, `push:test`
expires_at | timestamptz | — | Expiry | Null = never; 30, 90 or 365 days when created
last_used_at | timestamptz | — | Last call | Updated at most once a minute
revoked_at | timestamptz | — | When it was revoked | —
created_at | timestamptz | ✔ | Creation | —

Index `user_id`. At most 10 active keys per user (checked in the API). Used by the developer REST API (`/v1`, see [developer-api.md](./developer-api.md)).

---

## Table: `push_device`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Identifier | PK
user_id | uuid | ✔ | Owner | FK→user.id (cascade)
token | text | ✔ | Expo push token | UK; never returned by the API
platform | varchar(10) | ✔ | Operating system | `ios|android`
device_name | varchar(100) | — | The phone's name | Sent with `registerPushDevice`
model | varchar(100) | — | Model | e.g. "iPhone 17 Pro"
os_version | varchar(40) | — | Operating system version | —
app_version | varchar(40) | — | App version and build | e.g. "1.4.0 (52)"
session_id | uuid | — | Session that registered it | FK→user_session.id (set null); ending that session deletes the device
created_at | timestamptz | ✔ | First registration | —
last_seen_at | timestamptz | ✔ | Last registration | The app registers on start and on foreground

---

## Table: `global_settings` (advisor columns)
Field | Type | Req | Description | Notes
---|---|---|---|---
advisor_daily_messages | int | ✔ | Advisor messages per user per day (Mexico City day) | Default 30; 0–10 000
advisor_monthly_messages | int | ✔ | Advisor messages per user per month | Default 300; 0–10 000

One row (id 1). Edited in Configuración global → Inteligencia artificial.

---

## Table: `feature_flag`
Field | Type | Req | Description | Notes
---|---|---|---|---
key | varchar(60) | ✔ | Feature key | PK; must be in the API's catalog (`advisor`)
mode | enum | ✔ | Who gets it | `off|users|everyone`, default `off`
platforms | text[] | — | Clients it is targeted to | `web|ios|android`; empty = all (targeting only, from client headers)
min_app_version | varchar(20) | — | Lowest app version on phones | e.g. `2.4.1`; ignored on the web
updated_by_id | uuid | — | Admin who changed it last | FK→user.id (set null)
created_at / updated_at | timestamptz | ✔ | — | —

Per environment: `db:refresh-testing` / `db:promote` keep the target's rows. See [feature-flags.md](./feature-flags.md).

---

## Table: `feature_flag_user`
Field | Type | Req | Description | Notes
---|---|---|---|---
flag_key | varchar(60) | ✔ | Flag | PK part; FK→feature_flag.key (cascade)
user_id | uuid | ✔ | User in the list | PK part; FK→user.id (cascade, pivot table)
created_at | timestamptz | ✔ | Added | —

Index `user_id`. Counts only in `users` mode.

---

## Table: `advisor_conversation`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Identifier | PK
user_id | uuid | ✔ | Owner | FK→user.id (restrict)
title | varchar(120) | — | Name | The first question cut at 60 chars; renamed by the user
refs | jsonb | ✔ | Short refs the model used (`r1`, `d1`, `c1`, `g1`, `a1`, `k1`) → real ids | Default `{}`
last_message_at | timestamptz | ✔ | Last activity | Index `(user_id, last_message_at)`
created_at / updated_at | timestamptz | ✔ | — | —

Online only (not synced to devices). Kept until the user deletes it; purged with the account. See [advisor.md](./advisor.md).

---

## Table: `advisor_message`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Identifier | PK
conversation_id | uuid | ✔ | Conversation | FK→advisor_conversation.id (restrict)
user_id | uuid | ✔ | Owner | FK→user.id (restrict)
seq | int | ✔ | Order in the conversation | UK `(conversation_id, seq)`; message cursor
role | enum | ✔ | Who wrote it | `user|assistant`
text | text | — | The question or the answer's text | Answers cite figures as `[[f3]]` and blocks as `[[block:b2]]`
answer | jsonb | — | Chips answered | `{ questionId, optionIds }`
parts | jsonb | — | Model-facing turns of the answer | Tool calls and results, replayed as history
blocks | jsonb | — | Blocks shown with the answer | `AdvisorBlock[]`; action cards updated when decided
facts | jsonb | — | Figures the text cites | `{ f3: AdvisorValue }`, raw values formatted by the client
status | enum | ✔ | State | `pending|complete|error|cancelled`
counted | bool | ✔ | Counts in the quota | Default false
ai_model_id | uuid | — | Model that answered | FK→ai_model.id (set null)
created_at | timestamptz | ✔ | — | Index `(user_id, counted, created_at)`

---

## Table: `advisor_action`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Identifier | PK
user_id | uuid | ✔ | Owner | FK→user.id (restrict)
conversation_id | uuid | ✔ | Conversation | FK→advisor_conversation.id (restrict)
message_id | uuid | — | Message with the card | FK→advisor_message.id (set null)
type | varchar(40) | ✔ | What it changes | `pause_recurring|resume_recurring|end_recurring|create_budget|add_goal_contribution|save_essentials_answers`
payload | jsonb | ✔ | Validated parameters with real ids | Built by the server
preview | jsonb | ✔ | The card shown | `ActionBlock`; never text from the model
target_id | uuid | — | Row it changes | —
target_version | int | — | That row's version when proposed | A newer version makes the confirmation fail (`stale`)
status | enum | ✔ | State | `proposed|confirmed|rejected|expired|failed`
result | jsonb | — | Outcome | `{ ok, failure?, message? }`
expires_at | timestamptz | ✔ | Last moment to confirm | 24 h after the proposal
decided_at | timestamptz | — | Confirmed, rejected or expired | —
created_at | timestamptz | ✔ | — | Indexes `conversation_id`, `(user_id, status)`

---

## Table: `advisor_usage`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Identifier | PK
user_id | uuid | ✔ | User | FK→user.id (restrict)
conversation_id | uuid | — | Conversation | FK→advisor_conversation.id (set null: kept when the chat is deleted)
message_id | uuid | — | Answer | No FK
ai_model_id | uuid | — | Catalog model | FK→ai_model.id (set null)
provider | enum | ✔ | `AiProvider` | —
model_id | text | ✔ | Provider's model id | `unknown` when the call failed before answering
input_tokens / output_tokens / cached_tokens | int | ✔ | Tokens of the call | Default 0
latency_ms | int | ✔ | Duration | —
status | varchar(20) | ✔ | `ok|error|timeout|cancelled` | —
flags | jsonb | — | Checks on the answer | `{ strayDigits }`
created_at | timestamptz | ✔ | — | Index `(user_id, created_at)`

One row per model call. Purged with the account.

---

## Table: `advisor_quota_entry`
Field | Type | Req | Description | Notes
---|---|---|---|---
id | uuid | ✔ | Identifier | PK
user_id | uuid | ✔ | User | FK→user.id (restrict)
message_id | uuid | — | The counted user message | UK; no FK, so it outlives a deleted conversation
created_at | timestamptz | ✔ | When it was sent | Index `(user_id, created_at)`

One row per counted advisor message; the quota counts these rows (deleting a chat doesn't give messages back). Deleted when its turn fails (refund). Purged with the account.
