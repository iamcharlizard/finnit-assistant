import {
  Field,
  Float,
  ID,
  InputType,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { TransactionType } from '@finnit/database';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export enum EntryCategorySource {
  /** A learned merchant rule. */
  rule = 'rule',
  /** The category of the automatic name (alias rule) for that name. */
  alias = 'alias',
  /** The category the user gave the same merchant before. */
  history = 'history',
  /** The AI (only with `useAi`, when nothing else found one). */
  ai = 'ai',
}

registerEnumType(EntryCategorySource, {
  name: 'EntryCategorySource',
  description: 'Where the category suggested for a new movement comes from',
});

export enum EntryAccountSource {
  /** The account used most with that merchant lately. */
  history = 'history',
}

registerEnumType(EntryAccountSource, {
  name: 'EntryAccountSource',
  description: 'Where the account suggested for a new movement comes from',
});

@InputType({
  description:
    'A new expense or income being typed: its name (and amount and date, when known)',
})
export class SuggestEntryFieldsInput {
  @Field(() => String, { description: 'The name or concept typed so far' })
  @IsString()
  @MaxLength(200)
  name: string;

  @Field(() => Float, { nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0)
  amount?: number | null;

  @Field(() => TransactionType, { description: 'expense or income' })
  @IsEnum(TransactionType)
  type: TransactionType;

  @Field(() => String, {
    nullable: true,
    description: "The movement's day ('YYYY-MM-DD'); today by default",
  })
  @IsOptional()
  @IsDateString()
  date?: string | null;

  @Field(() => Boolean, {
    nullable: true,
    defaultValue: false,
    description:
      'Ask the AI for the category when nothing else gives one (respects the AI switch; null when it is off)',
  })
  @IsOptional()
  @IsBoolean()
  useAi?: boolean | null;
}

@ObjectType({
  description: 'A pending scheduled payment the new expense looks like',
})
export class EntryPaymentSuggestion {
  @Field(() => ID)
  occurrenceId: string;

  @Field(() => ID, { description: 'Its recurring expense' })
  expenseId: string;

  @Field()
  dueDate: Date;

  @Field()
  name: string;

  @Field(() => Float)
  amount: number;
}

@ObjectType({
  description:
    'What the new expense/income form fills in from a typed name (each part null when nothing points to it)',
})
export class EntryFieldsSuggestion {
  @Field(() => ID, { nullable: true })
  categoryId: string | null;

  @Field(() => EntryCategorySource, { nullable: true })
  categorySource: EntryCategorySource | null;

  @Field(() => ID, { nullable: true })
  accountId: string | null;

  @Field(() => EntryAccountSource, { nullable: true })
  accountSource: EntryAccountSource | null;

  @Field(() => EntryPaymentSuggestion, {
    nullable: true,
    description: 'Expenses only',
  })
  payment: EntryPaymentSuggestion | null;
}
