/** Admin panel, "Configuración global": GraphQL documents and types. */

export interface GlobalSettings {
  bankSyncEnabled: boolean;
  /** AI advisor messages per user per day / month (users without their own limit). */
  advisorDailyMessages: number;
  advisorMonthlyMessages: number;
  updatedByName: string | null;
  updatedAt: string | null;
}

export interface GlobalSettingsData {
  globalSettings: GlobalSettings;
}

const FIELDS =
  'bankSyncEnabled advisorDailyMessages advisorMonthlyMessages updatedByName updatedAt';

/** Highest advisor limit the API accepts (per day or per month). */
export const MAX_ADVISOR_MESSAGES = 10_000;

export const GLOBAL_SETTINGS_QUERY = `query GlobalSettings {
  globalSettings { ${FIELDS} }
}`;

export const UPDATE_GLOBAL_SETTINGS_MUTATION = `mutation UpdateGlobalSettings($input: UpdateGlobalSettingsInput!) {
  updateGlobalSettings(input: $input) { ${FIELDS} }
}`;
