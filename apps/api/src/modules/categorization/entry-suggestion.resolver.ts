import { Args, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../../common/types/models/user.model';
import {
  EntryFieldsSuggestion,
  SuggestEntryFieldsInput,
} from './dto/entry-suggestion.dto';
import { EntrySuggestionService } from './entry-suggestion.service';

@Resolver()
@UseGuards(JwtAuthGuard)
export class EntrySuggestionResolver {
  constructor(private readonly entries: EntrySuggestionService) {}

  @Query(() => EntryFieldsSuggestion, {
    description:
      "What the new expense/income form fills in from a typed name: the category (merchant rules, automatic names, the merchant's past movements; the AI with useAi when none), the account used most with that merchant in the last 180 days, and the pending scheduled payment it looks like (expenses). Nothing is saved",
  })
  async suggestEntryFields(
    @CurrentUser() user: User,
    @Args('input') input: SuggestEntryFieldsInput,
  ): Promise<EntryFieldsSuggestion> {
    return this.entries.suggest(user.id, input);
  }
}
