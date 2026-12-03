'use client';

import * as React from 'react';

import { similarCategory } from '@finnit/core/transaction-detail/api';
import type { SimilarCategory } from '@finnit/core/transaction-detail/types';
import { gql } from '@/lib/graphql/client';

/** similarCategory for the open editor (once; failures just hide the pill). */
export function useSimilarCategory(
  transactionId: string,
  enabled: boolean,
): SimilarCategory | null {
  const [similar, setSimilar] = React.useState<SimilarCategory | null>(null);
  React.useEffect(() => {
    if (!enabled) return;
    let alive = true;
    similarCategory(transactionId, gql)
      .then((found) => alive && setSimilar(found))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [transactionId, enabled]);
  return similar;
}
