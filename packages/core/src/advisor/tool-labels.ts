import type { Localizer } from '../i18n/translator';
import { ADVISOR_TOOL_NAMES, type AdvisorToolName } from './events';
import type { AdvisorThread } from './turn-state';

/** Progress text while a tool runs: `advisor.tools.<name>` ("Revisando tus deudas…"). */

export function isAdvisorToolName(name: string): name is AdvisorToolName {
  return (ADVISOR_TOOL_NAMES as readonly string[]).includes(name);
}

export function toolLabelKey(
  name: string,
): `advisor.tools.${AdvisorToolName}` | 'advisor.tools.default' {
  return isAdvisorToolName(name)
    ? `advisor.tools.${name}`
    : 'advisor.tools.default';
}

export function toolLabel(name: string, localizer: Localizer): string {
  return localizer.t(toolLabelKey(name));
}

/**
 * What the pending answer bubble says: the newest running tool, else
 * "Pensando…" while the turn is on its way; null when nothing is pending.
 */
export function progressLabel(
  thread: Pick<AdvisorThread, 'status' | 'tools'>,
  localizer: Localizer,
): string | null {
  const tool = thread.tools[thread.tools.length - 1];
  if (tool) return toolLabel(tool.name, localizer);
  if (thread.status === 'sending' || thread.status === 'streaming') {
    return localizer.t('advisor.thinking');
  }
  return null;
}
