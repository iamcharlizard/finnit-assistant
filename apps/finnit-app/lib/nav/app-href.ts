import type { Href } from 'expo-router';

import { isAdminHref } from '@finnit/core/nav/sections';

import { hrefParam } from './href';

/** `?tab=` of a link, kept on the app's screen. */
function tabParam(href: string): { tab?: string } {
  const tab = hrefParam(href, 'tab');
  return tab ? { tab } : {};
}

/**
 * A web route from @finnit/core (notifications, facts, links) as the
 * mobile app's route: same paths except where the app shows a screen of
 * its own (an account, a movement, bank connection).
 */
export function appHref(href: string): Href {
  const [path = ''] = href.split('?');
  if (path === '/accounts') {
    const account = hrefParam(href, 'account');
    if (account) return { pathname: '/accounts/[accountId]', params: { accountId: account } };
  }
  // A credit card cycle's page.
  const cycle = /^\/accounts\/([^/]+)\/periods\/(\d{4}-\d{2}-\d{2})$/.exec(path);
  if (cycle) {
    return {
      pathname: '/card-period/[accountId]/[statementDate]',
      params: { accountId: decodeURIComponent(cycle[1]!), statementDate: cycle[2]!, ...tabParam(href) },
    };
  }
  const movement = /^\/transactions\/([\w-]+)$/.exec(path);
  if (movement && movement[1] !== 'categorize') return { pathname: '/transaction/[id]', params: { id: movement[1]! } };
  if (path === '/settings/banks/connect') return '/connect-bank';
  // Configuración's web pages the app has no screen for (API keys): Configuración itself.
  // /settings/banks, /settings/aliases and /settings/categories are screens of the app too.
  if (path === '/settings/developers') return '/settings';
  // The admin panel is web only (e.g. an admin's "new support request").
  if (isAdminHref(path)) return '/notifications';
  return href as Href;
}
