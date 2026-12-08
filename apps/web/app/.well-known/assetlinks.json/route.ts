import {
  assetLinks,
  wellKnownResponse,
} from '@/lib/universal-links/well-known';

// Read at request time: each deployment lists its environment's apps.
export const dynamic = 'force-dynamic';

/** Android App Links: which apps open /reset-password and the PIN reset. */
export function GET() {
  return wellKnownResponse(assetLinks(process.env.ANDROID_APP_LINKS));
}
