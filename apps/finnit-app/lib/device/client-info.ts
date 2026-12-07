import * as Application from 'expo-application';

import { loadDevice } from '@/lib/push/native';

/** What the API records about this install on a session and a push device. */
export interface ClientInfo {
  client: 'ios' | 'android';
  /** The name the user gave the phone ("iPhone de Carlos"); iOS may only say "iPhone". */
  deviceName: string | null;
  /** "iPhone 15 Pro", "Pixel 8". */
  model: string | null;
  osVersion: string | null;
  /** "1.2.0 (34)": the binary's version and build. */
  appVersion: string | null;
}

function appVersion(): string | null {
  const version = Application.nativeApplicationVersion;
  const build = Application.nativeBuildVersion;
  if (!version) return build ?? null;
  return build ? `${version} (${build})` : version;
}

let info: ClientInfo | null = null;

/** Fixed for the whole launch, so read once. */
export function clientInfo(): ClientInfo {
  if (info) return info;
  const device = loadDevice();
  info = {
    client: process.env.EXPO_OS === 'android' ? 'android' : 'ios',
    deviceName: device?.deviceName ?? null,
    model: device?.modelName ?? null,
    osVersion: device?.osVersion ?? null,
    appVersion: appVersion(),
  };
  return info;
}

/**
 * Header values must be plain ASCII (fetch rejects others on some
 * platforms): accents are dropped ("José" → "Jose"), other characters
 * (emoji, line breaks) removed, at most 200 characters.
 */
function headerValue(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

/**
 * Headers the API reads on sign-in and token refresh to describe the
 * session (Ajustes → Desarrolladores on the web lists them).
 */
export function sessionHeaders(): Record<string, string> {
  const { client, deviceName, model, appVersion: version } = clientInfo();
  const name = deviceName ?? model;
  const device = name ? headerValue(name) : '';
  const app = version ? headerValue(version) : '';
  return {
    'x-finnit-client': client,
    ...(device ? { 'x-finnit-device': device } : {}),
    ...(app ? { 'x-finnit-app-version': app } : {}),
  };
}
