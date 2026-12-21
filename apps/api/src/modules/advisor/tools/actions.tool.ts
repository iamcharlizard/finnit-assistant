import { ADVISOR_ACTION_TYPES } from '@finnit/rules/advisor-blocks';
import { healthReport } from './common';
import { objectSchema, type AdvisorTool, type ToolDeps } from './tool.types';

export function proposeActionTool(deps: ToolDeps): AdvisorTool {
  return {
    name: 'propose_action',
    description:
      'Propose a change the user applies with a "Confirm" button (nothing changes until they confirm; it expires in 24 h). Types and their parameters: pause_recurring / resume_recurring (recurringRef), end_recurring (recurringRef, endDate YYYY-MM-DD, default today), create_budget (categoryRef, amount = monthly cap, month YYYY-MM, default this month; adds or replaces that category in the month budget), add_goal_contribution (goalRef, amount), save_essentials_answers (no parameters; needs every essentials question answered), set_savings_target (targetPct = whole % of income to save, 1-80; or clearTarget true to go back to the suggested rate). Only propose what the user asked for or agreed to. The turn ends after this call.',
    parameters: objectSchema(
      {
        type: { type: 'string', enum: [...ADVISOR_ACTION_TYPES] },
        recurringRef: { type: 'string' },
        categoryRef: { type: 'string' },
        goalRef: { type: 'string' },
        amount: { type: 'number', minimum: 0 },
        endDate: { type: 'string', description: 'YYYY-MM-DD' },
        month: { type: 'string', description: 'YYYY-MM' },
        targetPct: { type: 'integer', minimum: 1, maximum: 80 },
        clearTarget: { type: 'boolean' },
      },
      ['type'],
    ),
    async run(ctx, input) {
      const currency = (await healthReport(ctx, deps)).inputs.baseline.currency;
      const block = await deps.actions.propose(ctx, input, currency);
      return {
        data: {
          proposed: block.type,
          status: 'waiting for the user to confirm',
          blocks: [block.id],
        },
        blocks: [block],
        endsTurn: true,
      };
    },
  };
}
