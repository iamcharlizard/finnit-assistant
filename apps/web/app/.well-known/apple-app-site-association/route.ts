import {
  appleAppSiteAssociation,
  wellKnownResponse,
} from '@/lib/universal-links/well-known';

// Read at request time: each deployment lists its environment's apps.
export const dynamic = 'force-dynamic';

/** iOS universal links: which apps open /reset-password and the PIN reset. */
export function GET() {
  return wellKnownResponse(appleAppSiteAssociation(process.env.APPLE_APP_IDS));
}
