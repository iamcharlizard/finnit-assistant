import * as React from 'react';

import type { QuestionView } from '@finnit/core/advisor/view';
import { ChoiceChips } from '@finnit/ui-native/components/advisor/choice-chips';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useBlockActions } from './block-actions';

/**
 * A question the advisor asks with options: one tap answers a single
 * choice; several are picked and sent with the button. The answer goes as
 * the next message (`{ answer }`).
 */
export function QuestionBlockView({ view }: { view: QuestionView }) {
  const actions = useBlockActions();
  const [picked, setPicked] = React.useState<string[]>(view.selected);
  const selected = view.answered ? view.selected : picked;
  const disabled = view.answered || !actions || actions.busy;
  const answer = (optionIds: string[]) => actions?.answer({ questionId: view.questionId, optionIds });

  return (
    <TwView className="gap-2">
      <Text className="text-sm">{view.prompt}</Text>
      <ChoiceChips
        options={view.options}
        selected={selected}
        multi={view.multi}
        disabled={disabled}
        onChange={(ids) => {
          setPicked(ids);
          if (!view.multi) answer(ids);
        }}
        submitLabel={view.submitLabel}
        onSubmit={() => answer(picked)}
      />
    </TwView>
  );
}
