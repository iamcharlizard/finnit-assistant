'use client';

import * as React from 'react';

import { ChoiceChips } from '@finnit/ui/components/advisor/choice-chips';

import type { QuestionView } from '@finnit/core/advisor/view';

/**
 * A question with fixed answers. Single choice sends on tap; multi choice
 * sends with its button. Once answered it shows the choice, disabled.
 */
export function QuestionBlock({
  view,
  busy,
  onAnswer,
}: {
  view: QuestionView;
  busy: boolean;
  onAnswer?: (questionId: string, optionIds: string[]) => void;
}) {
  const [picked, setPicked] = React.useState<string[]>([]);
  const disabled = view.answered || busy || !onAnswer;
  const selected = view.answered ? view.selected : picked;

  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-sm text-on-background">{view.prompt}</p>
      <ChoiceChips
        options={view.options}
        selected={selected}
        multi={view.multi}
        disabled={disabled}
        label={view.prompt}
        submitLabel={view.submitLabel}
        onChange={(ids) => {
          if (view.multi) return setPicked(ids);
          setPicked(ids);
          if (ids.length) onAnswer?.(view.questionId, ids);
        }}
        onSubmit={() => {
          if (picked.length) onAnswer?.(view.questionId, picked);
        }}
      />
    </div>
  );
}
