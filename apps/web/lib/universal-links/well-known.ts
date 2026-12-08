/**
 * Universal links (iOS) and Android App Links: the files that let the
 * Finnit app open this web's reset links instead of the browser. Each web
 * deployment lists its own environment's apps from its env:
 * - APPLE_APP_IDS: `TEAMID.bundleId`, comma-separated.
 * - ANDROID_APP_LINKS: `package:SHA256` pairs, comma-separated (the
 *   fingerprint has colons; the package is everything before the first one).
 * Only these paths open in the app; every other page stays on the web.
 */
export const APP_LINK_PATHS = ['/reset-password', '/settings/privacy/reset'];

const APPLE_APP_ID = /^[A-Z0-9]{10}\.[A-Za-z0-9.-]+$/;
const PACKAGE_NAME = /^[A-Za-z][\w]*(\.[A-Za-z][\w]*)+$/;

function list(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

/** `TEAMID.bundleId` values that look right (others are left out). */
export function appleAppIds(value: string | undefined): string[] {
  return [...new Set(list(value).filter((id) => APPLE_APP_ID.test(id)))];
}

/** The apple-app-site-association document (iOS 13+ `components` syntax). */
export function appleAppSiteAssociation(value: string | undefined) {
  const appIDs = appleAppIds(value);
  return {
    applinks: {
      details: appIDs.length
        ? [
            {
              appIDs,
              components: APP_LINK_PATHS.flatMap((path) => [
                { '/': path, comment: `${path} with its ?token=` },
                { '/': `${path}/*` },
              ]),
            },
          ]
        : [],
    },
  };
}

/** A SHA-256 fingerprint as `AB:CD:…` (32 pairs), or null when it isn't one. */
export function normalizeFingerprint(value: string): string | null {
  const hex = value.replace(/[:\s]/g, '').toUpperCase();
  if (!/^[0-9A-F]{64}$/.test(hex)) return null;
  return hex.match(/.{2}/g)!.join(':');
}

/** ANDROID_APP_LINKS as package → fingerprints (bad pairs are left out). */
export function androidAppLinks(
  value: string | undefined,
): Map<string, string[]> {
  const byPackage = new Map<string, string[]>();
  for (const pair of list(value)) {
    const colon = pair.indexOf(':');
    if (colon <= 0) continue;
    const pkg = pair.slice(0, colon).trim();
    const fingerprint = normalizeFingerprint(pair.slice(colon + 1));
    if (!PACKAGE_NAME.test(pkg) || !fingerprint) continue;
    const prints = byPackage.get(pkg) ?? [];
    if (!prints.includes(fingerprint)) prints.push(fingerprint);
    byPackage.set(pkg, prints);
  }
  return byPackage;
}

/** The assetlinks.json document (Digital Asset Links). */
export function assetLinks(value: string | undefined) {
  return [...androidAppLinks(value)].map(([pkg, prints]) => ({
    relation: ['delegate_permission/common.handle_all_urls'],
    target: {
      namespace: 'android_app',
      package_name: pkg,
      sha256_cert_fingerprints: prints,
    },
  }));
}

/** Plain JSON, no redirects and a short cache (Apple's CDN refetches it). */
export function wellKnownResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    headers: {
      'content-type': 'application/json',
      'cache-control': 'public, max-age=3600',
    },
  });
}
