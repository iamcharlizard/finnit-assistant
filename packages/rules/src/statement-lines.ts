import { ImportedLineKind } from './enums';

/** Kinds that increase what the cardholder owes. */
export const DEBIT_KINDS: ReadonlySet<ImportedLineKind> = new Set<ImportedLineKind>([
  ImportedLineKind.charge,
  ImportedLineKind.fee,
  ImportedLineKind.interest,
  ImportedLineKind.installment,
]);
