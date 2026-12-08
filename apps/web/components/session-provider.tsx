'use client';

import * as React from 'react';

import type { UserAvatar } from '@/lib/api/finnit-api';

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'user';
  /** The master admin: the only one who names or removes admins. */
  isMaster: boolean;
  avatar?: UserAvatar | null;
  /** The privacy PIN: set, and unlocked in this browser right now. */
  privacy?: { hasPin: boolean; unlocked: boolean };
  /** How the account can sign in; undefined when the API doesn't say yet. */
  hasPassword?: boolean;
  hasGoogle?: boolean;
  hasApple?: boolean;
}

const SessionContext = React.createContext<SessionUser | null>(null);

/** The signed-in user, resolved on the server by the (app) layout. */
export function SessionProvider({
  user,
  children,
}: {
  user: SessionUser;
  children: React.ReactNode;
}) {
  return <SessionContext value={user}>{children}</SessionContext>;
}

export function useSessionUser(): SessionUser {
  const user = React.use(SessionContext);
  if (!user)
    throw new Error('useSessionUser must be used inside SessionProvider');
  return user;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters =
    (parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '');
  return letters.toUpperCase() || '?';
}
