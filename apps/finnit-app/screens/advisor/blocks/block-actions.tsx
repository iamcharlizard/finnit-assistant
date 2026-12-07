import * as React from 'react';

import type { AdvisorBlock } from '@finnit/core/advisor/blocks';
import type { AdvisorAnswer } from '@finnit/core/advisor/request';

/**
 * What the chat lets its blocks do: answer a question (sends `{answer}`)
 * and replace a block after an action was confirmed or discarded. Outside
 * the chat (the full-screen block) there is none and blocks are read-only.
 */
export interface BlockActions {
  answer: (answer: AdvisorAnswer) => void;
  replace: (block: AdvisorBlock) => void;
  /** A turn is on its way: questions wait. */
  busy: boolean;
}

const BlockActionsContext = React.createContext<BlockActions | null>(null);

export const BlockActionsProvider = BlockActionsContext.Provider;

export function useBlockActions(): BlockActions | null {
  return React.useContext(BlockActionsContext);
}
