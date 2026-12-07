import 'server-only';

import {
  DEVELOPERS_QUERY,
  developersData,
  type DevelopersData,
  type DevelopersResult,
} from '@finnit/core/developers/request';

import { apiUrl } from '@/lib/api/finnit-api';
import { serverGraphql } from '@/lib/api/server-graphql';

export type { DevelopersData };

/** Ajustes → Desarrolladores in one request: API keys, sessions with their devices, every push device. */
export async function loadDevelopers(): Promise<DevelopersData> {
  return developersData(await serverGraphql<DevelopersResult>(DEVELOPERS_QUERY));
}

/**
 * The API's address as developers reach it (curl examples, the docs link):
 * NEXT_PUBLIC_API_DOCS_URL, else FINNIT_API_URL (which may be an internal
 * address in some deployments, hence the override).
 */
export function publicApiUrl(): string {
  return (process.env.NEXT_PUBLIC_API_DOCS_URL || apiUrl()).replace(/\/+$/, '');
}
