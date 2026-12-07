/** Reading a tool's input strictly: anything off throws ToolInputError (the model sees it). */
import { isDay } from '@finnit/rules/advisor-math';
import { ToolInputError } from '../facts';

type Input = Record<string, unknown>;

export function optionalString(input: Input, key: string): string | undefined {
  const value = input[key];
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string')
    throw new ToolInputError(`${key} must be a string`);
  return value.trim();
}

export function requiredString(input: Input, key: string): string {
  const value = optionalString(input, key);
  if (!value) throw new ToolInputError(`${key} is required`);
  return value;
}

export function optionalNumber(
  input: Input,
  key: string,
  { min, max, integer }: { min?: number; max?: number; integer?: boolean } = {},
): number | undefined {
  const raw = input[key];
  if (raw === undefined || raw === null || raw === '') return undefined;
  const value = typeof raw === 'string' ? Number(raw) : raw;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new ToolInputError(`${key} must be a number`);
  }
  if (integer && !Number.isInteger(value)) {
    throw new ToolInputError(`${key} must be a whole number`);
  }
  if (min !== undefined && value < min)
    throw new ToolInputError(`${key} must be at least ${min}`);
  if (max !== undefined && value > max)
    throw new ToolInputError(`${key} must be at most ${max}`);
  return value;
}

export function requiredNumber(
  input: Input,
  key: string,
  limits: { min?: number; max?: number; integer?: boolean } = {},
): number {
  const value = optionalNumber(input, key, limits);
  if (value === undefined) throw new ToolInputError(`${key} is required`);
  return value;
}

export function oneOf<T extends string>(
  input: Input,
  key: string,
  values: readonly T[],
  fallback?: T,
): T {
  const value = optionalString(input, key);
  if (value === undefined) {
    if (fallback !== undefined) return fallback;
    throw new ToolInputError(`${key} is required (${values.join(', ')})`);
  }
  if (!(values as readonly string[]).includes(value)) {
    throw new ToolInputError(`${key} must be one of: ${values.join(', ')}`);
  }
  return value as T;
}

export function optionalDay(input: Input, key: string): string | undefined {
  const value = optionalString(input, key);
  if (value === undefined) return undefined;
  if (!isDay(value))
    throw new ToolInputError(`${key} must be a date YYYY-MM-DD`);
  return value;
}
