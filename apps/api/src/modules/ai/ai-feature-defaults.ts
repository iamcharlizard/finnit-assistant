import { AiFeatureKey } from '@finnit/database';

export interface AiFeatureDefaults {
  enabled: boolean;
  useFallbacks: boolean;
  /** The feature sends PDF files, so its models need PDF support. */
  needsPdf: boolean;
}

/**
 * Settings a feature starts with when it has no AiFeature row yet (the
 * seed migrations insert the same values).
 */
export const AI_FEATURE_DEFAULTS: Record<AiFeatureKey, AiFeatureDefaults> = {
  statement_parsing: { enabled: true, useFallbacks: true, needsPdf: true },
  transaction_categorization: {
    enabled: true,
    useFallbacks: true,
    needsPdf: false,
  },
  recurring_classification: {
    enabled: true,
    useFallbacks: true,
    needsPdf: false,
  },
  // Sends the OCR text of the photo, not a file.
  receipt_parsing: { enabled: false, useFallbacks: true, needsPdf: false },
  translation: { enabled: true, useFallbacks: true, needsPdf: false },
  // Sends the OCR text of the screenshot (with positions), not the image.
  screenshot_parsing: { enabled: false, useFallbacks: true, needsPdf: false },
  // Example bank texts in, a pattern out; only when the user asks.
  alias_pattern: { enabled: true, useFallbacks: true, needsPdf: false },
  // The user's answers and their recurring expenses in, a level each out;
  // only when the user answers the questionnaire or asks again.
  recurring_essentials: {
    enabled: true,
    useFallbacks: true,
    needsPdf: false,
  },
  // The AI advisor's chat (tool calling over the user's figures). Off until
  // an admin turns it on; who sees it is a feature flag.
  financial_advisor: { enabled: false, useFallbacks: true, needsPdf: false },
};

/** Per-call timeout of one advisor model call (one round of the loop). */
export const ADVISOR_CALL_TIMEOUT_MS = 45_000;
