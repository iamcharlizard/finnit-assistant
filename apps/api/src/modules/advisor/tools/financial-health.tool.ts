import { healthBlock } from '@finnit/rules/financial-health';
import type { AdvisorValue } from '@finnit/rules/advisor-blocks';
import { ADVISOR_NOTE_KEYS, ADVISOR_TITLE_KEYS } from '../labels';
import { excludedNote, healthReport, key } from './common';
import {
  objectSchema,
  type AdvisorTool,
  type ToolContext,
  type ToolDeps,
} from './tool.types';

/** A factor's value as a fact ref (null when missing). */
function factOf(ctx: ToolContext, value: AdvisorValue | null) {
  return value && value.kind !== 'text' ? ctx.facts.add(value) : null;
}

export function financialHealthTool(deps: ToolDeps): AdvisorTool {
  return {
    name: 'get_financial_health',
    description:
      "The user's financial health score (0-100), its level (critical, fragile, stable, healthy, solid) and the seven factors behind it (savings rate, debt-to-income, emergency fund months, overdue payments, cash crunch, card utilization, budget adherence) with what would raise each. Shows the health thermometer.",
    parameters: objectSchema({}),
    async run(ctx) {
      const report = await healthReport(ctx, deps);
      const { result } = report;
      const id = ctx.facts.blockId();
      const block = healthBlock(result, id);
      const note =
        excludedNote(report.excludedCurrencies) ??
        (result.confidence === 'low'
          ? key(ADVISOR_NOTE_KEYS.lowConfidence)
          : undefined);
      return {
        data: {
          score: ctx.facts.number(result.score, 'points'),
          level: result.level,
          confidence: result.confidence,
          caps: result.caps,
          factors: result.factors.map((f) => ({
            key: f.key,
            status: f.status,
            value: factOf(ctx, f.value),
            score: f.status === 'missing' ? null : f.score,
            weight: f.weight,
            lever: f.lever
              ? {
                  target: factOf(ctx, f.lever.target),
                  points: ctx.facts.number(f.lever.points, 'points'),
                }
              : null,
          })),
          missing: result.missing,
          excludedCurrencies: report.excludedCurrencies,
          blocks: [id],
        },
        blocks: [
          {
            ...block,
            title: key(ADVISOR_TITLE_KEYS.health),
            ...(note ? { note } : {}),
          },
        ],
      };
    },
  };
}
