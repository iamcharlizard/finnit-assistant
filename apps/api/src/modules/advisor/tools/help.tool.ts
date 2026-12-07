import { HELP_TOPIC_TEXT } from '../help-topics';
import { ADVISOR_HELP_KEYS, ADVISOR_HELP_TOPICS } from '../labels';
import { oneOf } from './input';
import { objectSchema, type AdvisorTool } from './tool.types';

export function helpTool(): AdvisorTool {
  return {
    name: 'app_help',
    description:
      'How a part of the Finnit app works (accounts, movements, recurring, debts, cards, budgets, goals, bankSync, privacy, offline). Explain it in your own short words in the user language.',
    parameters: objectSchema(
      { topic: { type: 'string', enum: [...ADVISOR_HELP_TOPICS] } },
      ['topic'],
    ),
    async run(_ctx, input) {
      const topic = oneOf(input, 'topic', ADVISOR_HELP_TOPICS);
      return Promise.resolve({
        data: {
          topic,
          key: ADVISOR_HELP_KEYS[topic],
          howItWorks: HELP_TOPIC_TEXT[topic],
        },
      });
    },
  };
}
