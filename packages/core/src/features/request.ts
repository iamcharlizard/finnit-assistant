/**
 * The feature flags on for the signed-in user on this client (the API
 * reads the client from the x-finnit-client / x-finnit-app-version headers).
 * Keys the app doesn't know yet are kept as they come; check them with
 * `hasFeature` from `./keys`.
 */
export const MY_FEATURES_QUERY = `query MyFeatures { myFeatures }`;

export interface MyFeaturesData {
  myFeatures: string[];
}
