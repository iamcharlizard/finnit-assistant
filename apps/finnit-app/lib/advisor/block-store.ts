import type { AdvisorBlock } from '@finnit/core/advisor/blocks';

/**
 * Blocks opened full screen (`/advisor-block?key=`): passed in memory, not
 * in the route's params (they can be large, and private figures don't
 * belong in a URL). Only the last few stay.
 */
const blocks = new Map<string, AdvisorBlock>();
const KEEP = 10;
let counter = 0;

/** Keeps the block and returns the key to open it with. */
export function putAdvisorBlock(block: AdvisorBlock): string {
  const key = `${block.id}-${++counter}`;
  blocks.set(key, block);
  while (blocks.size > KEEP) blocks.delete(blocks.keys().next().value!);
  return key;
}

export function getAdvisorBlock(key: string | undefined): AdvisorBlock | null {
  return key ? (blocks.get(key) ?? null) : null;
}

/** Signing out: nothing of the last user's answers stays. */
export function clearAdvisorBlocks(): void {
  blocks.clear();
}
